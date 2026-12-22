import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createStore } from '../core/store.js'
import { createDashboard, type Archive } from './server.js'

const service = fileURLToPath(new URL('../../', import.meta.url))
const store = createStore(resolve(process.env.DATA_DIR ?? resolve(service, 'data/dashboard')))
let archive: Archive | undefined
const trial = resolve(service, 'data/learning-trial-01')
try {
  if (['job.json', 'brief.json', 'result.json'].every(name => existsSync(resolve(trial, name)))) {
    const job = JSON.parse(readFileSync(resolve(trial, 'job.json'), 'utf8'))
    const brief = JSON.parse(readFileSync(resolve(trial, 'brief.json'), 'utf8'))
    const result = JSON.parse(readFileSync(resolve(trial, 'result.json'), 'utf8'))
    if (typeof job.taskId !== 'string' || brief.tasks?.[0]?.id !== job.taskId) throw new Error('Invalid trial archive')
    archive = { tasks: [{ ...brief.tasks[0], source: 'trial' }], details: { [job.taskId]: { ...job, discussion: result.discussion } } }
  }
} catch { console.warn('Prior trial archive unavailable; dashboard workspace remains available.') }
const dashboard = createDashboard(store, { assets: resolve(service, 'dashboard'), archive })
const port = Number(process.env.MAXBOT_DASHBOARD_PORT ?? 4317)
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid dashboard port.')
const server = dashboard.app.listen(port, '127.0.0.1', () => console.log(`Maxbot dashboard: http://127.0.0.1:${port}`))
let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  await Promise.all([new Promise<void>(resolve => server.close(() => resolve())), dashboard.close()])
  store.close()
}
process.on('SIGINT', () => { void stop() })
process.on('SIGTERM', () => { void stop() })
