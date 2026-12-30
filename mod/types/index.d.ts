export type LogEntry = { at: string; who: string; tool: string; detail: string; outcome: string }
export type Lesson = { id: string; text: string; at: string; quote?: string; pending?: boolean }
export type MemberActivity = { status: 'working' | 'idle'; at: string; since?: string; task?: string; preview?: string }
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
    'chief-of-staff': {
      tasks: Shaped<Task[]>
      amaLoops: string[]
      draftLoops: string[]
      legalLoops: string[]
      popoLoops: string[]
      agentTypes: Record<string, string>
      readLoops: string[]
      lineage: Record<string, { root: string; bans: string[] }>
      helperCounts: Record<string, number>
      teamLog: LogEntry[]
      handedBack: string[]
      lessons: Record<string, Lesson[]>
      ownerSaid: string[]
      ownerTurn: boolean
      ownerTyped: string
      hostTyped: string
      hostSince: string
      hostSeeded: boolean
      hostRead: string[]
      hostInHand: string
      hostSpent: string[]
      hostTold: string[]
      teamActivity: Record<string, MemberActivity>
      teamRuns: Record<string, string>
      teamOpen: string
      teamTick: number
    }
  }
}
