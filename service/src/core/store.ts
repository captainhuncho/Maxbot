import { learningRepository } from '../learning/store.js'
import { identityRepository } from '../identity/store.js'
import { continuityRepository } from '../identity/continuity.js'
import { coordinatorRepository } from '../coordinator/store.js'
import { codingRepository } from '../coding/store.js'
import { workflowRepository } from './workflows.js'
import { chmodSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export type TaskStatus = 'todo' | 'doing' | 'waiting' | 'done'
export type Task = {
  id: string; title: string; owner: string; status: TaskStatus; workflowId?: string
  priority: 'high' | 'normal' | 'low'; due?: string; note?: string; updatedAt: string
}
export type LogEntry = { at: string; who: 'owner' | 'cos'; channel: 'sms' | 'call' | 'schedule' | 'cli'; text: string }
export type RunStatus = 'running' | 'completed' | 'refused' | 'incomplete' | 'step_limit' | 'failed' | 'interrupted'
export type Run = {
  id: string; taskId?: string; workflowId?: string; role?: string; channel: string; provider: string; model: string
  status: RunStatus; steps: number; startedAt: string; updatedAt: string; leaseUntil: string; output?: string
}

/** Transactional state shared by service and CLI, independent of any model SDK. */
export function createStore(dir: string, clock: () => number = Date.now) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(join(dir, 'maxbot.sqlite'))
  chmodSync(join(dir, 'maxbot.sqlite'), 0o600)
  db.exec(`PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, body TEXT NOT NULL);`)
  const now = () => new Date(clock()).toISOString()
  const lease = () => new Date(clock() + 120_000).toISOString()
  function transaction<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE')
    try { const result = fn(); db.exec('COMMIT'); return result } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  const taskRows = () => db.prepare('SELECT body FROM tasks ORDER BY rowid').all().map(row => JSON.parse(String(row.body)) as Task)
  const runRows = () => db.prepare('SELECT body FROM runs ORDER BY rowid DESC').all().map(row => JSON.parse(String(row.body)) as Run)
  const saveTask = (task: Task) => db.prepare('INSERT INTO tasks VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(task.id, JSON.stringify(task))
  const saveRun = (run: Run) => db.prepare('INSERT INTO runs VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(run.id, JSON.stringify(run))
  function recoverExpired() {
    for (const run of runRows()) {
      if (run.status === 'running' && run.leaseUntil <= now()) {
        saveRun({ ...run, status: 'interrupted', updatedAt: now() })
        const task = taskRows().find(t => t.id === run.taskId)
        if (task?.status === 'doing') saveTask({ ...task, status: 'waiting', updatedAt: now() })
      }
    }
  }
  try {
    transaction(() => {
      if (db.prepare("SELECT value FROM meta WHERE key='legacy-import'").get()) return
      let legacy: { tasks: Task[]; log: LogEntry[] } | undefined
      try { legacy = JSON.parse(readFileSync(join(dir, 'cos.json'), 'utf8')) } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Cannot import cos.json; repair or restore it before starting Maxbot.', { cause: error })
      }
      if (legacy !== undefined) {
        if (!legacy || !Array.isArray(legacy.tasks) || !Array.isArray(legacy.log)) throw new Error('Invalid legacy store.')
        for (const task of legacy.tasks) {
          if (!task || typeof task.id !== 'string' || !task.id || typeof task.title !== 'string'
            || typeof task.owner !== 'string' || typeof task.updatedAt !== 'string'
            || !['high', 'normal', 'low'].includes(task.priority)
            || !['todo', 'doing', 'waiting', 'done'].includes(task.status)) throw new Error('Invalid legacy task.')
          saveTask(task)
        }
        for (const entry of legacy.log.slice(-200)) {
          if (!entry || typeof entry.text !== 'string' || typeof entry.at !== 'string'
            || !['owner', 'cos'].includes(entry.who) || !['sms', 'call', 'schedule', 'cli'].includes(entry.channel)) throw new Error('Invalid legacy conversation entry.')
          db.prepare('INSERT INTO log(body) VALUES (?)').run(JSON.stringify(entry))
        }
      }
      db.prepare('INSERT INTO meta VALUES (?, ?)').run('legacy-import', now())
    })
  } catch (error) { db.close(); throw error }

  return {
    ...identityRepository(db, clock),
    ...continuityRepository(db, clock),
    ...learningRepository(db, clock),
    ...workflowRepository(db, clock),
    ...codingRepository(db, clock),
    ...coordinatorRepository(db, clock),
    close: () => db.close(),
    tasks: taskRows,
    addTask(input: Omit<Task, 'id' | 'updatedAt'>): Task {
      return transaction(() => {
        const id = String(taskRows().reduce((max, task) => Math.max(max, Number(task.id) || 0), 0) + 1)
        const task = { ...input, id, updatedAt: now() }
        saveTask(task)
        return task
      })
    },
    updateTask(id: string, patch: Partial<Omit<Task, 'id' | 'updatedAt'>>): Task | undefined {
      return transaction(() => {
        const old = taskRows().find(task => task.id === id)
        if (!old) return undefined
        if (old.workflowId) throw new Error('Workflow tasks are managed by the handoff and owner acceptance operations.')
        const task = { ...old, ...patch, id, updatedAt: now() }
        saveTask(task)
        return task
      })
    },
    log: () => db.prepare('SELECT body FROM log ORDER BY id').all().map(row => JSON.parse(String(row.body)) as LogEntry),
    addLog(entry: Omit<LogEntry, 'at'>) {
      transaction(() => {
        db.prepare('INSERT INTO log(body) VALUES (?)').run(JSON.stringify({ ...entry, at: now() }))
        db.exec('DELETE FROM log WHERE id NOT IN (SELECT id FROM log ORDER BY id DESC LIMIT 200)')
      })
    },
    startRun(input: Pick<Run, 'taskId' | 'channel' | 'provider' | 'model'>): Run {
      return transaction(() => {
        recoverExpired()
        if (input.taskId) {
          const task = taskRows().find(t => t.id === input.taskId)
          if (!task) throw new Error('Task does not exist.')
          if (task.workflowId) throw new Error('Use the specialist workflow runner for this task.')
          if (task.status === 'done') throw new Error('Task is already done.')
          if (runRows().some(r => r.taskId === input.taskId && r.status === 'running')) throw new Error('Task already has an active run.')
          saveTask({ ...task, status: 'doing', updatedAt: now() })
        }
        const run: Run = { ...input, id: randomUUID(), status: 'running', steps: 0, startedAt: now(), updatedAt: now(), leaseUntil: lease() }
        saveRun(run)
        return run
      })
    },
    checkpoint(id: string, steps: number) {
      transaction(() => {
        const run = runRows().find(r => r.id === id)
        if (!run || run.status !== 'running' || run.leaseUntil <= now()) throw new Error('Run is no longer active.')
        saveRun({ ...run, steps, updatedAt: now(), leaseUntil: lease() })
      })
    },
    finishRun(id: string, status: Exclude<RunStatus, 'running' | 'interrupted'>, output?: string) {
      transaction(() => {
        const run = runRows().find(r => r.id === id)
        if (!run || run.status !== 'running' || run.workflowId) throw new Error('Run is no longer active or is managed by a workflow.')
        saveRun({ ...run, status, output, updatedAt: now() })
        const task = taskRows().find(t => t.id === run.taskId)
        // Finishing a model run is not owner acceptance of its deliverable.
        if (task) saveTask({ ...task, status: 'waiting', updatedAt: now() })
      })
    },
    runs: () => transaction(() => { recoverExpired(); return runRows() }),
  }
}
