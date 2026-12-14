import type { ModelProvider } from '../core/runtime.js'

/** Load only the selected adapter. No automatic fallback sends data to another provider. */
export async function configuredProvider(env: NodeJS.ProcessEnv = process.env): Promise<ModelProvider> {
  const provider = env.COS_PROVIDER ?? 'anthropic'
  if (provider === 'anthropic') {
    const { anthropicProvider } = await import('./anthropic.js')
    const { default: Anthropic } = await import('@anthropic-ai/sdk')
    return anthropicProvider(env.COS_MODEL || 'claude-opus-5-5', new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 0, timeout: 60_000 }))
  }
  if (provider === 'openai') {
    if (!env.COS_MODEL) throw new Error('COS_MODEL is required when COS_PROVIDER=openai.')
    const { openaiProvider } = await import('./openai.js')
    const { default: OpenAI } = await import('openai')
    return openaiProvider(env.COS_MODEL, new OpenAI({ apiKey: env.OPENAI_API_KEY, maxRetries: 0, timeout: 60_000 }))
  }
  throw new Error('Unsupported COS_PROVIDER. Choose anthropic or openai.')
}
