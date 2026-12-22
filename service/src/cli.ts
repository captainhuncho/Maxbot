import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { store } from './store.js'

// Local owner interface. Never binds a network port or starts scheduled jobs.
async function main(args: string[]) {
  const [command, ...rest] = args
  const print = (value: unknown) => console.log(JSON.stringify(value, null, 2))
  switch (command) {
    case 'sync-read': {
      if (rest.length < 2 || rest.length > 3) throw new Error('Usage: sync-read <host-id> <agent> [known-revision] (private output)')
      return print(store.continuityRead(rest[0], rest[1], rest[2]))
    }
    case 'sync-ack': {
      if (rest.length !== 3) throw new Error('Usage: sync-ack <host-id> <agent> <received-revision>')
      return print(store.continuityAck(rest[0], rest[1], rest[2]))
    }
    case 'sync-status': return print(store.continuityStatus())
    case 'identity-context': {
      if (rest.length !== 2) throw new Error('Usage: identity-context <agent> <new-private-file.json>')
      const { identityHandoff } = await import('./identity/context.js')
      const handoff = identityHandoff(store, rest[0])
      writeFileSync(rest[1], JSON.stringify(handoff, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
      return print({ agent: handoff.context.agent, revision: handoff.revision, generatedAt: handoff.generatedAt, records: handoff.context.records.length, omittedRecords: handoff.context.omittedRecords, delivered: false })
    }
    case 'learning-import': {
      if (rest.length !== 1 || statSync(rest[0]).size > 64000) throw new Error('Usage: learning-import <finding.json>, maximum 64KB')
      return print(store.stageLearning(JSON.parse(readFileSync(rest[0], 'utf8'))))
    }
    case 'learning-list': return print(store.learningList())
    case 'learning-show': {
      if (rest.length !== 1) throw new Error('Usage: learning-show <hash>')
      return print(store.learningShow(rest[0]))
    }
    case 'learning-review': {
      if (rest.length !== 3) throw new Error('Usage: learning-review <hash> <approve|reject> <review-evidence> (local owner only)')
      return print(store.decideLearning(rest[0], rest[1], rest[2]))
    }
    case 'learning-export': {
      if (rest.length !== 2) throw new Error('Usage: learning-export <hash> <new-private-bundle.json>')
      writeFileSync(rest[1], JSON.stringify(store.learningBundle(rest[0]), null, 2) + '\n', { mode: 0o600, flag: 'wx' })
      return print({ exported: true, active: false })
    }
    case 'identity-seed': {
      if (rest.length !== 1) throw new Error('Usage: ted identity-seed <Maxbot-repository> (stages only)')
      const { repositoryIdentity } = await import('./identity/seed.js')
      return print(store.stageIdentity(repositoryIdentity(rest[0])))
    }
    case 'identity-import': {
      if (rest.length !== 1) throw new Error('Usage: ted identity-import <bundle.json> (stages only)')
      if (statSync(rest[0]).size > 1000000) throw new Error('Identity bundle exceeds size limit.')
      return print(store.stageIdentity(JSON.parse(readFileSync(rest[0], 'utf8'))))
    }
    case 'identity-preview': {
      if (rest.length !== 1) throw new Error('Usage: ted identity-preview <package-hash>')
      return print(store.identityPreview(rest[0]))
    }
    case 'identity-show': {
      if (rest.length !== 1) throw new Error('Usage: ted identity-show <package-hash> (private content)')
      return print(store.identityPackage(rest[0]))
    }
    case 'identity-activate': {
      if (rest.length !== 1) throw new Error('Usage: ted identity-activate <reviewed-package-hash> (local owner only)')
      return print(store.activateIdentity(rest[0]))
    }
    case 'identity-list': return print(store.identityInventory())
    case 'identity-export': {
      if (rest.length !== 1) throw new Error('Usage: ted identity-export <new-private-file.json>')
      writeFileSync(rest[0], JSON.stringify(store.exportIdentity(), null, 2) + '\n', { mode: 0o600, flag: 'wx' })
      return print({ exported: true, path: rest[0] })
    }
    case 'project-register': {
      if (rest.length !== 1) throw new Error('Usage: ted project-register <owner-project.json>')
      const raw = readFileSync(rest[0], 'utf8')
      if (raw.length > 32000) throw new Error('Project configuration too large.')
      const { id, ...scope } = JSON.parse(raw)
      const { registerProject } = await import('./coordinator/team.js')
      return print(registerProject(store, id, scope))
    }
    case 'team-brief': {
      const { teamBrief } = await import('./coordinator/team.js')
      return print(teamBrief(store))
    }
    case 'team-notifications': {
      if (rest.length) throw new Error('Usage: ted team-notifications')
      return print(store.notifications())
    }
    case 'team-worker': {
      if (rest.length > 1) throw new Error('Usage: ted team-worker [max-jobs]')
      const { startTeamWorker } = await import('./coordinator/worker.js')
      const worker = startTeamWorker(store, Number(rest[0] ?? 5))
      const stop = () => { void worker.stop() }
      process.once('SIGINT', stop); process.once('SIGTERM', stop)
      try { await worker.done } finally { process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop) }
      return
    }
    case 'team-work': {
      if (rest.length) throw new Error('Usage: ted team-work (processes one queued dispatch)')
      const { workTeamOnce } = await import('./coordinator/team.js')
      return print(await workTeamOnce(store) ?? { state: 'idle' })
    }
    case 'code-doctor': {
      if (rest.length) throw new Error('Usage: ted code-doctor')
      const { codingReadiness } = await import('./coding/readiness.js')
      const report = await codingReadiness()
      if (!report.ready) process.exitCode = 1
      return print(report)
    }
    case 'code-pilot-live': {
      if (rest.length !== 1) throw new Error('Usage: ted code-pilot-live <new-output-directory>')
      const { runSubscriptionPilot } = await import('./coding/pilot.js')
      return print(await runSubscriptionPilot(rest[0]))
    }
    case 'code-pilot': {
      if (rest.length !== 1) throw new Error('Usage: ted code-pilot <new-output-directory>')
      const { runOfflinePilot } = await import('./coding/pilot.js')
      return print(await runOfflinePilot(rest[0]))
    }
    case 'code-create': {
      if (rest.length !== 1) throw new Error('Usage: ted code-create <owner-brief.json>')
      const { snapshotBrief } = await import('./coding/artifact.js')
      const raw = readFileSync(rest[0], 'utf8')
      if (raw.length > 32000) throw new Error('Coding brief is too large.')
      return print(store.createCodingJob(snapshotBrief(JSON.parse(raw))))
    }
    case 'code-show': {
      if (rest.length !== 1) throw new Error('Usage: ted code-show <id>')
      return print(store.codingJob(rest[0]))
    }
    case 'code-run': {
      if (rest.length !== 1) throw new Error('Usage: ted code-run <id>')
      const { checkCodingSandbox } = await import('./coding/readiness.js')
      if (!(await checkCodingSandbox()).ready) throw new Error('Bubblewrap readiness failed; no model call was made. Run code-doctor.')
      const { runCodingJob } = await import('./coding/team.js')
      const { configuredWorker } = await import('./providers/index.js')
      return print(await runCodingJob(store, rest[0], role => configuredWorker(role)))
    }
    case 'code-accept': {
      if (rest.length !== 2) throw new Error('Usage: ted code-accept <id> <artifact-id>')
      return print(store.acceptCodingJob(rest[0], rest[1]))
    }
    case 'code-export': {
      if (rest.length !== 2) throw new Error('Usage: ted code-export <id> <new-patch-file>')
      const job = store.codingJob(rest[0])
      if (!['awaiting_owner', 'done'].includes(job.state) || !job.artifact) throw new Error('Only tested and reviewed code can be exported.')
      if (job.projectId && (job.teamGate?.state !== 'approved' || job.teamGate.artifactId !== job.artifact.id)) throw new Error('Team peer review must approve the exact artifact before export.')
      const { exportPatch } = await import('./coding/export.js')
      return print(exportPatch(job.artifact, rest[1]))
    }
    case 'team': {
      const { TEAM } = await import('./core/team.js')
      return print({ ...TEAM, pho: { name: 'Pho', job: 'Propose scoped code edits using code-run.' }, sam: { name: 'Sam', job: 'Run the owner-selected Node check in Bubblewrap; deterministic, no model.' }, popo: { name: 'Popo', job: 'Independently review the exact source changes and test evidence.' } })
    }
    case 'workflow-create': {
      const [title, context, ...criteria] = rest
      if (!title || context === undefined || !criteria.length) throw new Error('Usage: ted workflow-create <title> <context> <criterion> [criterion...]')
      return print(store.createWorkflow(title, context, criteria))
    }
    case 'workflow-show': {
      if (rest.length !== 1) throw new Error('Usage: ted workflow-show <id>')
      return print(store.workflow(rest[0]))
    }
    case 'workflow-run': {
      if (rest.length !== 1) throw new Error('Usage: ted workflow-run <id>')
      const { runWorkflow } = await import('./core/team.js')
      const { configuredWorker } = await import('./providers/index.js')
      return print(await runWorkflow(store, rest[0], role => configuredWorker(role)))
    }
    case 'workflow-retry': {
      if (rest.length !== 1) throw new Error('Usage: ted workflow-retry <id>')
      return print(store.retryWorkflow(rest[0]))
    }
    case 'workflow-accept': {
      if (rest.length !== 2) throw new Error('Usage: ted workflow-accept <id> <reviewed-artifact-id>')
      return print(store.acceptWorkflow(rest[0], rest[1]))
    }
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
    default: console.log('Maxbot: sync-read <host> <agent> [known-revision] | sync-ack <host> <agent> <revision> | sync-status | identity-context <agent> <new-private-file> | learning-import <file> | learning-list | learning-show <hash> | learning-review <hash> <approve|reject> <evidence> | learning-export <hash> <new-file> | identity-seed <repo> | identity-import <bundle> | identity-preview <hash> | identity-show <hash> | identity-activate <hash> | identity-list | identity-export <new-file> | tasks | runs | team | team-brief | team-work | team-worker [max-jobs] | team-notifications | project-register <owner-project.json> | task-add <title> | task-run <id> | ask <request> | workflow-create <title> <context> <criterion>... | workflow-show <id> | workflow-run <id> | workflow-retry <id> | workflow-accept <id> <artifact-id> | code-doctor | code-pilot <new-directory> | code-pilot-live <new-directory> | code-create <brief.json> | code-show <id> | code-run <id> | code-accept <id> <artifact-id> | code-export <id> <new.patch>')
  }
}

try { await main(process.argv.slice(2)) } catch (error) {
  // SDK errors can contain request details; do not dump them into the terminal.
  console.error(error instanceof Error && !('status' in error) ? error.message : 'Request failed; check provider configuration and run status.')
  process.exitCode = 1
} finally { store.close() }
