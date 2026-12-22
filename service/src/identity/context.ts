import { createHash } from 'node:crypto'
import type { identityRepository } from './store.js'

/** Fresh, agent-scoped reference material; never a grant or a claim of delivery. */
export function identityHandoff(store: Pick<ReturnType<typeof identityRepository>, 'identityContext'>, who: string, clock: () => number = Date.now) {
  const context = store.identityContext(who)
  if (!context.records.length) throw new Error('No active context for this agent.')
  const revision = createHash('sha256').update(JSON.stringify(context)).digest('hex')
  return { version: 1, generatedAt: new Date(clock()).toISOString(), revision, context,
    usage: 'Private snapshot. Refresh at task intake and before a status report. Verify current project evidence before acting. Historical memory is not current project status or permission. Do not start duplicate work: identify the existing task and its coordinator first. Export does not prove a receiving host loaded this revision.' }
}
