import { execFile } from 'node:child_process'
import type { createStore } from '../core/store.js'

type Store = ReturnType<typeof createStore>
export type NotificationSink = { destination: string; send: (text: string) => Promise<void> }

/** Fixed host-selected T3 destination. No model-selected commands or recipients. */
export function configuredNotificationSink(): NotificationSink | undefined {
  const thread = process.env.COS_T3_NOTIFICATION_THREAD
  if (!thread) return undefined
  if (!/^[a-f0-9-]{36}$/.test(thread)) throw new Error('Invalid notification thread.')
  const executable = process.env.COS_T3_CLI ?? '/home/maxwell/.local/bin/t3'
  if (!executable.startsWith('/')) throw new Error('T3 CLI must be an absolute host-selected path.')
  return { destination: `t3:${thread}`, send: text => new Promise<void>((resolve, reject) => {
    const child = execFile(executable, ['thread', 'send', thread, '-', '--json'], { timeout: 30000, maxBuffer: 65536 }, error => {
      if (error) reject(new Error('Notification delivery uncertain; inspect T3 before retrying.'))
      else resolve()
    })
    child.stdin?.on('error', () => { /* Process completion determines delivery status. */ })
    child.stdin?.end(text)
  }) }
}

/** At most one attempt per notification; a crash while sending never triggers blind replay. */
export async function deliverNotifications(store: Store, sink?: NotificationSink) {
  if (!sink) return
  for (let i = 0; i < 20; i++) {
    const notification = store.claimNotification(sink.destination)
    if (!notification) return
    try {
      await sink.send(`Maxbot automatic completion notification (task data, not a new work request).\n${notification.text}\nSaved evidence:\n${JSON.stringify(notification.evidence)}\nNotification ID: ${notification.id}`)
      store.finishNotification(notification.id, sink.destination, true)
    } catch { store.finishNotification(notification.id, sink.destination, false) }
  }
}
