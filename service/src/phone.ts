import twilio from 'twilio'

const sid = process.env.TWILIO_ACCOUNT_SID ?? ''
const token = process.env.TWILIO_AUTH_TOKEN ?? ''
export const FROM = process.env.TWILIO_PHONE_NUMBER ?? ''
export const OWNER_PHONE = process.env.OWNER_PHONE ?? ''
export const PUBLIC_URL = (process.env.PUBLIC_URL ?? '').replace(/\/$/, '')

const client = sid && token ? twilio(sid, token) : null

function need() {
  if (!client) throw new Error('Twilio is not configured (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN).')
  return client
}

/** Texts the owner. Long texts are split by Twilio automatically. */
export async function textOwner(body: string) {
  await need().messages.create({ from: FROM, to: OWNER_PHONE, body })
}

/**
 * Calls the owner. The call opens with `opening`, then becomes a two-way
 * conversation through the /voice/turn webhook.
 */
export async function callOwner(opening: string) {
  const url = `${PUBLIC_URL}/voice/outbound?opening=${encodeURIComponent(opening.slice(0, 1500))}`
  await need().calls.create({ from: FROM, to: OWNER_PHONE, url })
}

/** Checks that a webhook really came from Twilio. */
export function isFromTwilio(signature: string | undefined, path: string, params: Record<string, string>) {
  if (!token) return false
  return twilio.validateRequest(token, signature ?? '', `${PUBLIC_URL}${path}`, params)
}

export const VoiceResponse = twilio.twiml.VoiceResponse
export const MessagingResponse = twilio.twiml.MessagingResponse
