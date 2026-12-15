import type { createStore } from '../core/store.js'
import { workTeamOnce, type Executors } from './team.js'
import { configuredNotificationSink, deliverNotifications, type NotificationSink } from './notifications.js'

/** Opt-in worker with a finite job budget and graceful draining on shutdown. */
export function startTeamWorker(store: ReturnType<typeof createStore>, maxJobs = 5, options: { intervalMs?: number; executors?: Executors; sink?: NotificationSink } = {}) {
  if (!Number.isInteger(maxJobs) || maxJobs < 1 || maxJobs > 20) throw new Error('Team worker budget must be 1–20 jobs.')
  const intervalMs = options.intervalMs ?? 15000
  if (!Number.isInteger(intervalMs) || intervalMs < 1) throw new Error('Invalid worker interval.')
  const sink = options.sink ?? configuredNotificationSink()
  let busy = false; let completed = 0; let stopped = false
  let resolveDone!: () => void
  const done = new Promise<void>(resolve => { resolveDone = resolve })
  const stop = () => {
    stopped = true; clearInterval(timer)
    if (!busy) resolveDone()
    return done
  }
  const tick = async () => {
    if (stopped || busy || completed >= maxJobs) return
    busy = true
    try {
      store.dispatches() // Recover interrupted dispatches before delivering their notifications.
      await deliverNotifications(store, sink)
      if (!stopped && await workTeamOnce(store, options.executors)) completed++
      await deliverNotifications(store, sink)
    }
    catch { console.error('Team worker failed; inspect dispatch state.') }
    finally {
      busy = false
      if (stopped || completed >= maxJobs) void stop()
    }
  }
  const timer = setInterval(() => { void tick() }, intervalMs)
  void tick()
  return { stop, done }
}
