import { store } from './store.js'

// Local owner interface. Never binds a network port or starts scheduled jobs.
async function main(args: string[]) {
  const [command, ...rest] = args
  const print = (value: unknown) => console.log(JSON.stringify(value, null, 2))
  switch (command) {
    case 'tasks': return print(store.tasks())
    case 'runs': return print(store.runs())
    case 'task-add': {
      const title = rest.join(' ').trim()
      if (!title) throw new Error('Usage: ted task-add <title>')
      return print(store.addTask({ title, owner: 'chief', status: 'todo', priority: 'normal' }))
    }
    case 'ask': {
      const input = rest.join(' ').trim()
      if (!input) throw new Error('Usage: ted ask <request>')
      const { think } = await import('./agent.js')
      store.addLog({ who: 'owner', channel: 'cli', text: input })
      const reply = await think(input, 'cli')
      store.addLog({ who: 'cos', channel: 'cli', text: reply })
      console.log(reply)
      return
    }
    case 'task-run': {
      if (rest.length !== 1) throw new Error('Usage: ted task-run <id>')
      const task = store.tasks().find(t => t.id === rest[0])
      if (!task) throw new Error('Task not found.')
      if (!['chief', 'ted'].includes(task.owner)) throw new Error('This interface currently executes Ted tasks only. Specialist runners are not migrated yet.')
      const { think } = await import('./agent.js')
      console.log(await think(`Work on task #${task.id}: ${task.title}\n${task.note ?? ''}\nReturn the result and evidence. Do not claim owner acceptance.`, 'cli', undefined, task.id))
      return
    }
    default: console.log('Maxbot: tasks | runs | task-add <title> | task-run <id> | ask <request>')
  }
}

try { await main(process.argv.slice(2)) } catch (error) {
  // SDK errors can contain request details; do not dump them into the terminal.
  console.error(error instanceof Error && !('status' in error) ? error.message : 'Request failed; check provider configuration and run status.')
  process.exitCode = 1
} finally { store.close() }
