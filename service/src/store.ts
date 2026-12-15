import { createStore } from './core/store.js'
export type { Task, TaskStatus, LogEntry } from './core/store.js'

export const store = createStore(process.env.DATA_DIR ?? './data')
