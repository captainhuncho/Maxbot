import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { CodingBrief } from '../coding/artifact.js'
import type { CodingJob } from '../coding/store.js'
import type { Workflow } from '../core/workflows.js'
export type ProjectScope = Pick<CodingBrief, 'repo' | 'files' | 'editable' | 'testArgv'>
export type Project = { id: string; scope: ProjectScope }
export type Dispatch = { id: string; kind: 'coding' | 'document'; targetId: string; state: 'queued' | 'running' | 'completed' | 'blocked'; claim?: string; leaseUntil?: number; createdAt: string; updatedAt: string; reason?: string; discussion?: { round: number; role: string; report: unknown }[] }
export function coordinatorRepository(db: DatabaseSync, clock: () => number) {
  db.exec(`CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS dispatches (id TEXT PRIMARY KEY, target TEXT NOT NULL UNIQUE, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS team_notifications (dispatch_id TEXT PRIMARY KEY, body TEXT NOT NULL);`)
  const now = () => new Date(clock()).toISOString()
  function tx<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try { const value = fn(); db.exec('COMMIT'); return value } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  const rows = () => db.prepare('SELECT body FROM dispatches ORDER BY rowid').all().map(r => JSON.parse(String(r.body)) as Dispatch)
  const put = (d: Dispatch) => { d.updatedAt = now(); db.prepare('INSERT INTO dispatches VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(d.id, `${d.kind}:${d.targetId}`, JSON.stringify(d)) }
  const notify = (d: Dispatch) => {
    const row = db.prepare(d.kind === 'coding' ? 'SELECT body FROM coding_jobs WHERE id=?' : 'SELECT body FROM workflows WHERE id=?').get(d.targetId)
    const job = row && d.kind === 'coding' ? JSON.parse(String(row.body)) as CodingJob : undefined
    const workflow = row && d.kind === 'document' ? JSON.parse(String(row.body)) as Workflow : undefined
    const evidence = { taskId: job?.taskId ?? workflow?.taskId, targetState: job?.state ?? workflow?.state,
      artifactId: job?.artifact?.id ?? workflow?.draft?.id, tests: job?.tests, review: job?.review ?? workflow?.review,
      teamGate: job?.teamGate, discussion: d.discussion, blocker: job?.reason ?? workflow?.blockedReason ?? (d.state === 'blocked' ? d.reason : undefined) }
    const text = `Dispatch ${d.id} ${d.state}. Task ${evidence.taskId ?? 'unknown'}; ${d.kind} job ${d.targetId}. Artifact: ${evidence.artifactId ?? 'none'}. `
      + (d.state === 'blocked' ? 'Inspect saved evidence; no automatic retry.' : evidence.targetState === 'done' ? 'Owner previously accepted this deliverable.' : 'Delivery is complete; owner acceptance is still pending. Inspect the exact artifact before accepting.')
    db.prepare('INSERT OR IGNORE INTO team_notifications VALUES (?,?)').run(d.id, JSON.stringify({ id: d.id, createdAt: now(), channel: 'local', dispatchState: d.state, targetId: d.targetId, text, evidence }))
  }
  const recover = () => {
    for (const d of rows()) if (d.state === 'running' && (d.leaseUntil ?? 0) <= clock()) {
      const blocked: Dispatch = { ...d, state: 'blocked', reason: 'Dispatcher interrupted; inspect the target before any manual retry.' }
      put(blocked); notify(blocked)
    }
  }
  return {
    projects: () => db.prepare('SELECT body FROM projects ORDER BY id').all().map(r => JSON.parse(String(r.body)) as Project),
    registerProject(project: Project) {
      if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(project.id)) throw new Error('Invalid project ID.')
      db.prepare('INSERT INTO projects VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(project.id, JSON.stringify(project))
      return project
    },
    dispatches: () => tx(() => { recover(); return rows() }),
    notifications: () => tx(() => { recover(); return db.prepare('SELECT body FROM team_notifications ORDER BY rowid').all().map(r => JSON.parse(String(r.body))) }),
    claimNotification(destination: string) {
      return tx(() => {
        const row = db.prepare('SELECT body FROM team_notifications WHERE json_extract(body, \'$.delivery\') IS NULL ORDER BY rowid LIMIT 1').get()
        if (!row) return undefined
        const notification = JSON.parse(String(row.body))
        notification.delivery = { state: 'sending', destination, startedAt: now() }
        db.prepare('UPDATE team_notifications SET body=? WHERE dispatch_id=?').run(JSON.stringify(notification), notification.id)
        return notification
      })
    },
    finishNotification(id: string, destination: string, sent: boolean) {
      return tx(() => {
        const row = db.prepare('SELECT body FROM team_notifications WHERE dispatch_id=?').get(id)
        if (!row) throw new Error('Notification missing.')
        const notification = JSON.parse(String(row.body))
        if (notification.delivery?.state !== 'sending' || notification.delivery.destination !== destination) throw new Error('Notification delivery is not active.')
        notification.delivery = { ...notification.delivery, state: sent ? 'sent' : 'uncertain', finishedAt: now() }
        db.prepare('UPDATE team_notifications SET body=? WHERE dispatch_id=?').run(JSON.stringify(notification), id)
      })
    },
    enqueueDispatch(kind: Dispatch['kind'], targetId: string) {
      return tx(() => {
        recover()
        const existing = rows().find(d => d.kind === kind && d.targetId === targetId)
        if (existing) return existing // Never duplicate or automatically replay a target.
        if (rows().filter(d => ['queued', 'running'].includes(d.state)).length >= 20) throw new Error('Dispatch queue limit reached.')
        const d: Dispatch = { id: randomUUID(), kind, targetId, state: 'queued', createdAt: now(), updatedAt: now() }
        put(d); return d
      })
    },
    claimDispatch() {
      return tx(() => {
        recover()
        if (rows().some(d => d.state === 'running')) return undefined // One worker across local clients.
        const d = rows().find(d => d.state === 'queued')
        if (!d) return undefined
        const next: Dispatch = { ...d, state: 'running', claim: randomUUID(), leaseUntil: clock() + 120000 }
        put(next); return next
      })
    },
    heartbeatDispatch(id: string, claim: string) {
      return tx(() => {
        const d = rows().find(d => d.id === id)
        if (!d || d.claim !== claim || d.state !== 'running' || (d.leaseUntil ?? 0) <= clock()) throw new Error('Stale dispatcher.')
        put({ ...d, leaseUntil: clock() + 120000 })
      })
    },
    recordDiscussion(id: string, claim: string, round: number, role: string, report: unknown) {
      return tx(() => {
        const d = rows().find(d => d.id === id)
        if (!d || d.claim !== claim || d.state !== 'running' || (d.leaseUntil ?? 0) <= clock()) throw new Error('Stale dispatcher.')
        if (![0, 1].includes(round) || (d.discussion ?? []).some(x => x.round === round && x.role === role)) throw new Error('Duplicate or out-of-budget discussion.')
        d.discussion = [...(d.discussion ?? []), { round, role, report }]; put(d)
      })
    },
    finishDispatch(id: string, claim: string, state: 'completed' | 'blocked', reason?: string) {
      return tx(() => {
        const d = rows().find(d => d.id === id)
        if (!d || d.claim !== claim || d.state !== 'running' || (d.leaseUntil ?? 0) <= clock()) throw new Error('Stale dispatcher.')
        const next = { ...d, state, reason }; put(next); notify(next); return next
      })
    },
  }
}
