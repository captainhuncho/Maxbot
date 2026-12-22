import { codingContract } from './contract.js'
import { critiqueCoding } from './critique.js'
import { snapshotBrief } from '../coding/artifact.js'
import { checkCodingSandbox } from '../coding/readiness.js'
import { runCodingJob } from '../coding/team.js'
import { runWorkflow } from '../core/team.js'
import { configuredWorker } from '../providers/index.js'
import type { createStore } from '../core/store.js'
import type { ProjectScope, Dispatch } from './store.js'

type Store = ReturnType<typeof createStore>
export function registerProject(store: Store, id: string, scope: ProjectScope) {
  const snapshot = snapshotBrief({ ...scope, title: 'Validate project scope', request: 'Validate owner-selected scope', criteria: ['Scope is readable'] })
  return store.registerProject({ id, scope: { repo: snapshot.repo, files: snapshot.files, editable: snapshot.editable, testArgv: snapshot.testArgv } })
}
export function createTeamCodingJob(store: Store, projectId: string, title: string, request: string, criteria: string[]) {
  const project = store.projects().find(p => p.id === projectId)
  if (!project) throw new Error('Project is not registered by the owner.')
  return store.createCodingJob(snapshotBrief({ ...project.scope, title, request, criteria }), projectId)
}
function scopeAllowed(store: Store, id: string) {
  const job = store.codingJob(id)
  const project = store.projects().find(p => p.id === job.projectId)
  if (!project || ['repo', 'files', 'editable', 'testArgv'].some(k => JSON.stringify(project.scope[k as keyof ProjectScope]) !== JSON.stringify(job.snapshot[k as keyof ProjectScope]))) throw new Error('Coding job does not match a currently registered project scope.')
  return job
}
export function dispatchTeamJob(store: Store, kind: Dispatch['kind'], id: string) {
  const existing = store.dispatches().find(d => d.kind === kind && d.targetId === id)
  if (existing) return existing
  if (kind === 'coding') {
    if (scopeAllowed(store, id).state !== 'queued') throw new Error('Coding job is not queued.')
  } else if (store.workflow(id).state !== 'plan') throw new Error('Document workflow is not newly queued.')
  return store.enqueueDispatch(kind, id)
}

export type Executors = { coding: (id: string) => Promise<{ state: string }>; document: (id: string) => Promise<{ state: string }> }
/** One persisted dispatch; never runs inside a phone reply or Ted's own model turn. */
export async function workTeamOnce(store: Store, executors?: Executors) {
  const dispatch = store.claimDispatch()
  if (!dispatch) return undefined
  let active = true
  const heartbeat = setInterval(() => { try { store.heartbeatDispatch(dispatch.id, dispatch.claim!) } catch { active = false } }, 30000)
  try {
    if (dispatch.kind === 'coding') scopeAllowed(store, dispatch.targetId)
    const runners = executors ?? {
      coding: async (id: string) => {
        if (!(await checkCodingSandbox()).ready) throw new Error('Sandbox unavailable.')
        await runCodingJob(store, id, role => configuredWorker(role))
        return critiqueCoding(store, dispatch, role => configuredWorker(role), async () => { scopeAllowed(store, id); return runCodingJob(store, id, role => configuredWorker(role)) })
      },
      document: (id: string) => runWorkflow(store, id, role => configuredWorker(role)),
    }
    const result = await runners[dispatch.kind](dispatch.targetId)
    if (!active) throw new Error('Dispatch lease lost.')
    return store.finishDispatch(dispatch.id, dispatch.claim!, result.state === 'awaiting_owner' || result.state === 'done' ? 'completed' : 'blocked',
      result.state === 'awaiting_owner' ? 'Deliverable awaits owner acceptance.' : result.state === 'done' ? 'Previously accepted deliverable.' : 'Worker blocked; inspect target evidence.')
  } catch {
    try { return store.finishDispatch(dispatch.id, dispatch.claim!, 'blocked', 'Dispatch failed; inspect configuration and target evidence. No automatic retry.') }
    catch { return store.dispatches().find(d => d.id === dispatch.id) }
  } finally { clearInterval(heartbeat) }
}

/** Deterministic evidence digest: queue completion is not owner acceptance. */
export function teamBrief(store: Store) {
  const dispatches = store.dispatches()
  const tasks = store.tasks().filter(t => t.status !== 'done').map(task => {
    if (!task.workflowId) return { id: task.id, title: task.title, owner: task.owner, state: task.status, priority: task.priority, due: task.due, note: task.note }
    const coding = task.workflowId.startsWith('code:')
    const id = coding ? task.workflowId.slice(5) : task.workflowId
    const d = dispatches.find(x => x.kind === (coding ? 'coding' : 'document') && x.targetId === id)
    if (coding) {
      const job = store.codingJob(id)
      const contract = codingContract(job)
      return { id: task.id, title: task.title, owner: task.owner, kind: 'coding', targetId: id, state: job.state === 'awaiting_owner' && job.teamGate?.state === 'pending' ? 'peer_review' : job.state, dispatch: d?.state,
        contract, artifactId: job.artifact?.id, teamGate: job.teamGate, revision: job.revision, testsPassed: job.tests?.passed, review: job.review?.verdict, blocker: job.reason ?? (d?.state === 'blocked' ? d.reason : undefined),
        nextAction: contract.readyForOwnerAcceptance ? 'Owner: inspect exact artifact, then code-accept if satisfied.' : d?.state === 'queued' ? 'Waiting for team worker.' : job.state === 'blocked' || d?.state === 'blocked' ? 'Inspect evidence; do not automatically retry.' : 'Track current stage.' }
    }
    const w = store.workflow(id)
    return { id: task.id, title: task.title, owner: task.owner, kind: 'document', targetId: id, state: w.state, dispatch: d?.state,
      artifactId: w.draft?.id, review: w.review?.verdict, blocker: w.blockedReason ?? (d?.state === 'blocked' ? d.reason : undefined),
      nextAction: w.state === 'awaiting_owner' ? 'Owner: inspect exact draft, then workflow-accept if satisfied.' : d?.state === 'queued' ? 'Waiting for team worker.' : 'Track stage and inspect any blocker.' }
  })
  return { tasks, needsOwner: tasks.filter(t => t.state === 'awaiting_owner' && (!('contract' in t) || t.contract?.readyForOwnerAcceptance === true)), blocked: tasks.filter(t => t.state === 'blocked' || ('blocker' in t && t.blocker)),
    dispatches, note: 'Evidence is local saved state, not a fresh GitHub or site check. Completed dispatch means delivery, not owner acceptance or shipping.' }
}
