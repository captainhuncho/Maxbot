# Chief of staff (phone)

An always-on AI chief of staff that you can text or call, and that texts or calls you.

- **Text it** at its Twilio number: it answers, updates the task board, follows up.
- **Call it**: a two-way spoken conversation.
- **It reaches you**: 06:42 brief and 17:43 wrap by text, hourly nudges when something is overdue, and a phone call when something is urgent (never 21:00 to 07:00 unless you say it's an emergency).
- **Safe by default**: it only answers your phone number, checks every webhook is really from Twilio, and never sends email, accepts meetings or spends money without your yes.

## Setup

1. Twilio: create an account, buy a phone number with Voice and SMS.
2. Deploy to Render with `render.yaml` (Blueprint). Fill in the secret env vars in the Render dashboard: `ANTHROPIC_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `OWNER_PHONE` (yours, in +1... form) and `PUBLIC_URL` (the Render URL).
3. In Twilio, on the number: set "A message comes in" to `POST {PUBLIC_URL}/sms` and "A call comes in" to `POST {PUBLIC_URL}/voice`.
4. Text it "hi".

## Local development

```
cp .env.example .env   # fill it in
npm install
npm run dev
```

Schedules are set by `MORNING_BRIEF_CRON` and `EVENING_WRAP_CRON` in `TIMEZONE`.

## Next

- Gmail and Calendar access (Google OAuth) so briefs include your inbox and schedule.
- Specialist agents (researcher, writer) the chief of staff can hand work to.
