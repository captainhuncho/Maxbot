import { startTeamWorker } from './coordinator/worker.js'
import express, { type Request, type Response, type NextFunction } from 'express'
import cron from 'node-cron'

import { think } from './agent.js'
import { isFromTwilio, MessagingResponse, OWNER_PHONE, VoiceResponse } from './phone.js'
import { EVENING_WRAP_CRON, MORNING_BRIEF_CRON } from './schedule.js'
import { store } from './store.js'

const app = express()
app.use(express.urlencoded({ extended: false }))

const TZ = process.env.TIMEZONE ?? 'Africa/Accra'
const VOICE = { voice: 'Polly.Matthew-Neural' } as const

// Only Twilio may call the webhooks, and only for the owner's number.
function guard(req: Request, res: Response, next: NextFunction) {
  if (!isFromTwilio(req.header('X-Twilio-Signature'), req.originalUrl, req.body)) return res.status(403).send('Forbidden')
  const party = req.body.Direction?.startsWith('outbound') ? req.body.To : req.body.From
  if (party !== OWNER_PHONE) return res.status(403).send('Not the owner')
  next()
}

app.get('/health', (_req, res) => res.send('ok'))

// Inbound text from the owner.
app.post('/sms', guard, async (req, res) => {
  const text = String(req.body.Body ?? '').trim()
  store.addLog({ who: 'owner', channel: 'sms', text })
  const twiml = new MessagingResponse()
  try {
    const reply = await think(text, 'sms')
    if (reply) {
      store.addLog({ who: 'cos', channel: 'sms', text: reply })
      twiml.message(reply)
    }
  } catch (err) {
    console.error(err)
    twiml.message('Something went wrong on my side. Try again in a minute.')
  }
  res.type('text/xml').send(twiml.toString())
})

function listen(twiml: InstanceType<typeof VoiceResponse>) {
  twiml.gather({ input: ['speech'], action: '/voice/turn', speechTimeout: 'auto', speechModel: 'phone_call' })
  twiml.say(VOICE, "I'll let you go. Text me if you need anything.")
}

// The owner calls the chief of staff.
app.post('/voice', guard, (_req, res) => {
  const twiml = new VoiceResponse()
  twiml.say(VOICE, "Hey, it's Ted. What's up?")
  listen(twiml)
  res.type('text/xml').send(twiml.toString())
})

// The chief of staff called the owner and they picked up.
app.post('/voice/outbound', guard, (req, res) => {
  const opening = String(req.query.opening ?? "Hi, it's Ted.")
  const twiml = new VoiceResponse()
  twiml.say(VOICE, opening)
  listen(twiml)
  res.type('text/xml').send(twiml.toString())
})

// One spoken exchange on a call.
app.post('/voice/turn', guard, async (req, res) => {
  const heard = String(req.body.SpeechResult ?? '').trim()
  const twiml = new VoiceResponse()
  if (!heard) {
    twiml.say(VOICE, "Sorry, I didn't catch that.")
    listen(twiml)
    return res.type('text/xml').send(twiml.toString())
  }
  store.addLog({ who: 'owner', channel: 'call', text: heard })
  try {
    const reply = await think(heard, 'call')
    store.addLog({ who: 'cos', channel: 'call', text: reply })
    twiml.say(VOICE, reply || 'Got it.')
    if (/\b(bye|goodbye|that's all|thats all|hang up)\b/i.test(heard)) {
      twiml.hangup()
    } else {
      listen(twiml)
    }
  } catch (err) {
    console.error(err)
    twiml.say(VOICE, "I hit a problem on my side. I'll text you instead.")
  }
  res.type('text/xml').send(twiml.toString())
})

// Scheduled check-ins: the agent decides whether to text or call.
async function checkIn(kind: string, prompt: string) {
  try {
    console.log(`check-in: ${kind}`)
    await think(prompt, 'schedule')
  } catch (err) {
    console.error(`check-in ${kind} failed`, err)
  }
}

cron.schedule(
  MORNING_BRIEF_CRON,
  () =>
    checkIn(
      'morning',
      'Morning brief. Review the board, recent conversation and github_overview (last 1 day), then send one text with: decisions needed today, what the team is working on, what changed in git across projects, whether the live sites are up, and anything waiting, blocked or overdue. Under 600 characters. Call instead only if something urgent needs a decision this morning.',
    ),
  { timezone: TZ },
)

cron.schedule(
  EVENING_WRAP_CRON,
  () =>
    checkIn(
      'evening',
      'End-of-day wrap. Send one text: what got done, what is still open and who owns it, anything waiting on them, and the top three for tomorrow. Under 600 characters.',
    ),
  { timezone: TZ },
)

// Every hour in the daytime: nudge only when something is overdue or urgent.
cron.schedule(
  '0 9-20 * * *',
  () =>
    checkIn(
      'watch',
      'Hourly check. Check site_status, the board and github_overview (last 1 day). If a live site is down or CI is red on a main branch, alert. If a high-priority task is overdue or something waiting on the owner has been open over a day, text a short nudge (or call if truly urgent). Otherwise do nothing and reply "nothing to do".',
    ),
  { timezone: TZ },
)

// Explicit host opt-in; authenticated requests may queue work without blocking webhook replies.
if (process.env.COS_TEAM_WORKER === '1') startTeamWorker(store, Number(process.env.COS_TEAM_WORKER_MAX_JOBS ?? 5))

const port = Number(process.env.PORT ?? 3000)
app.listen(port, () => console.log(`chief of staff listening on ${port}`))
