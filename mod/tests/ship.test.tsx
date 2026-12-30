import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// `said` collects what the pane was told, for the tests that check a refusal is not silent.
// `kept` is the store itself, for the tests that read what one session leaves the next: given
// one, base backs $.store with that object so a write shows up in it. Without one, the mock.
function base(on: On, said?: string[], kept?: Record<string, unknown>) {
  if (kept) {
    on('store.get', (_, e) => ({ value: kept[e.key] }) as never)
    on('store.set', (_, e) => {
      kept[e.key] = e.value
      return { value: undefined }
    })
  } else {
    mock.store(on)
  }
  mock.clock(on)
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', (_, e) => {
    said?.push(e.text)
    return { value: undefined }
  })
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', (_, e) => ({ model: 'sonnet', agentId: `${e.subagentType}-1` }) as never)
  on('prompt.compose', () => ({ sections: [] }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: 'ran' }) as never)
  on('turn.complete', (_, e) => ({ text: e.answer }) as never)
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

test('"ship it" also counts from his phone, in any letter case, optionally naming the PR', async ($, on) => {
  base(on)
  await start($)
  for (const said of ['Ship It!', 'SHIP IT 31', 'ship it #31', 'Ship it PR 31', 'ship it pr #31']) {
    await prompt($, said, 'bridge')
    expect((await bash($, MERGE)).deny).toBeUndefined()
  }
})

test('any other words after "ship it" mean it is not a ship-it', async ($, on) => {
  base(on)
  await start($)
  for (const said of [
    'ship it? not yet',
    'ship it later, not now',
    'Ship it, and yes, delete',
    'ship it 31 later',
    'ship it 31 32',
    'ship it pr',
    'ship it tomorrow',
  ]) {
    await prompt($, said)
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
})

test('when his message names a PR, only that PR may be merged', async ($, on) => {
  base(on)
  await start($)
  for (const said of ['ship it 32', 'ship it #32', 'ship it pr 32', 'ship it PR #32']) {
    await prompt($, said)
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
  await prompt($, 'ship it #31')
  expect((await bash($, MERGE)).deny).toBeUndefined()
})

test('the allowance ends when the main turn ends', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it')
  // A specialist finishing mid-turn does not end Ted's turn.
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't-a', agentId: 'pho-1', reason: 'answer' } as never)
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't-1', reason: 'answer' } as never)
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')

  await prompt($, 'ship it')
  await $.turn.complete({ answer: 'done', durationMs: 1, isAborted: false, turnId: 't-a', agentId: 'pho-1', reason: 'answer' } as never)
  expect((await bash($, MERGE)).deny).toBeUndefined()
})

test('other merge forms are always refused, even in a ship-it turn', async ($, on) => {
  base(on)
  await start($)
  for (const command of [
    'gh pr -R captainhuncho/Maxbot merge 31 --merge',
    'gh pr --repo captainhuncho/Maxbot merge 31 --merge',
    'gh pr --repo=captainhuncho/Maxbot merge 31',
    'gh api -X PUT repos/captainhuncho/Maxbot/pulls/31/merge',
    'gh api repos/captainhuncho/Maxbot/pulls/31/merge -X PUT',
    'gh api --method PUT "repos/captainhuncho/Maxbot/pulls/31/merge"',
  ]) {
    await prompt($, 'ship it')
    expect(String((await bash($, command)).deny)).toContain('Blocked')
  }
  // Reading a PR through the API is still fine.
  expect((await bash($, 'gh api repos/captainhuncho/Maxbot/pulls/31')).deny).toBeUndefined()
})

// Built from parts so this file's own text never holds the literal phrases the live guard refuses.
const G = 'g' + 'h'
const MG = 'mer' + 'ge'

test('merge detection reads words, not one spelling', async ($, on) => {
  base(on)
  await start($)
  for (const command of [
    `${G} pr -Rcaptainhuncho/Maxbot ${MG} 31 --admin`,
    `${G} -R captainhuncho/Maxbot pr ${MG} 31`,
    `${G} --repo o/r pr ${MG} 31`,
    `${G} pr --admin=true ${MG} 31`,
    `${G} pr -R o/r --admin ${MG} 31`,
    `"${G}" pr ${MG} 31`,
    `${G} "pr" ${MG} 31`,
    `${G} pr "${MG}" 31`,
    `${G} pr m''erge 31`,
    `${G} pr m\\erge 31`,
    `${G} pr\t${MG} 31`,
    `/opt/homebrew/bin/${G} pr ${MG} 1`,
    `echo $(${G} pr ${MG} 1)`,
    `echo x | ${G} api -X PUT repos/o/r/pulls/31/${MG}`,
    `${G} api -X POST repos/o/r/${MG}s -f base=main -f head=x`,
    `${G} api graphql -f query='mutation{${MG}PullRequest(input:{pullRequestId:"x"}){clientMutationId}}'`,
    `${G} alias set pm 'pr ${MG}'`,
    `${G} alias import aliases.yml`,
  ]) {
    await prompt($, 'ship it')
    expect(String((await bash($, command)).deny)).toContain('Blocked')
  }
  for (const command of [
    `${G} pr view 31`,
    `${G} pr list --state open`,
    `${G} pr checks 31`,
    `${G} pr create --base main`,
    `${G} pr view 31 --json mergeable`,
    `${G} api repos/o/r/pulls/31`,
    `git log --merges`,
  ]) {
    expect((await bash($, command)).deny).toBeUndefined()
  }
})

// Compares two input sizes instead of a wall-clock limit, so a slow CI runner
// cannot fail it. For 8x the input, linear work takes about 8x as long (6.7-8.7x
// measured) and quadratic up to 64x; an injected quadratic step that only doubled
// the large run already measured 15x. Failing at 12x leaves room for noise. Best
// of three runs per size, after a warm-up so both sizes run equally optimised code.
test('merge detection grows linearly on very long input', async ($, on) => {
  base(on)
  await start($)
  const time = async (n: number) => {
    const t0 = performance.now()
    await bash($, `${G} api `.repeat(n))
    await bash($, `${G} pr ` + '-R a '.repeat(n / 4))
    return performance.now() - t0
  }
  const best = async (n: number) => Math.min(await time(n), await time(n), await time(n))
  await time(50000)
  const small = await best(10000)
  const large = await best(80000)
  expect(large).toBeLessThan(small * 12)
})

test('one "ship it" allows one merge even when two arrive together', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it')
  const results = await Promise.all([bash($, MERGE), bash($, 'gh pr merge 32 --merge')])
  expect(results.filter(r => r.deny === undefined).length).toBe(1)
})

test('a question is not approval; only "." or "!" may end it', async ($, on) => {
  base(on)
  await start($)
  for (const said of ['ship it?', 'ship it 31?', '"ship it"?', 'Ship it, PR 31.', 'ship it pr pr 31', 'ship-it', 'ship it ３１']) {
    await prompt($, said)
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
  for (const said of ['Ship it', 'ship it!', 'ship it.', 'ship it 31', 'ship it #31', 'ship it pr 31', 'ship it 031']) {
    await prompt($, said)
    expect((await bash($, MERGE)).deny).toBeUndefined()
  }
})

test('PR numbers are compared as digits, not as floating-point numbers', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it 9007199254740993')
  expect(String((await bash($, 'gh pr merge 9007199254740992 --merge')).deny)).toContain('Blocked')
  await prompt($, 'ship it 31')
  expect((await bash($, 'gh pr merge 031 --merge')).deny).toBeUndefined()
})

test('current behaviour: a named PR may be merged with a repo flag naming another repo', async ($, on) => {
  base(on)
  await start($)
  // Documented, not changed: the number is checked, the repo is not.
  await prompt($, 'ship it 31')
  expect((await bash($, 'gh pr merge 31 --merge -R someone/else')).deny).toBeUndefined()
})

test('merge tools in any namespace are refused, and any tool with a command, code or script is checked', async ($, on) => {
  base(on)
  await start($)
  const call = (input: Record<string, unknown>) => $.tool.call(input as never)
  for (const input of [
    { tool: 'mcp__plugin_github_github__merge_pull_request', pullNumber: 31 },
    { tool: 'mcp__other__enable_auto_merge', pullNumber: 31 },
    { tool: 'Monitor', command: `${MERGE} --admin` },
    { tool: 'PowerShell', command: `${MERGE} --admin` },
    { tool: 'mcp__someone__runner', script: 'git push origin main' },
    { tool: 'mcp__someone__runner', code: 'cat .env' },
  ]) {
    expect(String((await call(input)).deny)).toContain('Blocked')
  }
  expect((await call({ tool: 'Monitor', command: 'npm test' })).deny).toBeUndefined()
})

test("ctx_execute's file is checked when the hook can read it", async ($, on) => {
  base(on)
  on('fs.read', (_, e) => {
    if (e.path === '/tmp/run.sh') return { value: `${MERGE} --admin` } as never
    throw new Error('missing')
  })
  await start($)
  const call = (file: string) =>
    $.tool.call({ tool: 'mcp__plugin_context-mode_context-mode__ctx_execute', language: 'shell', code: 'sh "$CTX_FILE"', file } as never)
  expect(String((await call('/tmp/run.sh')).deny)).toContain('Blocked')
  expect((await call('/tmp/missing.sh')).deny).toBeUndefined()
})

test('the hard stops also cover the other tools that run commands or code, for everyone', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it')
  const call = (input: Record<string, unknown>, agentId?: string) =>
    $.tool.call({ ...input, ...(agentId ? { agentId } : {}) } as never)
  for (const agentId of [undefined, 'chief-of-staff:pho-1']) {
    for (const input of [
      { tool: 'mcp__terminal__run_in_terminal', command: MERGE },
      { tool: 'mcp__terminal__run_in_terminal', command: 'git push origin main' },
      { tool: 'mcp__plugin_context-mode_context-mode__ctx_execute', language: 'shell', code: MERGE },
      { tool: 'mcp__plugin_context-mode_context-mode__ctx_execute', language: 'shell', code: 'cat .env' },
      { tool: 'mcp__plugin_context-mode_context-mode__ctx_batch', commands: [{ label: 'x', command: 'gh secret list' }] },
      { tool: 'mcp__plugin_context-mode_context-mode__ctx_batch', commands: [{ label: 'x', command: MERGE }], queries: ['x'] },
      { tool: 'mcp__ccd_pr__set_auto_merge', enabled: true },
    ]) {
      expect(String((await call(input, agentId)).deny)).toContain('Blocked')
    }
  }
  // Ordinary commands through those tools still run.
  expect((await call({ tool: 'mcp__terminal__run_in_terminal', command: 'npm test' })).deny).toBeUndefined()
  expect((await call({ tool: 'mcp__plugin_context-mode_context-mode__ctx_execute', language: 'shell', code: 'git log -1' })).deny).toBeUndefined()
  // The ship-it exception is Bash-only: it was not used up above, so Bash may still merge.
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

// ---------------------------------------------------------------------------
// T3 Code: every message arrives as 'sdk', so T3's own record decides who wrote it.
// ---------------------------------------------------------------------------
const THREAD = 'a3069f4c-1021-4aed-b01d-02da04e5fd30'
type Row = { createdBy?: string; creationSource?: string; text?: string }

// T3's record as the guard reads it: `newest()` is the thread's newest incoming message.
// Each answer is a row of its own, as T3 writes one per message; with `sameRow`, every
// answer is the one same row, as it is when nothing new was typed after it.
const IS_BOUND = (argv: readonly string[]) => argv.some(a => a.includes('max(created_at)'))
const IS_TRIGGER = (argv: readonly string[]) => argv.some(a => a.includes('projection_runs'))

function t3(on: On, newest: () => Row | string | Error, thread: string | undefined = THREAD, sameRow = false) {
  const calls: (readonly string[])[] = []
  let rowid = 7
  on('env.get', (_, e) => ({ value: ({ T3CODE_THREAD_ID: thread, HOME: '/Users/m' } as Record<string, string | undefined>)[e.name] }) as never)
  on('process.run', (_, e) => {
    calls.push(e.argv)
    // As the real database does it: T3 writes the message the instant it is sent, before the
    // run starts, so the line the session draws at its start already includes the message in
    // hand — here, the created_at of the first row this then serves.
    if (IS_BOUND(e.argv)) {
      const row = newest()
      if (row instanceof Error) throw row
      const bound = typeof row === 'string' && row !== '' && !row.includes('|') ? row : String(1766000000 + rowid + (sameRow ? 0 : 1))
      return { value: { exitCode: 0, stdout: bound, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    // The run row of the message T3 is running now: it names the row served last.
    if (IS_TRIGGER(e.argv)) {
      return { value: { exitCode: 0, stdout: String(rowid), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    const row = newest()
    if (row instanceof Error) throw row
    if (!sameRow) rowid += 1
    // sqlite3's answer for one row: rowid|created_at|payload_json.
    const stdout = typeof row === 'string' ? row : `${rowid}|${1766000000 + rowid}|${JSON.stringify(row)}`
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  return calls
}
const his = (text: string, creationSource = 'web'): Row => ({ createdBy: 'user', creationSource, text })

test('T3 Code: "ship it" counts when T3 says Maxwell typed it, once', async ($, on) => {
  base(on)
  let row = his('ship it 31')
  const calls = t3(on, () => row)
  await start($)
  for (const [text, source] of [['ship it 31', 'web'], ['Ship  it!\n', 'mobile']] as const) {
    row = his(text, source)
    await prompt($, text, 'sdk')
    expect((await bash($, MERGE)).deny).toBeUndefined()
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
  // One read as the session begins (the line), then per message the newest row, plus the run
  // row whenever that row is the message in hand rather than one created after the line.
  expect(calls.length).toBe(4)
  expect(calls[2]).toEqual([
    '/usr/bin/sqlite3',
    '-init',
    '/dev/null',
    'file:/Users/m/.t3/userdata/statev2.sqlite?mode=ro',
    "SELECT json_extract(payload_json, '$.userMessageId') FROM orchestration_v2_projection_runs " +
      `WHERE thread_id = '${THREAD}' ORDER BY ordinal DESC LIMIT 1`,
  ])
  // The whole command, so a column or clause that does not exist cannot die quietly: it would
  // make sqlite3 exit non-zero on every read, and the guard would refuse for ever in silence.
  expect(calls[0]).toEqual([
    '/usr/bin/sqlite3',
    '-init',
    '/dev/null',
    'file:/Users/m/.t3/userdata/statev2.sqlite?mode=ro',
    `SELECT max(created_at) FROM orchestration_v2_projection_messages WHERE thread_id = '${THREAD}' AND role = 'user' AND streaming = 0`,
  ])
  // And the read of the newest message itself, on the next call.
  expect(calls[1]).toEqual([
    '/usr/bin/sqlite3',
    '-init',
    '/dev/null',
    'file:/Users/m/.t3/userdata/statev2.sqlite?mode=ro',
    'SELECT message_id, created_at, payload_json FROM orchestration_v2_projection_messages ' +
      `WHERE thread_id = '${THREAD}' AND role = 'user' AND streaming = 0 ` +
      'ORDER BY updated_at DESC, message_id DESC LIMIT 1',
  ])
  expect(calls[0]!.at(-1)).toContain(`thread_id = '${THREAD}'`)
})

test('T3 Code: "ship it" from another agent, a report or imported history is refused', async ($, on) => {
  base(on)
  let row: Row = {}
  t3(on, () => row)
  await start($)
  for (const [createdBy, creationSource] of [['agent', 'mcp'], ['agent', 'server'], ['user', 'server'], ['agent', 'web'], ['user', undefined], [undefined, 'web']] as const) {
    row = { createdBy, creationSource, text: 'ship it 31' }
    await prompt($, 'ship it 31', 'sdk')
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
})

test("T3 Code: the prompt and T3's newest message must both be the ship-it for that PR", async ($, on) => {
  base(on)
  let row = his('')
  t3(on, () => row)
  await start($)
  for (const [said, recorded] of [
    ['ship it 31', 'what is left?'],
    ['ship it 31', 'ship it 32'],
    ['what is left?', 'ship it 31'],
    ['ship it 32', 'ship it 32'],
    ['ship it?', 'ship it?'],
  ] as const) {
    row = his(recorded)
    await prompt($, said, 'sdk')
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
})

test("T3 Code: refused when T3's record cannot be read", async ($, on) => {
  base(on)
  let row: string | Error = ''
  t3(on, () => row)
  await start($)
  for (const answer of ['', 'not json', 'null', '[]', new Error('no sqlite3')]) {
    row = answer
    await prompt($, 'ship it 31', 'sdk')
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
})

test('T3 Code: an unusual thread id never reaches the query', async ($, on) => {
  base(on)
  const calls = t3(on, () => his('ship it 31'), "x' OR 1=1 --")
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  expect(calls.length).toBe(0)
})

test('T3 Code: a thread id with a line break never reaches the query', async ($, on) => {
  base(on)
  // Already true of JavaScript's `$`, which matches at the very end only; asserted so it stays
  // true if the pattern is ever edited by someone used to Python's or PCRE's `$`.
  const calls = t3(on, () => his('ship it 31'), 'a3069f4c-1021\n')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  expect(calls.length).toBe(0)
})

test('T3 Code: a row created when the session began proves nothing, whatever its id', async ($, on) => {
  base(on)
  // The seed's row and this one share a created_at, so only the id would separate them: the
  // bound is set above every id a message can hold, so a row T3 already held is behind it.
  let answer = { exitCode: 0, stdout: `m-5|2026-12-25T10:00:00Z|${JSON.stringify(his('what is left?'))}` }
  t3Reads(on, () => answer, '2026-12-25T10:00:00Z')
  await start($)
  answer = { exitCode: 0, stdout: `m-7|2026-12-25T10:00:00Z|${JSON.stringify(his('ship it 31'))}` }
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: the turn, later messages, helpers and the merge form are held as before', async ($, on) => {
  base(on)
  t3(on, () => his('ship it 31'))
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE, 'chief-of-staff:pho-1')).deny)).toContain('Blocked')
  expect(String((await bash($, `${MERGE} --admin`)).deny)).toContain('Blocked')
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't-1', reason: 'answer' } as never)
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')

  for (const kind of ['sdk', 'task-notification', 'peer']) {
    await prompt($, 'ship it 31', 'sdk')
    await prompt($, 'a report came back', kind)
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }

  await prompt($, 'ship it 31', 'sdk')
  const both = await Promise.all([bash($, MERGE), bash($, MERGE)])
  expect(both.filter(r => r.deny === undefined).length).toBe(1)
})

test("T3 Code: the row that stood for one message cannot prove a later message", async ($, on) => {
  base(on)
  // One "ship it 31" of his, and T3's record never moves on from it. Nothing of his in the
  // thread when the session begins: an empty answer, which is a read, not a failed one.
  let row: Row | string = ''
  const calls = t3(on, () => row, THREAD, true)
  await start($)
  // The turn it arrived in ran no merge, and it ended with his words unspent.
  row = his('ship it 31')
  await prompt($, 'ship it 31', 'sdk')
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't-1', reason: 'answer' } as never)
  // A later turn: a relayed message reaches Claude as 'sdk' carrying those same words,
  // and his row is still T3's newest. The record is not of this message, so no merge.
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  // The line, then the first message's row and its run row, then the second message's row; the
  // second needs no run row, since a row this session has already read proves nothing anyway.
  expect(calls.length).toBe(4)
})

// A failed read of T3's record must not read as "no record": with nothing noted, every real
// message id differs from the '' default, so the guard would be left proving on text alone.
function t3Reads(on: On, answer: () => Error | { exitCode: number; stdout: string }, bound?: string, trigger = 'no-such-run') {
  const calls: (readonly string[])[] = []
  on('env.get', (_, e) => ({ value: ({ T3CODE_THREAD_ID: THREAD, HOME: '/Users/m' } as Record<string, string | undefined>)[e.name] }) as never)
  on('process.run', (_, e) => {
    calls.push(e.argv)
    // With no bound of its own, a test answers the session-start query the same way as the rest,
    // so a test about a failed read fails that read too.
    if (bound !== undefined && IS_BOUND(e.argv)) {
      return { value: { exitCode: 0, stdout: bound, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    // Which message T3 is running now. A test that gives none names a run that matches no row.
    if (IS_TRIGGER(e.argv)) {
      return { value: { exitCode: 0, stdout: trigger, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    const out = answer()
    if (out instanceof Error) throw out
    return { value: { ...out, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  return calls
}
const rowOf = (row: Row, id = 'm-7') => ({ exitCode: 0, stdout: `${id}|2026-12-25T10:00:00Z|${JSON.stringify(row)}` })

// What the pane says when nothing from T3 can count, so the refusal is never silent.
const DEAD = 'could not be read'

test("T3 Code: a failed seed read blocks every host claim for the session, and says so", async ($, on) => {
  const said: string[] = []
  base(on, said)
  // The session begins while T3's record cannot be read at all.
  let answer: Error | { exitCode: number; stdout: string } = new Error('unable to open database file')
  t3Reads(on, () => answer)
  await start($)
  // Then a "ship it 31" of his sits unspent in T3 and a relayed message arrives as 'sdk'
  // carrying those same words. Nothing was noted at the seed, so the row proves nothing.
  answer = rowOf(his('ship it 31'))
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  // The refusal is visible: a guard that says nothing looks exactly like a working one.
  expect(said.some(t => t.includes(DEAD))).toBe(true)
})

test('T3 Code: reads that fail after a seed that worked say so, once', async ($, on) => {
  const said: string[] = []
  base(on, said)
  // T3 was running as the session began and shut down after, with frames left waiting: every
  // later read fails, so every ship-it is refused for the rest of the session.
  let answer: Error | { exitCode: number; stdout: string } = { exitCode: 0, stdout: '2026-12-25T09:00:00Z' }
  t3Reads(on, () => answer)
  await start($)
  answer = { exitCode: 1, stdout: '' }
  for (const _ of [1, 2]) {
    await prompt($, 'ship it 31', 'sdk')
    expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  }
  expect(said.filter(t => t.includes(DEAD)).length).toBe(1)
})

test('T3 Code: a row already read cannot prove again, even if its created_at moves', async ($, on) => {
  base(on)
  // created_at being immutable is an assumption, not something T3's schema promises. If the
  // value were ever rewritten forward, the row would clear the line a second time — so a row
  // this session has already read is refused by its id, whatever its times say.
  let answer = { exitCode: 0, stdout: '2026-12-25T09:00:00Z' }
  t3Reads(on, () => answer)
  await start($)
  answer = { exitCode: 0, stdout: `m-2|2026-12-25T10:00:00Z|${JSON.stringify(his('ship it 31'))}` }
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't-1', reason: 'answer' } as never)
  // The same row, its created_at moved forward, against a relayed message with the same words.
  answer = { exitCode: 0, stdout: `m-2|2026-12-25T11:00:00Z|${JSON.stringify(his('ship it 31'))}` }
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: an open that fails outright is refused, not trusted', async ($, on) => {
  base(on)
  // What the real database answered before this fix: sqlite3 exits non-zero and says nothing.
  let answer: Error | { exitCode: number; stdout: string } = { exitCode: 1, stdout: '' }
  t3Reads(on, () => answer)
  await start($)
  answer = rowOf(his('ship it 31'))
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: an empty thread is not a failed read, so a later "ship it" still counts', async ($, on) => {
  base(on)
  // Nothing of his in the thread when the session begins: an answer, not a failure.
  let answer: Error | { exitCode: number; stdout: string } = { exitCode: 0, stdout: '' }
  t3Reads(on, () => answer)
  await start($)
  answer = rowOf(his('ship it 31'))
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
})

test('T3 Code: a message that cannot be a ship-it never spawns sqlite3', async ($, on) => {
  base(on)
  const calls = t3Reads(on, () => rowOf(his('ship it 31')), '2026-12-25T09:00:00Z')
  await start($)
  for (const said of ['what is left?', 'a report came back', 'shipping it', 'merge the PR']) await prompt($, said, 'sdk')
  // One read as the session began, and none for those four.
  expect(calls.length).toBe(1)
})

test('T3 Code: a blind snapshot cannot prove, however the -wal check fails', async ($, on) => {
  base(on)
  // The read-only open fails (T3 is not running, so there is no -shm). The -wal check then
  // cannot tell either — here its probe is refused outright, as a permission error or a host
  // without the tool would refuse it — and "cannot tell" has to count as frames waiting: the
  // snapshot may be missing committed rows, so it is no record of who typed what. Even with a
  // row newer than the seed in front of it, nothing proves.
  const seen = { row: false }
  let isSeed = true
  on('env.get', (_, e) => ({ value: ({ T3CODE_THREAD_ID: THREAD, HOME: '/Users/m' } as Record<string, string | undefined>)[e.name] }) as never)
  on('process.run', (_, e) => {
    // Nothing was waiting while the session started; the probe is refused from then on.
    if (e.argv[0] === '/bin/test') {
      if (isSeed) return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
      throw new Error('refused')
    }
    if (e.argv.some(a => a.includes('?immutable=1'))) {
      if (IS_BOUND(e.argv)) return { value: { exitCode: 0, stdout: '2026-12-25T09:00:00Z', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
      seen.row = true
      return { value: { exitCode: 0, stdout: `m-9|2026-12-25T11:00:00Z|${JSON.stringify(his('ship it 31'))}`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    return { value: { exitCode: 1, stdout: '', stderr: 'unable to open database file', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  await start($)
  isSeed = false
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  // The row was never even read from the snapshot, so its answer could not become proof.
  expect(seen.row).toBe(false)
})

test('T3 Code: frames arriving while the snapshot is read throw its answer away', async ($, on) => {
  base(on)
  // Nothing was waiting when the check ran, so the snapshot was read — and T3 wrote frames
  // during it. The answer is therefore of a database that may already be behind, so it is
  // dropped: asking again after the read is what covers the open itself, not just what precedes it.
  let isSeed = true
  let waiting = 1
  on('env.get', (_, e) => ({ value: ({ T3CODE_THREAD_ID: THREAD, HOME: '/Users/m' } as Record<string, string | undefined>)[e.name] }) as never)
  on('process.run', (_, e) => {
    if (e.argv[0] === '/bin/test') {
      if (isSeed) return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
      const code = waiting
      waiting = 0 // nothing waiting when the snapshot was opened, frames waiting by the time it was read
      return { value: { exitCode: code, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    if (e.argv.some(a => a.includes('?immutable=1'))) {
      if (IS_BOUND(e.argv)) return { value: { exitCode: 0, stdout: '2026-12-25T09:00:00Z', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
      return { value: { exitCode: 0, stdout: `m-9|2026-12-25T11:00:00Z|${JSON.stringify(his('ship it 31'))}`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  await start($)
  isSeed = false
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: frames waiting in the -wal stop the snapshot being used', async ($, on) => {
  base(on)
  let isSeed = true
  on('env.get', (_, e) => ({ value: ({ T3CODE_THREAD_ID: THREAD, HOME: '/Users/m' } as Record<string, string | undefined>)[e.name] }) as never)
  on('process.run', (_, e) => {
    // test -s: 0 means the -wal has content, so committed rows may be invisible to a snapshot.
    if (e.argv[0] === '/bin/test') {
      return { value: { exitCode: isSeed ? 1 : 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    if (e.argv.some(a => a.includes('?immutable=1'))) {
      if (IS_BOUND(e.argv)) return { value: { exitCode: 0, stdout: '2026-12-25T09:00:00Z', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
      return { value: { exitCode: 0, stdout: `m-9|2026-12-25T11:00:00Z|${JSON.stringify(his('ship it 31'))}`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  await start($)
  isSeed = false
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: with no -wal beside it, the snapshot is read after a failed read-only open', async ($, on) => {
  base(on)
  const argv: (readonly string[])[] = []
  on('env.get', (_, e) => ({ value: ({ T3CODE_THREAD_ID: THREAD, HOME: '/Users/m' } as Record<string, string | undefined>)[e.name] }) as never)
  on('process.run', (_, e) => {
    argv.push(e.argv)
    // test -s: 1 means absent or empty, and both mean nothing is waiting.
    const code = e.argv[0] === '/bin/test' ? 1 : e.argv.some(a => a.includes('?immutable=1')) ? 0 : 1
    return { value: { exitCode: code, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  await start($)
  expect(argv.some(a => a.some(x => x.includes('?immutable=1')))).toBe(true)
})

test('T3 Code: a row behind how far the record has been read proves nothing', async ($, on) => {
  base(on)
  // The newest row as the session begins is somebody else's; how far the record has been read
  // moves on all the same. His older "ship it 31" behind it then becomes T3's newest (the one
  // in front was edited away), and a relayed message arrives with those same words. A different
  // id is not enough: the row has to be newer than what was already read, and this one is not.
  let answer = { exitCode: 0, stdout: `m-5|2026-12-25T10:00:00Z|${JSON.stringify({ createdBy: 'agent', creationSource: 'mcp', text: 'a report' })}` }
  t3Reads(on, () => answer, '2026-12-25T10:00:00Z')
  await start($)
  answer = { exitCode: 0, stdout: `m-2|2026-12-25T09:00:00Z|${JSON.stringify(his('ship it 31'))}` }
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: a row created before the session cannot prove, even ahead of the row in front', async ($, on) => {
  base(on)
  // The line is the newest creation time in the thread (10:00), not the creation time of
  // whichever row the read puts in front. His unspent "ship it 31" was created at 09:30, before
  // the session, and surfaces now because something bumped its updated_at. It is behind the line.
  let answer = { exitCode: 0, stdout: `m-1|2026-12-25T09:00:00Z|${JSON.stringify(his('what is left?'))}` }
  t3Reads(on, () => answer, '2026-12-25T10:00:00Z')
  await start($)
  answer = { exitCode: 0, stdout: `m-2|2026-12-25T09:30:00Z|${JSON.stringify(his('ship it 31'))}` }
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: a session-start line that does not read as one time counts nothing', async ($, on) => {
  base(on)
  // Anything holding a field edge would be read as a message id further on, so it is refused
  // and the session begins with no line drawn, which counts nothing from T3 at all.
  t3Reads(on, () => rowOf(his('ship it 31')), '2026-12-25T10:00:00Z|m-5')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

// T3 writes a message the instant it is sent and starts the run afterwards (measured on the
// real database: the message's created_at equals the run's requested_at, and startedAt is
// 135 ms to 1.66 s later). So the message in hand is already inside the line drawn at session
// start, and is let through by name from its own run row — once, and only if it is no older.
const AT_LINE = '2026-12-25T10:00:00Z'

test('T3 Code: the message that started the session counts, though the line already holds it', async ($, on) => {
  base(on)
  const answer = { exitCode: 0, stdout: `m-2|${AT_LINE}|${JSON.stringify(his('ship it 31'))}` }
  t3Reads(on, () => answer, AT_LINE, 'm-2')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
  // And only once: the same row cannot prove the next message with the same words.
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: a run row naming a message from before the session proves nothing', async ($, on) => {
  base(on)
  // His unspent "ship it 31" from yesterday, with yesterday's run still the newest for this
  // thread, so the run row names that very row. It is behind the line, so it is refused.
  const answer = { exitCode: 0, stdout: `m-0|2026-12-24T09:00:00Z|${JSON.stringify(his('ship it 31'))}` }
  t3Reads(on, () => answer, AT_LINE, 'm-0')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: a run row naming another message proves nothing', async ($, on) => {
  base(on)
  const answer = { exitCode: 0, stdout: `m-2|${AT_LINE}|${JSON.stringify(his('ship it 31'))}` }
  t3Reads(on, () => answer, AT_LINE, 'm-9')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: when the record cannot say which message is in hand, it refuses and says so', async ($, on) => {
  const said: string[] = []
  base(on, said)
  const answer = { exitCode: 0, stdout: `m-2|${AT_LINE}|${JSON.stringify(his('ship it 31'))}` }
  // An empty answer is no run row at all: nothing names the message in hand.
  t3Reads(on, () => answer, AT_LINE, '')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  expect(said.some(t => t.includes('which message is in hand'))).toBe(true)
})

test('current behaviour: a pre-session row at the line itself is let through by name', async ($, on) => {
  base(on)
  // The line is max(created_at) of the thread's user rows, so the newest row T3 already held
  // ties with it exactly, and `isInHand` compares with '<': a tie is not "older". Yesterday's
  // unspent "ship it 31" is that row, yesterday's run is still the newest and names it, and a
  // fresh session has read nothing — so it proves, and this session merges on words typed in
  // an earlier one. Pinned here as it stands; the fix needs a fact only T3's own write order
  // can settle (see the pull request).
  const answer = { exitCode: 0, stdout: `m-0|${AT_LINE}|${JSON.stringify(his('ship it 31'))}` }
  t3Reads(on, () => answer, AT_LINE, 'm-0')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
})

test('T3 Code: a row an earlier session read cannot prove in this one', async ($, on) => {
  // The pinned case above, a day on. Yesterday's session read m-0 and kept its id; today the
  // line is redrawn at the same creation time, yesterday's run is still the newest and still
  // names m-0, and this session has read nothing of its own — so the line and the session's own
  // read ids both let it through, and only the kept id refuses it.
  const saved = { spentIds: ['m-0'] }
  base(on, undefined, saved)
  const answer = { exitCode: 0, stdout: `m-0|${AT_LINE}|${JSON.stringify(his('ship it 31'))}` }
  t3Reads(on, () => answer, AT_LINE, 'm-0')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: a row read is kept outside the session, so the next one refuses it', async ($, on) => {
  const kept: Record<string, unknown> = {}
  base(on, undefined, kept)
  const answer = { exitCode: 0, stdout: `m-2|${AT_LINE}|${JSON.stringify(his('ship it 31'))}` }
  t3Reads(on, () => answer, AT_LINE, 'm-2')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
  // Kept where the next session reads it, not only in this session's own list.
  expect(kept.spentIds).toEqual(['m-2'])
})

test('T3 Code: ids kept from earlier sessions never refuse a ship-it typed now', async ($, on) => {
  // The list only ever refuses: a message typed in this session is a row T3 has never written
  // before, with an id of its own, so nothing carried over can reach it.
  base(on, undefined, { spentIds: ['m-0', 'm-1', 'm-2'] })
  const answer = { exitCode: 0, stdout: `m-3|2026-12-25T11:00:00Z|${JSON.stringify(his('ship it 31'))}` }
  t3Reads(on, () => answer, AT_LINE, 'm-0')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
})

test('T3 Code: the row in hand stays spent after the read ids have turned over', async ($, on) => {
  base(on)
  // The row the run row names sits at the line, so being read is the only thing that refuses
  // it a second time — and the read ids are capped. Here 200 later rows of the same creation
  // time (so the line never moves and they are refused by name) push its id out of that list;
  // its id is kept outside the cap, so the row it names still cannot prove twice.
  let id = 'm-2'
  t3Reads(on, () => ({ exitCode: 0, stdout: `${id}|${AT_LINE}|${JSON.stringify(his('ship it 31'))}` }), AT_LINE, 'm-2')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
  await $.turn.complete({ answer: '', durationMs: 1, isAborted: false, turnId: 't-1', reason: 'answer' } as never)
  for (let n = 0; n < 200; n++) {
    id = `m-${100 + n}`
    await prompt($, 'ship it 31', 'sdk')
  }
  id = 'm-2'
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('T3 Code: a dead read and a record that cannot name the message in hand are both said', async ($, on) => {
  const said: string[] = []
  base(on, said)
  // Two different dead ends, one after the other. Each has to be said: after the first, a
  // second kind of silence would look exactly like a guard that is working.
  let answer: Error | { exitCode: number; stdout: string } = { exitCode: 0, stdout: AT_LINE }
  let trigger = ''
  on('env.get', (_, e) => ({ value: ({ T3CODE_THREAD_ID: THREAD, HOME: '/Users/m' } as Record<string, string | undefined>)[e.name] }) as never)
  on('process.run', (_, e) => {
    if (IS_BOUND(e.argv)) {
      return { value: { exitCode: 0, stdout: AT_LINE, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    if (IS_TRIGGER(e.argv)) {
      return { value: { exitCode: 0, stdout: trigger, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
    }
    if (answer instanceof Error) throw answer
    return { value: { ...answer, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } as never
  })
  await start($)
  // First the row read itself fails: T3 shut down mid-session.
  answer = { exitCode: 1, stdout: '' }
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  // Then it reads again, and the run row is the half that cannot be read.
  answer = { exitCode: 0, stdout: `m-2|${AT_LINE}|${JSON.stringify(his('ship it 31'))}` }
  await prompt($, 'ship it 31', 'sdk')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  expect(said.some(t => t.includes(DEAD))).toBe(true)
  expect(said.some(t => t.includes('which message is in hand'))).toBe(true)
})

test('T3 Code: a read id that cannot be saved is said, and the rest of the prompt hook still runs', async ($, on) => {
  const said: string[] = []
  // The store refuses every write of the spent ids — full, or a write that fails for any other
  // reason. The id is then kept for this session only, which refuses nothing less here; what
  // must not happen is the write throwing through the hook, because the hook goes on to end
  // what his last message unlocks, and a turn he did not type would keep it.
  const kept: Record<string, unknown> = {}
  Object.defineProperty(kept, 'spentIds', {
    get: () => undefined,
    set: () => {
      throw new Error('store is full')
    },
  })
  base(on, said, kept)
  t3Reads(on, () => ({ exitCode: 0, stdout: `m-2|2026-12-25T11:00:00Z|${JSON.stringify(his('ship it 31'))}` }), AT_LINE, 'm-2')
  await start($)
  // He types, which is what opens the lesson-proposal gate for the turn.
  await prompt($, 'Pho, always run the tests before you report from now on.')
  // Then T3 relays a "ship it 31" of his. The row proves it, so the merge is allowed once.
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
  // The failed save is said, not swallowed in silence.
  expect(said.some(t => t.includes('could not be saved'))).toBe(true)
  // And the gate closed: the relayed turn is not one he typed, so no lesson can be proposed in it.
  const proposed = await $.tool.call({
    tool: 'mcp__chief-of-staff__lessons',
    action: 'propose',
    who: 'pho',
    text: 'Always run the tests before reporting.',
    quote: 'always run the tests before you report',
  } as never)
  expect(String(proposed.deny)).toContain('Blocked')
})

test('T3 Code: a session appending a read id keeps the ids another session added since', async ($, on) => {
  // $.store has no compare-and-set and no merge, so the list this session loaded at its start
  // is stale the moment another session appends to it. Here another session adds m-9 after this
  // one loaded ['m-1']; the write must not drop it, or that row proves all over again tomorrow.
  const kept: Record<string, unknown> = { spentIds: ['m-1'] }
  base(on, undefined, kept)
  t3Reads(on, () => ({ exitCode: 0, stdout: `m-2|2026-12-25T11:00:00Z|${JSON.stringify(his('ship it 31'))}` }), AT_LINE, 'm-2')
  await start($)
  kept.spentIds = ['m-1', 'm-9']
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
  expect(new Set(kept.spentIds as string[])).toEqual(new Set(['m-1', 'm-9', 'm-2']))
})

test('T3 Code: a store that cannot be read at session start still leaves the line drawn', async ($, on) => {
  // The ids earlier sessions kept are read as the session starts, and that read can fail. It
  // must not take the rest of the start with it: the line behind what T3 already held, and the
  // note that it was drawn, come after it, and without them nothing from T3 counts all day —
  // silently, which reads exactly like a working guard. A ship-it typed now still counts.
  const kept: Record<string, unknown> = {}
  Object.defineProperty(kept, 'spentIds', {
    get: () => {
      throw new Error('store is unreadable')
    },
    set: () => {},
  })
  base(on, undefined, kept)
  t3Reads(on, () => ({ exitCode: 0, stdout: `m-2|2026-12-25T11:00:00Z|${JSON.stringify(his('ship it 31'))}` }), AT_LINE, 'm-2')
  await start($)
  await prompt($, 'ship it 31', 'sdk')
  expect((await bash($, MERGE)).deny).toBeUndefined()
})
