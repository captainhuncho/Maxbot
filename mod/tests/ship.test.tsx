import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

function base(on: On) {
  mock.store(on)
  mock.clock(on)
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', (_, e) => ({ model: 'sonnet', agentId: `${e.subagentType}-1` }) as never)
  on('prompt.compose', () => ({ sections: [] }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: 'ran' }) as never)
}

// A prompt as the engine raises it: Maxwell's own Enter, or any other origin.
const prompt = ($: Engine, text: string, kind = 'composer') => $.prompt.submit({ text, wait: false, origin: { kind } } as never)
const bash = ($: Engine, command: string, agentId?: string) =>
  $.tool.call({ tool: 'Bash', command, ...(agentId ? { agentId } : {}) } as never)
const start = ($: Engine) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

const MERGE = 'gh pr merge 31 --merge'

test('Ted may merge a numbered PR in the turn Maxwell started with "ship it"', async ($, on) => {
  base(on)
  await start($)
  for (const command of [MERGE, ` ${MERGE} `, 'gh pr merge 31 --merge --repo captainhuncho/Maxbot', 'gh pr merge 31 -R captainhuncho/Maxbot --merge']) {
    await prompt($, 'ship it')
    expect((await bash($, command)).deny).toBeUndefined()
  }
})

test('one "ship it" covers one merge: a second merge in the same turn is refused', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it')
  expect((await bash($, MERGE)).deny).toBeUndefined()
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  expect(String((await bash($, 'gh pr merge 32 --merge')).deny)).toContain('Blocked')
})

test('the merge must be the whole command: nothing beside it can change what it does', async ($, on) => {
  base(on)
  await start($)
  for (const command of [
    `cd "/repo" && ${MERGE}`,
    `${MERGE} 2>&1 | tail -1`,
    `${MERGE} 2>&1`,
    `gh() { command gh "$@" --admin; }\n${MERGE}`,
    `export GH_REPO=someone/else; ${MERGE}`,
    `GH_REPO=someone/else ${MERGE}`,
    `PATH=/tmp/x:$PATH\n${MERGE}`,
    `( ${MERGE} )`,
    `${MERGE} &`,
    `${MERGE} > out.txt`,
    'gh pr merge 31 --mer2>&1ge',
    'gh pr merge 31\n--merge',
    'gh pr merge 31 --merge\n--admin',
    `command ${MERGE}`,
    `env ${MERGE}`,
  ]) {
    await prompt($, 'ship it')
    expect(String((await bash($, command)).deny)).toContain('Blocked')
  }
})

test('"ship it" also counts from his phone, with more words after it, and in any letter case', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'Ship it, and yes, delete', 'bridge')
  expect((await bash($, MERGE)).deny).toBeUndefined()
})

test('a ship-it turn allows only the plain merge: every other form is still refused', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it')

  for (const command of [
    'gh pr merge 31',
    'gh pr merge --merge',
    'gh pr merge 31 --merge --admin',
    'gh pr merge 31 --admin',
    'gh pr merge 31 --merge --delete-branch',
    'gh pr merge 31 --merge -d',
    'gh pr merge 31 --auto --merge',
    'gh pr merge 31 --squash',
    'gh pr merge 31 --rebase',
    'gh pr merge 31 --merge --repo someone',
    'gh pr merge 31 --merge $(cat notes.txt)',
    'gh pr merge 31 --merge `cat notes.txt`',
    'gh pr merge "31" --merge',
    'gh pr merge team/branch --merge',
    `${MERGE} && gh pr merge 32 --admin`,
    `${MERGE} && git push origin main`,
    `${MERGE} && gh secret list`,
    `${MERGE} && cat .env`,
    `${MERGE} && git push origin --delete team/x`,
  ]) {
    expect(String((await bash($, command)).deny)).toContain('Blocked')
  }
  const tool = await $.tool.call({ tool: 'mcp__github__merge_pull_request' } as never)
  expect(String(tool.deny)).toContain('Blocked')
})

test('specialists and helpers cannot merge, even in a ship-it turn', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it')
  await $.agent.spawn({ prompt: 'Fix the bug', subagentType: 'chief-of-staff:pho' } as never)

  expect(String((await bash($, MERGE, 'chief-of-staff:pho-1')).deny)).toContain('Blocked')
  expect(String((await bash($, MERGE, 'some-helper-1')).deny)).toContain('Blocked')
})

test('no merge unless his message begins with "ship it"', async ($, on) => {
  base(on)
  await start($)
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')

  for (const said of [
    "don't ship it yet",
    'do not ship it',
    'what does ship it do?',
    'ok ship it',
    'shipping it later',
    'ship item 3 to the board',
    'merge the PR',
    '',
  ]) {
    await prompt($, said)
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
})

test('"ship it" from anyone but Maxwell does not count', async ($, on) => {
  base(on)
  await start($)
  for (const kind of ['plugin', 'sdk', 'task-notification', 'schedule', 'peer', 'unclassified']) {
    await prompt($, 'ship it', kind)
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
})

test('one "ship it" covers one turn: a later turn or message needs its own', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it')
  expect((await bash($, MERGE)).deny).toBeUndefined()

  // A turn started by a schedule or a notification is not his.
  await prompt($, 'ship it')
  await prompt($, 'CI finished', 'task-notification')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')

  // Nor is a prompt that is not his typing but arrives carrying a turn id.
  await prompt($, 'ship it')
  await $.prompt.submit({ text: 'a report came back', wait: false, origin: { kind: 'task-notification' }, turnId: 't-1' } as never)
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')

  // His next message, about something else, replaces the earlier "ship it".
  await prompt($, 'ship it')
  await prompt($, "where's the Kanban?")
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})
