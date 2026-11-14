import { test } from 'node:test'
import assert from 'node:assert/strict'

delete process.env.MORNING_BRIEF_CRON
delete process.env.EVENING_WRAP_CRON
const { MORNING_BRIEF_CRON, EVENING_WRAP_CRON } = await import('../src/schedule.ts')

test('brief defaults to 06:42 daily and wrap to 17:43 on weekdays', () => {
  assert.equal(MORNING_BRIEF_CRON, '42 6 * * *')
  assert.equal(EVENING_WRAP_CRON, '43 17 * * 1-5')
})
