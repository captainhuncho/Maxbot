import OpenAI from 'openai'
import type { ResponseInput } from 'openai/resources/responses/responses'
import type { ModelProvider } from '../core/runtime.js'

export function openaiProvider(model: string, client = new OpenAI({ maxRetries: 0, timeout: 60_000 })): ModelProvider {
  return {
    start(options) {
      const input: ResponseInput = [{ role: 'user', content: options.input }]
      return {
        async next(results) {
          if (results) input.push(...results.map(r => ({
            type: 'function_call_output' as const, call_id: r.id,
            output: r.error ? `Error: ${r.content}` : r.content,
          })))
          const response = await client.responses.create({
            model, instructions: options.system, input, store: false,
            max_output_tokens: 16000,
            tools: options.tools.map(t => ({ type: 'function', name: t.name, description: t.description,
              parameters: t.parameters, strict: false })),
            // Preserve opaque reasoning items locally between tool calls, without server-side storage.
            include: ['reasoning.encrypted_content'],
          })
          input.push(...response.output.filter(b => b.type === 'message' || b.type === 'function_call' || b.type === 'reasoning'))
          const calls = response.output.filter(b => b.type === 'function_call').map(b => {
            let args: unknown
            try { args = JSON.parse(b.arguments) } catch { args = null }
            return { id: b.call_id, name: b.name, input: args }
          })
          const refused = response.output.some(b => b.type === 'message' && b.content.some(c => c.type === 'refusal'))
          return {
            text: response.output_text,
            calls,
            status: refused ? 'refused' : response.status !== 'completed' ? 'incomplete' : calls.length ? 'tools' : 'complete',
          }
        },
      }
    },
  }
}
