import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Run, Task } from '../core/store.js'
import { verifyArtifact, type CodeArtifact, type Snapshot } from './artifact.js'
import type { TestEvidence } from './sandbox.js'
import { submissions, type Submission } from '../core/submissions.js'

export type CodeReview = { artifactId: string; verdict: 'pass' | 'block'; checks: { criterion: number; passed: boolean; evidence: string }[]; security: { passed: boolean; evidence: string } }
export type CodingJob = {
  id: string; taskId: string; projectId?: string; snapshot: Snapshot; state: 'queued' | 'building' | 'testing' | 'reviewing' | 'awaiting_owner' | 'blocked' | 'done'
  runId?: string; artifact?: CodeArtifact; tests?: TestEvidence; review?: CodeReview; reason?: string
  teamGate?: { state: 'pending' | 'approved' | 'blocked'; artifactId?: string }; revision?: number; previous?: { artifact?: CodeArtifact; tests?: TestEvidence; review?: CodeReview }[]; teamAdvice?: string
  workers?: Record<string, { provider: string; model: string }>; acceptedAt?: string; updatedAt: string
}
export function codingRepository(db: DatabaseSync, clock: () => number) {
  const receipts = submissions(db)
  db.exec('CREATE TABLE IF NOT EXISTS coding_jobs (id TEXT PRIMARY KEY, body TEXT NOT NULL)')
  const now = () => new Date(clock()).toISOString()
  const get = (id: string): CodingJob => {
    const row = db.prepare('SELECT body FROM coding_jobs WHERE id=?').get(id)
    if (!row) throw new Error('Coding job not found.')
    return JSON.parse(String(row.body))
  }
  const put = (job: CodingJob) => {
    job.updatedAt = now()
    db.prepare('INSERT INTO coding_jobs VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(job.id, JSON.stringify(job))
  }
  const runFor = (job: CodingJob): Run => JSON.parse(String(db.prepare('SELECT body FROM runs WHERE id=?').get(job.runId!)?.body))
  const putRun = (run: Run) => db.prepare('INSERT INTO runs VALUES (?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(run.id, JSON.stringify(run))
  const board = (job: CodingJob, status: Task['status']) => {
    const task = JSON.parse(String(db.prepare('SELECT body FROM tasks WHERE id=?').get(job.taskId)?.body)) as Task
    db.prepare('UPDATE tasks SET body=? WHERE id=?').run(JSON.stringify({ ...task, status, updatedAt: now() }), task.id)
  }
  function tx<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try { const result = fn(); db.exec('COMMIT'); return result } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  function active(id: string, runId: string, state?: CodingJob['state']) {
    const job = get(id); const run = runFor(job)
    if (job.runId !== runId || run.status !== 'running' || run.leaseUntil <= now() || !['building', 'testing', 'reviewing'].includes(job.state)
      || (state && job.state !== state)) throw new Error('Coding worker is stale or in the wrong stage.')
    return { job, run }
  }
  const recover = (job: CodingJob) => {
    if (!job.runId || !['building', 'testing', 'reviewing'].includes(job.state)) return job
    const run = runFor(job)
    if (run.status === 'running' && run.leaseUntil > now()) return job
    job.state = 'blocked'; job.reason = 'Worker interrupted. Inspect evidence and create a new job to retry.'
    if (run.status === 'running') putRun({ ...run, status: 'interrupted', updatedAt: now() })
    put(job); board(job, 'waiting'); return job
  }
  return {
    createCodingJob(snapshot: Snapshot, projectId?: string, submission?: Submission): CodingJob {
      return tx(() => {
        const prior = submission && receipts.get(submission, 'coding')
        if (prior) return get(prior)
        const taskId = String(db.prepare('SELECT id FROM tasks').all().reduce((n, row) => Math.max(n, Number(row.id) || 0), 0) + 1)
        const job: CodingJob = { id: randomUUID(), taskId, projectId, snapshot, ...(projectId ? { teamGate: { state: 'pending' as const }, revision: 0, previous: [] } : {}), state: 'queued', updatedAt: now() }
        const task: Task = { id: taskId, title: snapshot.title, owner: 'pho', workflowId: `code:${job.id}`, status: 'todo', priority: 'normal', updatedAt: now() }
        db.prepare('INSERT INTO tasks VALUES (?,?)').run(taskId, JSON.stringify(task)); put(job)
        if (submission) receipts.put(submission, 'coding', job.id)
        return job
      })
    },
    codingJob: (id: string) => tx(() => recover(get(id))),
    claimCodingJob(id: string, workers: NonNullable<CodingJob['workers']>) {
      return tx(() => {
        const job = recover(get(id))
        if (job.state !== 'queued') throw new Error('Coding job is already claimed or requires owner action.')
        const run: Run = { id: randomUUID(), taskId: job.taskId, workflowId: `code:${id}`, role: 'pho-sam-popo', channel: 'coding',
          provider: workers.pho.provider, model: workers.pho.model, status: 'running', steps: 0,
          startedAt: now(), updatedAt: now(), leaseUntil: new Date(clock() + 120000).toISOString() }
        job.state = 'building'; job.runId = run.id; job.workers = workers
        putRun(run); put(job); board(job, 'doing'); return { job, run }
      })
    },
    saveCodeArtifact(id: string, runId: string, artifact: CodeArtifact) {
      return tx(() => {
        const { job } = active(id, runId, 'building'); verifyArtifact(artifact)
        if (JSON.stringify(artifact.snapshot) !== JSON.stringify(job.snapshot)) throw new Error('Artifact changed the owner brief.')
        job.artifact = artifact; job.state = 'testing'; put(job); return job
      })
    },
    saveCodeTests(id: string, runId: string, tests: TestEvidence) {
      return tx(() => {
        const { job } = active(id, runId, 'testing')
        if (tests.artifactId !== job.artifact?.id || JSON.stringify(tests.argv) !== JSON.stringify(job.snapshot.testArgv)
          || tests.runner !== 'bubblewrap' || (tests.passed && (tests.exitCode !== 0 || tests.stopped))) throw new Error('Test evidence does not match the artifact or command.')
        job.tests = tests; job.state = 'reviewing'; put(job); return job
      })
    },
    finishCodeReview(id: string, runId: string, review: CodeReview) {
      return tx(() => {
        const { job, run } = active(id, runId, 'reviewing')
        const validEvidence = (value: { passed: boolean; evidence: string }) => typeof value?.passed === 'boolean' && typeof value.evidence === 'string' && !!value.evidence.trim() && value.evidence.length <= 4000
        if (review.artifactId !== job.artifact?.id || !['pass', 'block'].includes(review.verdict)
          || review.checks.length !== job.snapshot.criteria.length || new Set(review.checks.map(c => c.criterion)).size !== review.checks.length
          || review.checks.some(c => !Number.isInteger(c.criterion) || c.criterion < 0 || c.criterion >= job.snapshot.criteria.length || !validEvidence(c))
          || !validEvidence(review.security) || (review.verdict === 'pass' && (!review.security.passed || review.checks.some(c => !c.passed)))) throw new Error('Review lacks complete, consistent evidence for the exact artifact.')
        job.review = review; job.state = review.verdict === 'pass' && job.tests?.passed ? 'awaiting_owner' : 'blocked'
        if (job.state === 'blocked') job.reason = job.tests?.passed ? 'Popo requested changes.' : 'Sam checks did not pass.'
        putRun({ ...run, status: 'completed', updatedAt: now() }); put(job); board(job, 'waiting'); return job
      })
    },
    failCodingJob(id: string, runId: string) {
      return tx(() => {
        const { job, run } = active(id, runId)
        job.state = 'blocked'; job.reason = 'Coding stage failed or returned an invalid handoff. Inspect available evidence.'
        putRun({ ...run, status: 'failed', updatedAt: now() }); put(job); board(job, 'waiting'); return job
      })
    },
    reviseTeamCodingJob(id: string, advice: string) {
      return tx(() => {
        const job = recover(get(id))
        if (!job.projectId || !job.artifact || !['blocked', 'awaiting_owner'].includes(job.state) || (job.revision ?? 0) >= 1 || !advice.trim() || advice.length > 60000) throw new Error('Team revision is unavailable.')
        job.previous = [...(job.previous ?? []), { artifact: job.artifact, tests: job.tests, review: job.review }]
        job.revision = (job.revision ?? 0) + 1; job.teamAdvice = advice
        job.state = 'queued'; job.teamGate = { state: 'pending' }; job.artifact = undefined; job.tests = undefined; job.review = undefined; job.runId = undefined; job.reason = undefined
        put(job); board(job, 'todo'); return job
      })
    },
    setCodeTeamGate(id: string, artifactId: string, approved: boolean) {
      return tx(() => {
        const job = recover(get(id))
        if (!job.projectId || job.artifact?.id !== artifactId || !['blocked', 'awaiting_owner'].includes(job.state)) throw new Error('Peer decision must bind the current artifact.')
        if (approved && (!job.tests?.passed || job.review?.verdict !== 'pass' || job.state !== 'awaiting_owner')) throw new Error('Peer approval cannot override failed tests or security review.')
        job.teamGate = { state: approved ? 'approved' : 'blocked', artifactId }
        if (!approved) { job.state = 'blocked'; job.reason = 'Peer review requested changes or exhausted the revision budget.' }
        put(job); board(job, 'waiting'); return job
      })
    },
    acceptCodingJob(id: string, artifactId: string) {
      return tx(() => {
        const job = recover(get(id))
        if (job.state !== 'awaiting_owner' || !job.artifact || job.artifact.id !== artifactId || job.tests?.artifactId !== artifactId
          || !job.tests.passed || job.review?.artifactId !== artifactId || job.review.verdict !== 'pass') throw new Error('Only the exact tested and reviewed artifact can be accepted.')
        if (job.projectId && (job.teamGate?.state !== 'approved' || job.teamGate.artifactId !== artifactId)) throw new Error('Team peer review has not approved this artifact.')
        verifyArtifact(job.artifact)
        job.state = 'done'; job.acceptedAt = now(); put(job); board(job, 'done'); return job
      })
    },
  }
}
