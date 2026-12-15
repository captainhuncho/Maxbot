import type { ModelProvider } from '../core/runtime.js'

/** Load only the selected adapter. No automatic fallback sends data to another provider. */
export async function configuredProvider(env: NodeJS.ProcessEnv = process.env): Promise<ModelProvider> {
  const provider = env.COS_PROVIDER ?? 'codex-cli'
  if (provider === 'codex-cli' || provider === 'claude-cli') {
    const { subscriptionProvider, subscriptionStatus } = await import('./subscription.js')
    const status = await subscriptionStatus(provider, env)
    if (!status.ready) throw new Error(`${provider}: ${status.reason}. Use the official CLI subscription login; no API fallback is enabled.`)
    return subscriptionProvider(provider, env.COS_MODEL || undefined, env)
  }
  if (['openai', 'anthropic'].includes(provider) && env.COS_ALLOW_API_BILLING !== '1') throw new Error('API billing is disabled. Choose codex-cli or claude-cli for subscription access.')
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
  throw new Error('Unsupported COS_PROVIDER. Choose codex-cli or claude-cli. API adapters require explicit billing opt-in; Gemini CLI is not integrated yet.')
}

/** Per-role selection is host configuration, never supplied by a model handoff. */
export async function configuredWorker(role: import('../core/team.js').WorkerRole | 'pho' | 'popo' | 'designer' | 'tester' | 'ted', env: NodeJS.ProcessEnv = process.env) {
  const prefix = `COS_${role.toUpperCase()}`
  const providerName = env[`${prefix}_PROVIDER`] ?? env.COS_PROVIDER ?? 'codex-cli'
  const changedProvider = providerName !== (env.COS_PROVIDER ?? 'codex-cli')
  const model = env[`${prefix}_MODEL`] ?? (changedProvider ? undefined : env.COS_MODEL)
    ?? (providerName === 'anthropic' ? 'claude-opus-5-5' : undefined)
  if (!model && !['codex-cli', 'claude-cli'].includes(providerName)) throw new Error(`Set ${prefix}_MODEL for the selected worker provider.`)
  const provider = await configuredProvider({ ...env, COS_PROVIDER: providerName, COS_MODEL: model })
  return { provider, providerName, model: model || 'subscription-default' }
}
