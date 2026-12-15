import { runTurn } from './runtime.js'
import type { createStore } from './store.js'

export async function recordedTurn(options: Parameters<typeof runTurn>[0] & {
  store: ReturnType<typeof createStore>
  channel: string
  providerName: string
  model: string
  taskId?: string
}) {
  const run = options.store.startRun({ taskId: options.taskId, channel: options.channel, provider: options.providerName, model: options.model })
  try {
    const result = await runTurn({ ...options, checkpoint: step => options.store.checkpoint(run.id, step) })
    options.store.finishRun(run.id, result.status, result.output)
    return result.output
  } catch (error) {
    // Record a failure without persisting provider errors or credentials.
    try { options.store.finishRun(run.id, 'failed') } catch { /* A recovered run stays interrupted. */ }
    throw error
  }
}
