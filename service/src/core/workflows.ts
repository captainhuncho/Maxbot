import { createHash, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Run, Task } from './store.js'
import { submissions, type Submission } from './submissions.js'

export type Stage = 'plan' | 'draft' | 'review'
export type WorkflowState = Stage | 'awaiting_owner' | 'blocked' | 'done'
export type Artifact = { id: string; content: string; runId: string; stage: 'plan' | 'draft' }
export type Review = { artifactId: string; verdict: 'pass' | 'block'; checks: { criterion: number; passed: boolean; evidence: string }[]; runId: string }
export type Handoff = { content: string } | Omit<Review, 'runId'>
export type Workflow = {
  id: string; taskId: string; title: string; context: string; criteria: string[]
  state: WorkflowState; attempts: number; revision: number; activeRun?: string
  plan?: Artifact; draft?: Artifact; review?: Review; history: (Artifact | Review)[]
  blockedReason?: string; resumeAt?: Stage; accepted?: { artifactId: string; at: string; actor: 'local-owner' }
  createdAt: string; updatedAt: string
}
export const stageRoles = { plan: 'planner', draft: 'writer', review: 'reviewer' } as const

/** Transitions, run claims, artifacts and board status commit together. */
export function workflowRepository(db: DatabaseSync, clock: () => number) {
  const receipts = submissions(db)
  db.exec('CREATE TABLE IF NOT EXISTS workflows (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
  const now = () => new Date(clock()).toISOString()
  const get = (id: string): Workflow => {
    const row = db.prepare('SELECT body FROM workflows WHERE id=?').get(id)
    if (!row) throw new Error('Workflow not found.')
    return JSON.parse(String(row.body))
  }
  const put = (w: Workflow) => {
    w.updatedAt = now()
    db.prepare('INSERT INTO workflows VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(w.id, JSON.stringify(w))
  }
  const getRun = (id: string): Run => {
    const row = db.prepare('SELECT body FROM runs WHERE id=?').get(id)
    if (!row) throw new Error('Workflow run missing.')
    return JSON.parse(String(row.body))
  }
  const putRun = (r: Run) => db.prepare('INSERT INTO runs VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(r.id, JSON.stringify(r))
  function board(w: Workflow, status: Task['status']) {
    const row = db.prepare('SELECT body FROM tasks WHERE id=?').get(w.taskId)
    if (!row) throw new Error('Workflow task missing.')
    const task: Task = JSON.parse(String(row.body))
    db.prepare('UPDATE tasks SET body=? WHERE id=?').run(JSON.stringify({ ...task, status, updatedAt: now() }), task.id)
  }
  function tx<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try { const result = fn(); db.exec('COMMIT'); return result } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  function recover(w: Workflow): Workflow {
    if (!w.activeRun) return w
    const r = getRun(w.activeRun)
    if (r.status === 'running' && r.leaseUntil > now()) return w
    if (r.status === 'running') putRun({ ...r, status: 'interrupted', updatedAt: now() })
    const next: Workflow = { ...w, state: 'blocked', resumeAt: w.state as Stage, activeRun: undefined, blockedReason: 'Worker interrupted; inspect evidence before retrying.' }
    put(next); board(next, 'waiting')
    return next
  }
  function active(w: Workflow, runId: string) {
    const r = getRun(runId)
    if (w.activeRun !== runId || r.status !== 'running' || r.leaseUntil <= now()) throw new Error('Workflow run is stale or no longer active.')
    if (!['plan', 'draft', 'review'].includes(w.state)) throw new Error('Workflow is not executing a stage.')
    return r
  }
  return {
    createWorkflow(title: string, context: string, criteria: string[], submission?: Submission): Workflow {
      if (!title.trim() || title.length > 500 || context.length > 60000 || !criteria.length || criteria.length > 20
        || criteria.some(c => !c.trim() || c.length > 2000)) throw new Error('Provide a title, bounded context, and 1–20 acceptance criteria.')
      return tx(() => {
        const prior = submission && receipts.get(submission, 'document')
        if (prior) return get(prior)
        const ids = db.prepare('SELECT id FROM tasks').all()
        const taskId = String(ids.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1)
        const w: Workflow = { id: randomUUID(), taskId, title, context, criteria, state: 'plan', attempts: 0, revision: 0, history: [], createdAt: now(), updatedAt: now() }
        const task: Task = { id: taskId, title, owner: 'team', workflowId: w.id, status: 'todo', priority: 'normal', updatedAt: now() }
        db.prepare('INSERT INTO tasks VALUES (?,?)').run(taskId, JSON.stringify(task)); put(w)
        if (submission) receipts.put(submission, 'document', w.id)
        return w
      })
    },
    workflow: (id: string) => tx(() => recover(get(id))),
    claimWorkflow(id: string, provider: string, model: string, expectedStage: Stage): { workflow: Workflow; run: Run; stage: Stage } {
      return tx(() => {
        const w = recover(get(id))
        if (w.activeRun) throw new Error('Workflow already has an active worker.')
        if (w.state !== expectedStage) throw new Error('Workflow stage changed before worker claim.')
        if (!['plan', 'draft', 'review'].includes(w.state)) throw new Error('Workflow requires owner action before it can run.')
        if (w.attempts >= 9) throw new Error('Workflow reached its nine-run budget.')
        const stage = w.state as Stage
        const run: Run = { id: randomUUID(), taskId: w.taskId, workflowId: w.id, role: stageRoles[stage], channel: 'workflow', provider, model,
          status: 'running', steps: 0, startedAt: now(), updatedAt: now(), leaseUntil: new Date(clock() + 120_000).toISOString() }
        const next = { ...w, attempts: w.attempts + 1, activeRun: run.id }
        putRun(run); put(next); board(next, 'doing')
        return { workflow: next, run, stage }
      })
    },
    completeWorkflowStage(id: string, runId: string, handoff: Handoff): Workflow {
      return tx(() => {
        const w = get(id); const run = active(w, runId)
        let next: Workflow
        if (w.state === 'plan' || w.state === 'draft') {
          if (!('content' in handoff) || !handoff.content.trim() || handoff.content.length > 60000) throw new Error('Missing or oversized handoff content.')
          const revision = w.state === 'draft' ? w.revision + 1 : w.revision
          const artifact: Artifact = { id: createHash('sha256').update(`${id}:${runId}:${handoff.content}`).digest('hex'), content: handoff.content, runId, stage: w.state }
          next = { ...w, revision, [w.state]: artifact, review: undefined, state: w.state === 'plan' ? 'draft' : 'review', history: [...w.history, artifact] }
        } else {
          if (!('verdict' in handoff) || !w.draft || handoff.artifactId !== w.draft.id) throw new Error('Review must name the current draft artifact.')
          if (!['pass', 'block'].includes(handoff.verdict) || handoff.checks.length !== w.criteria.length
            || new Set(handoff.checks.map(c => c.criterion)).size !== w.criteria.length
            || handoff.checks.some(c => !Number.isInteger(c.criterion) || c.criterion < 0 || c.criterion >= w.criteria.length || typeof c.passed !== 'boolean' || !c.evidence.trim() || c.evidence.length > 4000)
            || (handoff.verdict === 'pass' && handoff.checks.some(c => !c.passed))) throw new Error('Review must cover every criterion with evidence; failing checks cannot pass.')
          const review: Review = { ...handoff, runId }
          next = { ...w, review, state: handoff.verdict === 'pass' ? 'awaiting_owner' : 'blocked',
            resumeAt: handoff.verdict === 'block' ? 'draft' : undefined,
            blockedReason: handoff.verdict === 'block' ? 'Reviewer requested changes.' : undefined, history: [...w.history, review] }
        }
        next.activeRun = undefined
        putRun({ ...run, status: 'completed', output: JSON.stringify(handoff), updatedAt: now() }); put(next); board(next, 'waiting')
        return next
      })
    },
    failWorkflowStage(id: string, runId: string, reason: string, status: 'failed' | 'incomplete' | 'refused' | 'step_limit' = 'failed') {
      return tx(() => {
        const w = get(id); const run = active(w, runId)
        const next: Workflow = { ...w, state: 'blocked', activeRun: undefined, resumeAt: w.state as Stage, blockedReason: reason }
        putRun({ ...run, status, updatedAt: now() }); put(next); board(next, 'waiting')
        return next
      })
    },
    retryWorkflow(id: string) {
      return tx(() => {
        const w = recover(get(id))
        if (w.state !== 'blocked' || !w.resumeAt || w.attempts >= 9) throw new Error('Workflow cannot be retried.')
        const next = { ...w, state: w.resumeAt, blockedReason: undefined, resumeAt: undefined, review: undefined }
        put(next); board(next, 'todo'); return next
      })
    },
    // Only the local owner CLI exposes this operation. It is never a model tool.
    acceptWorkflow(id: string, artifactId: string) {
      return tx(() => {
        const w = recover(get(id))
        if (w.state !== 'awaiting_owner' || !w.draft || w.draft.id !== artifactId || w.review?.artifactId !== artifactId || w.review.verdict !== 'pass') throw new Error('Only the current reviewed artifact can be accepted.')
        const next: Workflow = { ...w, state: 'done', accepted: { artifactId, at: now(), actor: 'local-owner' } }
        put(next); board(next, 'done'); return next
      })
    },
  }
}
