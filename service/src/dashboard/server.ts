import express from 'express'
import { createHash, randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import type { createStore } from '../core/store.js'
import { snapshotBrief } from '../coding/artifact.js'
import { dispatchTeamJob, teamBrief, workTeamOnce, type Executors } from '../coordinator/team.js'

type Store = ReturnType<typeof createStore>
export type Archive = { tasks: Record<string, unknown>[]; details: Record<string, unknown> }

/** Local owner dashboard. Model workers never receive HTTP/session credentials. */
export function createDashboard(store: Store, options: { assets: string; archive?: Archive; executors?: Executors; intervalMs?: number; autoStart?: boolean } ) {
  const app = express()
  const csrfToken = randomBytes(32).toString('hex')
  let remaining = 5; let running = options.autoStart !== false; let busy = false; let closing = false
  let tickPromise: Promise<void> | undefined
  const worker = () => ({ running, remaining, busy })
  async function tick() {
    if (closing || !running || busy || remaining <= 0) return
    busy = true
    try { if (await workTeamOnce(store, options.executors)) remaining-- }
    catch { running = false }
    finally { busy = false; if (remaining <= 0) running = false }
  }
  const wake = () => {
    if (busy) return tickPromise ?? Promise.resolve()
    tickPromise = tick(); return tickPromise
  }
  const timer = setInterval(() => { void wake() }, options.intervalMs ?? 2000)
  timer.unref()
  // Loopback binding plus Host and Origin checks prevent remote-site reads and cross-site submissions.
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    const host = req.headers.host ?? ''
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) return res.status(403).json({ error: 'Open the dashboard through its local address.' })
    if (req.headers.origin && req.headers.origin !== `http://${host}`) return res.status(403).json({ error: 'Cross-site requests are not allowed.' })
    if (req.headers['sec-fetch-site'] === 'cross-site') return res.status(403).json({ error: 'Cross-site requests are not allowed.' })
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" })
    if (req.method !== 'GET' && req.header('X-Maxbot-CSRF') !== csrfToken) return res.status(403).json({ error: 'Reload the dashboard before submitting.' })
    next()
  })
  app.use(express.json({ limit: '24kb', type: 'application/json' }))
  function rows() {
    const brief = teamBrief(store)
    const active = new Map(brief.tasks.map(t => [t.id, t]))
    return store.tasks().map(t => ({ ...t, state: t.status, ...active.get(t.id), source: 'main',
      ...(t.status === 'done' ? { state: 'done', kind: t.workflowId?.startsWith('code:') ? 'coding' : 'document', targetId: t.workflowId?.replace(/^code:/, ''), nextAction: 'Accepted locally. This does not mean deployed.' } : {}) }))
  }
  app.get('/api/session', (_req, res) => res.json({ csrfToken }))
  app.get('/api/state', (_req, res) => res.json({ tasks: [...rows(), ...(options.archive?.tasks ?? [])],
    projects: store.projects().map(p => ({ id: p.id })), worker: worker(), updatedAt: new Date().toISOString() }))
  app.get('/api/task', (req, res) => {
    if (typeof req.query.id !== 'string' || !['main', 'trial'].includes(String(req.query.source))) return res.status(400).json({ error: 'Select a task.' })
    if (req.query.source === 'trial') {
      const task = options.archive?.tasks.find(t => t.id === req.query.id)
      if (!task) return res.status(404).json({ error: 'Task not found.' })
      return res.json({ task, detail: options.archive?.details[req.query.id] })
    }
    const task = rows().find(t => t.id === req.query.id)
    if (!task) return res.status(404).json({ error: 'Task not found.' })
    const underlying = store.tasks().find(t => t.id === task.id)!
    const id = underlying.workflowId
    if (!id) return res.json({ task, detail: { note: underlying.note ?? 'No deliverable yet.' } })
    const detail = id.startsWith('code:') ? store.codingJob(id.slice(5)) : store.workflow(id)
    const dispatch = store.dispatches().find(d => d.targetId === detail.id)
    const runs = store.runs().filter(r => r.taskId === task.id).map(r => ({ role: r.role, provider: r.provider, model: r.model,
      status: r.status, steps: r.steps, startedAt: r.startedAt, updatedAt: r.updatedAt }))
    return res.json({ task, detail: { ...detail, discussion: dispatch?.discussion, runs } })
  })
  app.post('/api/goals', (req, res) => {
    const b = req.body
    if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).some(k => !['title', 'goal', 'criteria', 'projectId', 'submissionId'].includes(k))
      || typeof b.title !== 'string' || !b.title.trim() || b.title.length > 200
      || typeof b.goal !== 'string' || !b.goal.trim() || b.goal.length > 10000
      || !Array.isArray(b.criteria) || !b.criteria.length || b.criteria.length > 10 || b.criteria.some((c: unknown) => typeof c !== 'string' || !c.trim() || c.length > 1000)
      || (b.projectId !== undefined && (typeof b.projectId !== 'string' || !/^[a-z0-9_-]{0,64}$/.test(b.projectId)))
      || typeof b.submissionId !== 'string' || !/^[a-f0-9-]{36}$/.test(b.submissionId)) return res.status(400).json({ error: 'Enter a title, a goal, and 1–10 success criteria within the form limits.' })
    const body = { title: b.title.trim(), goal: b.goal.trim(), criteria: b.criteria.map((c: string) => c.trim()), projectId: b.projectId || '' }
    const submission = { key: b.submissionId, fingerprint: createHash('sha256').update(JSON.stringify(body)).digest('hex') }
    try {
      const kind = body.projectId ? 'coding' : 'document'
      const project = body.projectId ? store.projects().find(p => p.id === body.projectId) : undefined
      if (body.projectId && !project) return res.status(400).json({ error: 'Choose an owner-registered project or a written deliverable.' })
      // Queue limits are also enforced by the coordinator. A saved undispatched target remains visible.
      const job = project ? store.createCodingJob(snapshotBrief({ ...project.scope, title: body.title, request: body.goal, criteria: body.criteria }), project.id, submission)
        : store.createWorkflow(body.title, body.goal, body.criteria, submission)
      const dispatch = dispatchTeamJob(store, kind, job.id)
      res.status(202).json({ taskId: job.taskId, state: dispatch.state })
      void wake()
    } catch { res.status(409).json({ error: 'Goal could not be queued. Refresh the board before retrying; reuse this submission to avoid duplicates.' }) }
  })
  app.post('/api/worker', (_req, res) => {
    if (!running && !busy && !closing) { remaining = 5; running = true }
    res.json(worker()); void wake()
  })
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }))
  app.use(express.static(resolve(options.assets), { index: 'index.html', dotfiles: 'deny' }))
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    void error; void _next
    res.status(400).json({ error: 'Request could not be processed.' })
  })
  return { app, worker, close: async () => { closing = true; running = false; clearInterval(timer); await tickPromise }, tick: wake }
}
