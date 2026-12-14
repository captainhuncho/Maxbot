import { Ajv } from 'ajv'

export type ToolDefinition = {
  name: string
  description: string
  parameters: { type: 'object'; properties?: Record<string, unknown>; required?: string[] }
}
export type ToolCall = { id: string; name: string; input: unknown }
export type ToolResult = { id: string; content: string; error?: boolean }
export type ModelTurn = {
  text: string
  calls: ToolCall[]
  status: 'complete' | 'tools' | 'continue' | 'refused' | 'incomplete'
}
export type SessionOptions = {
  system: string
  input: string
  tools: ToolDefinition[]
  effort: 'low' | 'medium'
}
export interface ModelSession {
  next(results?: ToolResult[]): Promise<ModelTurn>
}
export interface ModelProvider {
  start(options: SessionOptions): ModelSession
}
export type TurnOutcome = { status: 'completed' | 'refused' | 'incomplete' | 'step_limit'; output: string }

/** Providers propose calls; this host-owned dispatcher decides what may execute. */
export async function runTurn(options: SessionOptions & {
  provider: ModelProvider
  execute: (name: string, input: Record<string, unknown>) => Promise<string>
  maxSteps?: number
  checkpoint?: (step: number) => void
}): Promise<TurnOutcome> {
  const ajv = new Ajv()
  const validators = new Map(options.tools.map(tool => [tool.name,
    ajv.compile({ ...tool.parameters, additionalProperties: false }),
  ]))
  const session = options.provider.start(options)
  const seen = new Set<string>()
  let results: ToolResult[] | undefined
  for (let step = 0; step < (options.maxSteps ?? 12); step++) {
    options.checkpoint?.(step)
    const turn = await session.next(results)
    options.checkpoint?.(step + 1)
    results = undefined
    if (turn.status === 'refused') return { status: 'refused', output: "Sorry, I can't help with that one." }
    if (turn.status === 'incomplete') return { status: 'incomplete', output: 'The model response was incomplete. The task is not finished.' }
    if (turn.status === 'complete') return turn.text.trim()
      ? { status: 'completed', output: turn.text.trim() }
      : { status: 'incomplete', output: 'The model returned no answer. The task is not finished.' }
    if (turn.status === 'continue') continue
    if (!turn.calls.length) throw new Error('Provider requested tools without any calls.')
    results = []
    // Execute sequentially: later board operations must observe earlier writes.
    for (const call of turn.calls) {
      options.checkpoint?.(step + 1)
      if (!call.id || seen.has(call.id)) throw new Error('Provider returned a duplicate or missing tool call ID.')
      seen.add(call.id)
      const validate = validators.get(call.name)
      if (!validate || !validate(call.input)) {
        results.push({ id: call.id, content: 'Tool unavailable or arguments invalid.', error: true })
        continue
      }
      try {
        results.push({ id: call.id, content: await options.execute(call.name, call.input as Record<string, unknown>) })
      } catch {
        // Do not send raw connector errors (which may contain credentials) to a model.
        results.push({ id: call.id, content: 'Tool failed. Its outcome is unconfirmed; do not assume success or blindly repeat an external action.', error: true })
      }
    }
  }
  return { status: 'step_limit', output: 'The task reached its step limit and is not finished. Check the board before continuing.' }
}
