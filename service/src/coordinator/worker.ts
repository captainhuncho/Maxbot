import type { createStore } from '../core/store.js'
import { workTeamOnce } from './team.js'

/** Opt-in foreground service worker. Bounded jobs per service lifetime; no background model delegation. */
export function startTeamWorker(store: ReturnType<typeof createStore>, maxJobs = 5) {
  if (!Number.isInteger(maxJobs) || maxJobs < 1 || maxJobs > 20) throw new Error('Team worker budget must be 1–20 jobs.')
  let busy = false; let completed = 0
  const tick = async () => {
    if (busy || completed >= maxJobs) return
    busy = true
    try { if (await workTeamOnce(store)) completed++ }
    catch { console.error('Team worker failed; inspect dispatch state.') }
    finally { busy = false }
  }
  const timer = setInterval(() => { void tick() }, 15000)
  void tick()
  return () => clearInterval(timer)
}
