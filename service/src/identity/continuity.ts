import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { agentId, identityRepository } from './store.js'

/** Local trusted-host interface. A remote adapter must bind host/agent to its authenticated client. */
export function continuityRepository(db: DatabaseSync, clock: () => number = Date.now) {
  const identity = identityRepository(db, clock)
  db.exec(`CREATE TABLE IF NOT EXISTS continuity_receipts (
    host TEXT NOT NULL, agent TEXT NOT NULL, delivered TEXT NOT NULL,
    delivered_at TEXT NOT NULL, acknowledged TEXT, acknowledged_at TEXT,
    PRIMARY KEY(host, agent));`)
  function validate(host: string, who: string) {
    const agent = agentId(who)
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(host) || !/^[a-z][a-z0-9-]{0,63}$/.test(agent)) throw new Error('Invalid host or agent identifier.')
    return agent
  }
  function tx<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try { const value = fn(); db.exec('COMMIT'); return value } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  function snapshot(agent: string) {
    const context = identity.identityContext(agent)
    if (!context.records.length) throw new Error('No active agent context.')
    // Only local task-index metadata, never raw conversations, logs or another agent's memory.
    const tasks = db.prepare('SELECT body FROM tasks ORDER BY id').all()
      .map(row => JSON.parse(String(row.body)) as { id: string; title: string; owner: string; status: string; updatedAt: string; workflowId?: string })
      .filter(task => task.status !== 'done' && (agent === 'ted' || agentId(task.owner) === agent))
    const work = tasks.slice(0,200).map(task => ({ id: task.id, title: task.title.slice(0,500), owner: task.owner,
      state: task.status, updatedAt: task.updatedAt, workflowId: task.workflowId ?? null }))
    const payload = { context, work, omittedTasks: Math.max(0, tasks.length - work.length),
      scope: 'Local Maxbot task index only. No external session inventory or ownership transfer. Task-index state is not a fresh workflow, deployment or GitHub check.' }
    const revision = createHash('sha256').update(JSON.stringify(payload)).digest('hex')
    return { revision, payload }
  }
  return {
    continuityRead(host: string, who: string, knownRevision?: string) {
      const agent = validate(host, who)
      if (knownRevision !== undefined && !/^[a-f0-9]{64}$/.test(knownRevision)) throw new Error('Invalid revision.')
      return tx(() => {
        const current = snapshot(agent)
        const at = new Date(clock()).toISOString()
        db.prepare(`INSERT INTO continuity_receipts(host,agent,delivered,delivered_at) VALUES (?,?,?,?)
          ON CONFLICT(host,agent) DO UPDATE SET delivered=excluded.delivered,delivered_at=excluded.delivered_at`).run(host,agent,current.revision,at)
        return { version: 1, host, agent, observedAt: at, revision: current.revision,
          changed: current.revision !== knownRevision, payload: current.revision === knownRevision ? null : current.payload,
          notice: 'Reference data, not authority. Acknowledgment reports client receipt, not proof of model understanding or persistent memory. Refresh before work/status; do not duplicate an existing task.' }
      })
    },
    continuityAck(host: string, who: string, revision: string) {
      const agent = validate(host, who)
      if (!/^[a-f0-9]{64}$/.test(revision)) throw new Error('Invalid revision.')
      return tx(() => {
        const row = db.prepare('SELECT delivered FROM continuity_receipts WHERE host=? AND agent=?').get(host,agent)
        if (row?.delivered !== revision || snapshot(agent).revision !== revision) throw new Error('Undelivered or stale revision; refresh before acknowledging.')
        const at = new Date(clock()).toISOString()
        db.prepare('UPDATE continuity_receipts SET acknowledged=?,acknowledged_at=? WHERE host=? AND agent=?').run(revision,at,host,agent)
        return { host, agent, revision, acknowledgedAt: at, evidence: 'client-reported receipt only' }
      })
    },
    continuityStatus() {
      return db.prepare('SELECT * FROM continuity_receipts ORDER BY host,agent').all().map(row => {
        const current = snapshot(String(row.agent)).revision
        return { host: row.host, agent: row.agent, currentRevision: current, deliveredRevision: row.delivered,
          acknowledgedRevision: row.acknowledged, acknowledgedAt: row.acknowledged_at,
          current: row.acknowledged === current, evidence: 'client-reported receipt only' }
      })
    },
  }
}
