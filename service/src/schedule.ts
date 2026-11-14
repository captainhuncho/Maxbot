// Default cron times (in TIMEZONE). Deployed MORNING_BRIEF_CRON / EVENING_WRAP_CRON override them.
export const MORNING_BRIEF_CRON = process.env.MORNING_BRIEF_CRON ?? '42 6 * * *'
export const EVENING_WRAP_CRON = process.env.EVENING_WRAP_CRON ?? '43 17 * * 1-5'
