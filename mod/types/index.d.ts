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

declare module 'claude-code' {
  interface PluginState {
    'chief-of-staff': { tasks: Shaped<Task[]>; amaLoops: string[] }
  }
}
