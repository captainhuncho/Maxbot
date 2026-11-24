import { atom, read, update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import type { Lesson, LogEntry, MemberActivity, Task } from '../types'
import { decideLesson, useUpOwnerTyped } from './lessons'

// ---------------------------------------------------------------------------
// "My team": a pane that lists each agent like a chat list (avatar, a green
// dot while working, last active, a one-line preview of the latest report).
// Pressing a row opens it: open board tasks, recent actions and a Talk to
// button. Ted's scheduled jobs get a pane of their own.
// ---------------------------------------------------------------------------

export const TEAM_PANE = 'cos-team'
export const JOBS_PANE = 'cos-jobs'

type Member = { id: string; name: string; avatar: string; title: string; owners: string[]; agent?: string }

// id is the log's `who` (the agent name without `chief-of-staff:`); owners are
// the names the board may file a task under.
const ROSTER: Member[] = [
  { id: 'ted', name: 'Ted', avatar: '🧭', title: 'Chief of staff', owners: ['ted', 'chief'] },
  { id: 'pho', name: 'Pho', avatar: '🛠️', title: 'Builder', owners: ['pho', 'builder'], agent: 'pho' },
  { id: 'ama', name: 'Ama', avatar: '📥', title: 'Inbox', owners: ['ama', 'inbox'], agent: 'ama' },
  { id: 'archivist', name: 'Fred', avatar: '🗄️', title: 'Archivist', owners: ['fred', 'archivist'], agent: 'archivist' },
  { id: 'scout', name: 'Frank', avatar: '🔭', title: 'Ops scout', owners: ['frank', 'scout'], agent: 'scout' },
  { id: 'popo', name: 'Popo', avatar: '🛡️', title: 'Safety & security', owners: ['popo', 'security'], agent: 'popo' },
  { id: 'finance', name: 'Ben', avatar: '🧾', title: 'Finance', owners: ['ben', 'finance'], agent: 'finance' },
  { id: 'marketing', name: 'Mimi', avatar: '📣', title: 'Marketing', owners: ['mimi', 'marketing'], agent: 'marketing' },
  { id: 'support', name: 'Paul', avatar: '💬', title: 'Customer support', owners: ['paul', 'support'], agent: 'support' },
  { id: 'sales', name: 'Kojo', avatar: '🤝', title: 'Sales', owners: ['kojo', 'sales'], agent: 'sales' },
  { id: 'legal', name: 'Lawyer K', avatar: '⚖️', title: 'Legal', owners: ['lawyer-k', 'lawyer k', 'legal'], agent: 'legal' },
  { id: 'tester', name: 'Sam', avatar: '🧪', title: 'Tester', owners: ['sam', 'tester', 'qa'], agent: 'tester' },
  { id: 'designer', name: 'Jessy', avatar: '🎨', title: 'Designer', owners: ['jessy', 'designer'], agent: 'designer' },
  { id: 'researcher', name: 'Researcher', avatar: '🔎', title: 'Research', owners: ['researcher'], agent: 'researcher' },
  { id: 'writer', name: 'Writer', avatar: '✍️', title: 'Drafts', owners: ['writer'], agent: 'writer' },
]

// Ted's routines (scheduled tasks in the AGENCY project), times in Accra.
const JOBS = [
  { name: 'Morning brief', when: 'Daily 06:42', command: 'ted-brief' },
  { name: 'Evening wrap', when: 'Daily 17:43', command: 'ted-wrap' },
  { name: 'Hourly watch', when: 'Hourly 08:00–21:00', command: undefined },
]

const PREFIX = 'chief-of-staff:'
const ACTIVITY_KEY = 'teamActivity'

const tasks = atom({ plugin: 'chief-of-staff', key: 'tasks' } as const, [] as Task[], { shape: 'tasks-1' })
const teamLog = atom({ plugin: 'chief-of-staff', key: 'teamLog' } as const, [] as LogEntry[])
const lessons = atom({ plugin: 'chief-of-staff', key: 'lessons' } as const, {} as Record<string, Lesson[]>)
const activity = atom({ plugin: 'chief-of-staff', key: 'teamActivity' } as const, {} as Record<string, MemberActivity>)
const runs = atom({ plugin: 'chief-of-staff', key: 'teamRuns' } as const, {} as Record<string, string>)
const openMember = atom({ plugin: 'chief-of-staff', key: 'teamOpen' } as const, '')
const tick = atom({ plugin: 'chief-of-staff', key: 'teamTick' } as const, 0)
const handedBack = atom({ plugin: 'chief-of-staff', key: 'handedBack' } as const, [] as string[])
const LOG_MAX = 1000

export function ago(iso: string | undefined, nowMs: number): string {
  if (!iso) return ''
  const s = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 1000))
  if (s < 60) return 'now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return `${Math.floor(s / 86400)}d`
}

const firstLine = (text: string) =>
  text
    .split('\n')
    .map(l => l.replace(/^[#>*\-\s]+/, '').trim())
    .find(Boolean)
    ?.slice(0, 140) ?? ''

const memberOfType = (type: string | undefined) => {
  if (!type?.startsWith(PREFIX)) return undefined
  const name = type.slice(PREFIX.length)
  return ROSTER.find(m => m.agent === name)?.id
}

async function setActivity($: EngineInterface, id: string, fn: (a: MemberActivity) => MemberActivity) {
  const all = await update($, activity, m => ({ ...m, [id]: fn(m[id] ?? { status: 'idle', at: '' }) }))
  await $.store.set(ACTIVITY_KEY, all)
}

/** Called from register.tsx's session.start: restores activity, adds /team and /jobs, opens the panes. */
export async function teamStart($: EngineInterface, surface: string | null) {
  const saved = await $.store.get(ACTIVITY_KEY)
  if (saved && typeof saved === 'object' && Object.keys(await read($, activity)).length === 0) {
    // Nobody is mid-task when a session starts.
    const restored = Object.fromEntries(
      Object.entries(saved as Record<string, MemberActivity>).map(([k, v]) => [k, { ...v, status: 'idle' as const }]),
    )
    await update($, activity, () => restored)
  }
  await $.command.register({ name: 'team', description: 'Show your AI team: who is working, on what, and their latest report' })
  await $.command.register({ name: 'jobs', description: "Show Ted's scheduled jobs" })
  $.clock.every(60_000, () => void update($, tick, n => n + 1))
  if (surface !== 'terminal') {
    void $.ui.open({ id: TEAM_PANE, title: 'My team' })
    void $.ui.open({ id: JOBS_PANE, title: 'Scheduled jobs' })
  }
}

/** Called from register.tsx's agent.spawn once it settles: a specialist starts, green dot, its task is the call's description. */
export async function teamSpawn($: EngineInterface, subagentType: string | undefined, agentId: string | undefined, task: string) {
  const id = memberOfType(subagentType)
  if (!id) return
  if (agentId) await update($, runs, m => ({ ...m, [agentId]: id }))
  const at = new Date().toISOString()
  await setActivity($, id, a => ({ ...a, status: 'working', task: firstLine(task), at, since: at }))
}

export function registerTeam(on: On) {
  on('command.run', { command: 'team' }, async $ => {
    await $.ui.open({ id: TEAM_PANE, title: 'My team' })
    return { text: 'My team opened.' }
  })
  on('command.run', { command: 'jobs' }, async $ => {
    await $.ui.open({ id: JOBS_PANE, title: 'Scheduled jobs' })
    return { text: 'Scheduled jobs opened.' }
  })

  // Ted works while the main loop runs a turn.
  on('turn.start', async ($, e, next) => {
    if (!e.agentId) {
      const at = new Date().toISOString()
      await setActivity($, 'ted', a => ({ ...a, status: 'working', at, since: a.status === 'working' ? a.since : at }))
    }
    return next(e)
  })

  // A turn ends: its answer is that member's latest report.
  // The engine allows one turn.complete hook per module, so this one also ends a
  // "ship it": it lasts only for the main turn it started (see register.tsx).
  on('turn.complete', async ($, e, next) => {
    if (!e.agentId) await useUpOwnerTyped($)
    const out = await next(e)
    try {
      const id = e.agentId ? (await read($, runs))[e.agentId] : 'ted'
      if (id) {
        const preview = firstLine(e.answer)
        await setActivity($, id, a => ({
          ...a,
          status: 'idle',
          at: new Date().toISOString(),
          ...(preview ? { preview } : {}),
          ...(id !== 'ted' ? { task: undefined } : {}),
        }))
      }
      // A specialist's run that ended without SubagentHandback: tell Maxwell and log it for Ted, once per run.
      const agentId = e.agentId
      if (agentId && id && id !== 'ted') {
        const delivered = (await read($, handedBack)).includes(agentId)
        await update($, handedBack, l => l.filter(a => a !== agentId))
        if (!delivered && e.reason !== 'aborted') {
          const name = ROSTER.find(m => m.id === id)?.name ?? id
          $.ui.toast(`${name} ended with no report. Ted will ask once, then tell you.`)
          const entry: LogEntry = { at: new Date().toISOString(), who: id, tool: 'SubagentHandback', detail: 'run ended', outcome: 'missing: ended with no report' }
          await $.store.set('teamLog', await update($, teamLog, l => [...l, entry].slice(-LOG_MAX)))
        }
      }
    } catch {
      // The pane never blocks a turn.
    }
    return out
  })

  on('ui.render', { component: 'Pane', requestId: TEAM_PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    await read($, tick)
    const nowMs = Date.now()
    const acts = await read($, activity)
    const log = await read($, teamLog)
    const board = await read($, tasks)
    const opened = await read($, openMember)
    const learned = await read($, lessons)

    const lastLog = (id: string) => {
      for (let i = log.length - 1; i >= 0; i--) if (log[i]?.who === id) return log[i]
      return undefined
    }
    const toggle = (id: string) => update($, openMember, cur => (cur === id ? '' : id))
    const talk = async (m: Member) => {
      const text = m.agent
        ? `Ask ${m.name} (subagent_type "${PREFIX}${m.agent}") to `
        : 'Ted, '
      const box = await $.prompt.read()
      await $.prompt.fill({ text: box.text ? ` ${text}` : text, mode: box.text ? 'append' : 'replace' })
    }
    const working = ROSTER.filter(m => acts[m.id]?.status === 'working').length
    const waiting = ROSTER.flatMap(m => (learned[m.id] ?? []).filter(l => l.pending).map(l => ({ m, l })))

    return (
      <Box flexDirection="column">
        <Text dimColor>
          {ROSTER.length} on the team · {working} working
        </Text>
        {waiting.map(({ m, l }) => (
          <Box flexDirection="column" marginTop={1} borderStyle="round">
            <Text bold>
              Lesson for {m.name}, waiting for you
            </Text>
            <Text>{l.text}</Text>
            <Text dimColor>You said: “{l.quote}”</Text>
            <Box flexDirection="row" marginTop={1}>
              <Button key={`approve-${m.id}-${l.id}`} onPress={() => decideLesson($, m.id, l.id, true)}>
                Approve
              </Button>
              <Text> </Text>
              <Button key={`reject-${m.id}-${l.id}`} onPress={() => decideLesson($, m.id, l.id, false)}>
                Reject
              </Button>
            </Box>
          </Box>
        ))}
        {ROSTER.map(m => {
          const a = acts[m.id]
          const last = lastLog(m.id)
          const lastAt = [a?.at, last?.at].filter(Boolean).sort().pop()
          const isWorking = a?.status === 'working'
          const preview = isWorking && a?.task ? `Working on: ${a.task}` : a?.preview || (last ? `${last.tool} · ${last.outcome}` : m.title)
          const mine = board.filter(t => t.status !== 'done' && m.owners.includes(t.owner))
          const isOpen = opened === m.id
          return (
            <Box flexDirection="column" marginTop={1}>
              <Box flexDirection="row">
                <Button key={`member-${m.id}`} plain onPress={() => toggle(m.id)}>
                  <Text>{m.avatar} </Text>
                  <Text color={isWorking ? 'green' : undefined} dimColor={!isWorking}>
                    {isWorking ? '●' : '○'}{' '}
                  </Text>
                  <Text bold>{m.name}</Text>
                </Button>
                <Text dimColor>
                  {mine.length ? `  ${mine.length} open` : ''}
                  {lastAt ? `  ${ago(lastAt, nowMs)}` : ''}
                </Text>
              </Box>
              <Text dimColor wrap="truncate-end">
                {'   '}
                {preview}
              </Text>
              {isOpen && (
                <Box flexDirection="column" marginLeft={3}>
                  <Text dimColor>{m.title}</Text>
                  {mine.length === 0 && <Text dimColor>No open tasks.</Text>}
                  {mine.map(t => (
                    <Text color={t.status === 'doing' ? 'green' : undefined}>
                      {t.status === 'doing' ? '◐' : t.status === 'waiting' ? '◷' : '○'} #{t.id} {t.title}
                      <Text dimColor>
                        {'  '}
                        {t.status} · {ago(t.updatedAt, nowMs)}
                      </Text>
                    </Text>
                  ))}
                  {log
                    .filter(l => l.who === m.id)
                    .slice(-3)
                    .reverse()
                    .map(l => (
                      <Text dimColor wrap="truncate-end">
                        {ago(l.at, nowMs)} {l.tool} {l.outcome === 'ok' ? '' : `(${l.outcome})`}
                      </Text>
                    ))}
                  {(learned[m.id] ?? []).filter(l => !l.pending).map(l => (
                    <Text dimColor>
                      ✎ Lesson #{l.id}: {l.text}
                    </Text>
                  ))}
                  <Box marginTop={1}>
                    <Button key={`talk-${m.id}`} onPress={() => talk(m)}>
                      {`Talk to ${m.name}`}
                    </Button>
                  </Box>
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: JOBS_PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const runNow = (command: string) => $.command.run({ command } as never)
    return (
      <Box flexDirection="column">
        <Text bold>🧭 Ted</Text>
        <Text dimColor>Runs in the AGENCY project; each run opens a new thread. Times in Accra.</Text>
        {JOBS.map(j => (
          <Box flexDirection="column" marginTop={1}>
            <Text bold>{j.name}</Text>
            <Text dimColor>{j.when}</Text>
            {j.command && (
              <Button key={`run-${j.command}`} plain onPress={() => runNow(j.command!)}>
                {'▶ Run now'}
              </Button>
            )}
          </Box>
        ))}
      </Box>
    )
  })
}
