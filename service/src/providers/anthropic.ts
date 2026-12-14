import Anthropic from '@anthropic-ai/sdk'
import type { ModelProvider } from '../core/runtime.js'

export function anthropicProvider(model: string, client = new Anthropic({ maxRetries: 0, timeout: 60_000 })): ModelProvider {
  return {
    start(options) {
      const messages: Anthropic.MessageParam[] = [{ role: 'user', content: options.input }]
      return {
        async next(results) {
          if (results) messages.push({ role: 'user', content: results.map(r => ({
            type: 'tool_result', tool_use_id: r.id, content: r.content, is_error: r.error,
          })) })
          const response = await client.messages.create({
            model, max_tokens: 16000, system: options.system, messages,
            tools: options.tools.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters })),
            output_config: { effort: options.effort },
          })
          messages.push({ role: 'assistant', content: response.content })
          return {
            text: response.content.filter(b => b.type === 'text').map(b => b.text).join('\n'),
            calls: response.content.filter(b => b.type === 'tool_use').map(b => ({ id: b.id, name: b.name, input: b.input })),
            status: response.stop_reason === 'refusal' ? 'refused' : response.stop_reason === 'max_tokens' ? 'incomplete'
              : response.stop_reason === 'pause_turn' ? 'continue' : response.stop_reason === 'tool_use' ? 'tools'
                : response.stop_reason === 'end_turn' || response.stop_reason === 'stop_sequence' ? 'complete' : 'incomplete',
          }
        },
      }
    },
  }
}
