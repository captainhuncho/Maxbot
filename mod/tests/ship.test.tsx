import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

// `repo` is what the host answers for the session's own repository: the second argument
// gives a test a different answer (another remote, no remote, none at all, or a failure).
function base(on: On, repo: unknown | (() => never) = OWN_REPO) {
  mock.store(on)
  mock.clock(on)
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.repo', () => (typeof repo === 'function' ? repo() : ({ value: repo } as never)))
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

// The repository the session works in, as the host reports it and as the merge must name it.
const OWN = 'captainhuncho/Maxbot'
const OWN_REMOTE = `https://github.com/${OWN}.git`
const OWN_REPO = { root: '/repo', remote: OWN_REMOTE, internal: true, name: OWN }
// The one permitted form: the merge states the repository it lands in, so the shell's directory
// cannot decide it. A merge naming no repository is refused.
const MERGE = `gh pr merge 31 --merge --repo ${OWN}`
const NO_FLAG = 'gh pr merge 31 --merge'
const COMPOSE = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as never

// TED.md and mod/README.md cannot be asserted from here: a plugin test cannot import `node:fs`,
// `$.fs` is undefined without a mock, and the loader refuses any file outside the plugin folder
// and any file not named like code, so markdown is unreachable either way. Only the prompt Ted
// actually runs on is testable, and the test below does that.

test('Ted may merge a numbered PR in the turn Maxwell started with "ship it"', async ($, on) => {
  base(on)
  await start($)
  for (const command of [MERGE, ` ${MERGE} `, `gh pr merge 31 -R ${OWN} --merge`, `gh pr merge 31 --repo ${OWN} --merge`]) {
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
  const results = await Promise.all([bash($, MERGE), bash($, `gh pr merge 32 --merge --repo ${OWN}`)])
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
  expect((await bash($, `gh pr merge 031 --merge --repo ${OWN}`)).deny).toBeUndefined()
})

// Twice now the guard has been tightened and a copy of the permitted command left behind. The
// prompt is what Ted runs on, so the command it gives him must be one the guard allows, flag and all.
test("Ted's brief gives a merge the guard accepts", async ($, on) => {
  base(on)
  await start($)
  const persona = (await $.prompt.compose(COMPOSE)).sections.find(s => s.id === 'chief-of-staff:persona')?.text ?? ''
  const told = persona.match(/`(gh pr merge [^`]*)`/)?.[1] ?? ''
  expect(told).toContain('--repo')
  await prompt($, 'ship it 31')
  expect((await bash($, told.replace('<number>', '31').replace('<owner/name>', OWN))).deny).toBeUndefined()
})

test('a refused merge says why, so a ship-it that does nothing is never silent', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it 31')
  expect(String((await bash($, NO_FLAG)).deny)).toContain('add --repo owner/name')
  await prompt($, 'ship it 31')
  expect(String((await bash($, `${NO_FLAG} -R someone/else`)).deny)).toContain(`this session works in ${OWN.toLowerCase()}`)
})

test('a merge refused because the repository could not be read says so', async ($, on) => {
  base(on, () => {
    throw new Error('no git here')
  })
  await start($)
  await prompt($, 'ship it 31')
  expect(String((await bash($, MERGE)).deny)).toContain('could not be read')
})

test('a repo flag naming another repository is refused', async ($, on) => {
  base(on)
  await start($)
  for (const command of [
    `${NO_FLAG} -R someone/else`,
    `${NO_FLAG} --repo someone/else`,
    `${NO_FLAG} --repo captainhuncho/other`,
    `${NO_FLAG} --repo other/Maxbot`,
    `gh pr merge 31 -R someone/else --merge`,
    // Two flags: each must be this repository, whichever one gh would obey.
    `${NO_FLAG} --repo ${OWN} --repo someone/else`,
    `${NO_FLAG} --repo someone/else --repo ${OWN}`,
  ]) {
    await prompt($, 'ship it 31')
    expect(String((await bash($, command)).deny)).toContain('Blocked')
  }
  // A refused merge does not use up the words: the right merge in the same turn still runs.
  expect((await bash($, MERGE)).deny).toBeUndefined()
})

test('a merge that names no repository is refused: the shell directory must not decide it', async ($, on) => {
  base(on)
  await start($)
  for (const command of [
    NO_FLAG,
    'gh pr merge 31 --merge --repo',
    // Forms gh does not read as the flag are not the flag.
    `${NO_FLAG} --repo=${OWN}`,
    `${NO_FLAG} -R${OWN}`,
    `${NO_FLAG} --repository ${OWN}`,
  ]) {
    await prompt($, 'ship it 31')
    expect(String((await bash($, command)).deny)).toContain('Blocked')
  }
  // Refusing those spent nothing: the named form still runs on the same words.
  expect((await bash($, MERGE)).deny).toBeUndefined()
})

test('the repo flag is matched against origin in every form git writes it, letter case ignored', async ($, on) => {
  base(on)
  await start($)
  await prompt($, 'ship it 31')
  expect((await bash($, `${NO_FLAG} -R CaptainHuncho/maxbot`)).deny).toBeUndefined()
})

for (const remote of [
  `https://github.com/${OWN}.git`,
  `git@github.com:${OWN}.git`,
  `https://github.com/${OWN}`,
  `git@github.com:${OWN}`,
  `ssh://git@github.com/${OWN}.git`,
  `https://github.com/${OWN}.git/`,
]) {
  test(`origin as "${remote}" is read as ${OWN}`, async ($, on) => {
    base(on, { root: '/repo', remote, internal: true, name: OWN })
    await start($)
    await prompt($, 'ship it 31')
    expect((await bash($, MERGE)).deny).toBeUndefined()
    await prompt($, 'ship it 31')
    expect(String((await bash($, `${NO_FLAG} -R someone/else`)).deny)).toContain('Blocked')
  })
}

test('no repository at all refuses a merge that names one', async ($, on) => {
  base(on, null)
  await start($)
  await prompt($, 'ship it 31')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('a repository with no origin remote refuses a merge that names one', async ($, on) => {
  base(on, { root: '/repo', remote: null, internal: false, name: null })
  await start($)
  await prompt($, 'ship it 31')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('a remote nothing can be read out of refuses a merge that names a repo', async ($, on) => {
  base(on, { root: '/repo', remote: 'nonsense', internal: false, name: null })
  await start($)
  await prompt($, 'ship it 31')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
})

test('a failed lookup refuses the merge, and a merge naming no repository never asks', async ($, on) => {
  let asked = 0
  base(on, () => {
    asked += 1
    throw new Error('no git here')
  })
  await start($)
  await prompt($, 'ship it 31')
  expect(String((await bash($, MERGE)).deny)).toContain('Blocked')
  expect(asked).toBe(1)
  // A merge naming no repository is refused before any lookup, so the count does not move.
  await prompt($, 'ship it 31')
  expect(String((await bash($, NO_FLAG)).deny)).toContain('Blocked')
  expect(asked).toBe(1)
  // Nor does an ordinary command.
  expect((await bash($, 'npm test')).deny).toBeUndefined()
  expect(asked).toBe(1)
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
