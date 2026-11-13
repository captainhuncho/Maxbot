import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'

export type TaskStatus = 'todo' | 'doing' | 'waiting' | 'done'
export type Task = {
  id: string
  title: string
  owner: string
  status: TaskStatus
  priority: 'high' | 'normal' | 'low'
  due?: string
  note?: string
  updatedAt: string
}

export type LogEntry = { at: string; who: 'owner' | 'cos'; channel: 'sms' | 'call' | 'schedule'; text: string }

type Data = {
  tasks: Task[]
  // A plain-text log of recent exchanges, shared by texts, calls and scheduled check-ins.
  log: LogEntry[]
}

const dir = process.env.DATA_DIR ?? './data'
const file = join(dir, 'cos.json')
mkdirSync(dir, { recursive: true })

function load(): Data {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Data
  } catch {
    return { tasks: [], log: [] }
  }
}

const data = load()

function save() {
  const tmp = `${file}.tmp`
  writeFileSync(tmp, JSON.stringify(data, null, 2))
  renameSync(tmp, file)
}

export const store = {
  tasks: () => data.tasks,
  setTasks(tasks: Task[]) {
    data.tasks = tasks
    save()
  },
  log: () => data.log,
  addLog(entry: Omit<LogEntry, 'at'>) {
    data.log = [...data.log, { ...entry, at: new Date().toISOString() }].slice(-200)
    save()
  },
}
