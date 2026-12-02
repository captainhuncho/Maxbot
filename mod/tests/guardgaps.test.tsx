import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

function base(on: On, list: () => { id: string; type: string }[] = () => []) {
  mock.store(on)
  mock.clock(on)
  let n = 0
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: list() }) as never)
  on('prompt.compose', () => ({ sections: [] }) as never)
  on('agent.spawn', () => ({ model: 'sonnet', agentId: `a${++n}` }))
  on('tool.call', () => ({ result: 'ran' }) as never)
}

const start = ($: Engine) => $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
async function spawn($: Engine, subagentType: string, parentAgentId?: string) {
  const out = (await $.agent.spawn({ prompt: 'Do it', subagentType, ...(parentAgentId ? { parentAgentId } : {}) } as never)) as { agentId: string }
  return out.agentId
}
// The answer to a Bash command: the refusal text, or 'ran'. No agentId means Ted, the main session.
const bash = async ($: Engine, command: string, agentId?: string) =>
  String((await $.tool.call({ tool: 'Bash', command, ...(agentId ? { agentId } : {}) } as never)).deny ?? 'ran')
const tool = async ($: Engine, name: string, agentId?: string, extra: object = {}) =>
  String((await $.tool.call({ tool: name, ...extra, ...(agentId ? { agentId } : {}) } as never)).deny ?? 'ran')

async function expectBlocked($: Engine, commands: string[], agentId?: string) {
  for (const command of commands) expect([command, await bash($, command, agentId)]).toEqual([command, expect.stringContaining('Blocked')])
}
async function expectRuns($: Engine, commands: string[], agentId?: string) {
  for (const command of commands) expect([command, await bash($, command, agentId)]).toEqual([command, 'ran'])
}

// Ted (no agent id), Pho, Sam (tester) and a helper started by Pho: the roles with a real shell.
async function shells($: Engine) {
  const pho = await spawn($, 'chief-of-staff:pho')
  const sam = await spawn($, 'chief-of-staff:tester')
  const helper = await spawn($, 'general-purpose', pho)
  return [undefined, pho, sam, helper]
}

test('force-push to any branch is refused for every role, in every spelling', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'git push --force',
      'git push -f origin feature/x',
      'git push origin feature/x --force',
      'git push --force-with-lease origin feature/x',
      'git push --force-with-lease=feature/x:abc123 origin feature/x',
      'git push --force-if-includes origin feature/x',
      'git push -uf origin feature/x',
      'git push -fu origin feature/x',
      'git push origin +feature/x',
      'git push origin +HEAD:feature/x',
      'git push --mirror',
      // abbreviations git accepts
      'git push --forc origin x',
      'git push --force-w origin x',
      // global options, quoting, case, wrappers and chains
      'git -C "/some/repo" push --force origin x',
      'git -c user.name=x push -f origin x',
      'git push --for"ce" origin x',
      "git push '-f' origin x",
      'git push \\--force origin x',
      'git push --FORCE origin x',
      'GIT push -f origin x',
      '/usr/bin/git push -f origin x',
      'env GIT_TRACE=1 git push -f origin x',
      'sudo git push -f origin x',
      'bash -c "git push -f origin x"',
      `sh -c 'cd /repo && git push --force origin x'`,
      'cd /repo; git push -f origin x',
      'cd /repo && git push -f origin x',
      'true || git push -f origin x',
      'echo hi | xargs git push -f',
      'git add . && git commit -m x && git push -f',
    ], id)
  }
})

test('ordinary pushes and text that mentions force-push still run', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectRuns($, [
      'git push -u origin pho/guard-gaps',
      'git push origin feature/fix-thing',
      'git push --set-upstream origin feature/x',
      'git push --follow-tags origin feature/x',
      'git push --dry-run origin feature/x',
      'git status',
      'git commit -m "docs: git push --force is blocked"',
      `grep -rn "git push --force" docs`,
      'git log --oneline -5',
    ], id)
  }
})

test('--no-verify is refused on git commit, push and the rest, for every role', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'git commit --no-verify -m x',
      'git commit -m x --no-verify',
      'git commit -n -m x',
      'git commit -nm x',
      'git commit -an',
      'git push --no-verify origin feature/x',
      'git merge --no-verify x',
      'git commit --no-ver -m x',
      'git commit --NO-VERIFY -m x',
      'git commit --no-"verify" -m x',
      'git -C /repo commit --no-verify -m x',
      'git -c core.hooksPath=/dev/null commit -m x',
      'git commit -m x -c core.hooksPath=/tmp',
      'env FOO=1 git commit --no-verify',
      'bash -c "git commit --no-verify -m x"',
      'git add . && git commit --no-verify -m x',
      'cd /repo; git push --no-verify',
    ], id)
  }
})

test('normal commits and pushes are not mistaken for --no-verify', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectRuns($, [
      'git commit -m "fix: tidy"',
      'git commit -am "fix: tidy"',
      'git commit --amend --no-edit',
      'git commit -N',
      'git push origin feature/no-verify-docs',
      'git log -n 5',
    ], id)
  }
})

test('deploy commands are refused for every role', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'vercel deploy',
      'vercel deploy --prod',
      'vercel --prod',
      'vercel',
      'vercel --yes',
      'vercel redeploy dpl_123',
      'vercel promote dpl_123',
      'vercel rollback',
      'npx vercel --prod',
      'npx -y vercel deploy',
      'pnpm dlx vercel deploy',
      './node_modules/.bin/vercel deploy',
      'VERCEL_ORG_ID=x vercel deploy --prebuilt',
      'render deploys create srv-123',
      'render deploy srv-123',
      'netlify deploy --prod',
      'wrangler deploy',
      'wrangler publish',
      'npx wrangler pages deploy ./dist',
      'wrangler rollback',
      'fly deploy',
      'flyctl deploy --remote-only',
      'gh workflow run deploy.yml',
      'gh workflow run "Deploy to production"',
      'gh workflow run release.yml --ref main',
      'gh api repos/o/r/actions/workflows/deploy.yml/dispatches -f ref=main',
      'bash -c "vercel deploy --prod"',
      'cd /repo && vercel --prod',
      'cd /repo; netlify deploy',
      'sudo -u deploy fly deploy',
      'VERCEL --PROD'.toLowerCase(),
      'VERCEL DEPLOY',
    ], id)
  }
})

test('read-only hosting commands, text about deploys and other workflows still run', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectRuns($, [
      'vercel ls',
      'vercel logs https://x.vercel.app',
      'vercel inspect dpl_123',
      'vercel --version',
      'vercel whoami',
      'render deploys list srv-123',
      'wrangler whoami',
      'wrangler dev',
      'fly status',
      'netlify status',
      'gh workflow list',
      'gh workflow run ci.yml',
      'gh run list',
      'git commit -m "docs: vercel deploy notes"',
      'gh pr create --title "no vercel deploy here" --body "wrangler deploy"',
      `grep -rn "vercel deploy" docs`,
      'echo "fly deploy"',
    ], id)
  }
})

test("Frank's read-only shell still refuses deploys, and still reads", async ($, on) => {
  const types: Record<string, string> = {}
  base(on, () => Object.entries(types).map(([id, type]) => ({ id, type })))
  await start($)
  const frank = await spawn($, 'chief-of-staff:scout')
  types[frank] = 'chief-of-staff:scout'
  await expectBlocked($, ['vercel deploy --prod', 'fly deploy', 'gh workflow run deploy.yml', 'git push -f origin x', 'rm -rf x'], frank)
  await expectRuns($, ['git log --oneline -5', 'gh run list', 'curl -s https://example.com/health'], frank)
})

test('rm with a recursive flag is refused for every role, in any flag order', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'rm -rf /tmp/x',
      'rm -r /tmp/x',
      'rm -R /tmp/x',
      'rm -fr /tmp/x',
      'rm -Rf /tmp/x',
      'rm -f -r /tmp/x',
      'rm -r -f /tmp/x',
      'rm /tmp/x -rf',
      'rm --recursive /tmp/x',
      'rm --recursive --force /tmp/x',
      'rm -rfv /tmp/x',
      'rm -vrf /tmp/x',
      '/bin/rm -rf /tmp/x',
      '\\rm -rf /tmp/x',
      '"rm" -rf /tmp/x',
      'r""m -rf /tmp/x',
      'command rm -rf /tmp/x',
      'sudo rm -rf /tmp/x',
      'env X=1 rm -rf /tmp/x',
      'cd /repo && rm -rf node_modules',
      'cd /repo; rm -rf node_modules',
      'true || rm -rf x',
      'find . -name x -exec rm -rf {} +',
      'ls | xargs rm -rf',
      'bash -c "rm -rf /tmp/x"',
      `sh -c 'cd /tmp && rm -fr x'`,
    ], id)
  }
})

test('plain rm, git rm and text about rm -rf still run', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectRuns($, [
      'rm /tmp/x.txt',
      'rm -f /tmp/x.txt',
      'rm -i /tmp/x.txt',
      'rmdir /tmp/empty',
      'grep -rn "rm -rf" docs',
      `rg 'rm -r' src`,
      'echo "never run rm -rf"',
      'git commit -m "docs: rm -rf is blocked"',
      'ls -rt',
      'git rm --cached x',
    ], id)
  }
})

test('the new stops also cover the other tools that run commands or code', async ($, on) => {
  base(on)
  await start($)
  for (const [name, field] of [
    ['mcp__terminal__run_in_terminal', 'command'],
    ['mcp__plugin_context-mode_context-mode__ctx_execute', 'code'],
    ['PowerShell', 'command'],
    ['Monitor', 'script'],
  ] as const) {
    for (const text of ['git push --force origin x', 'git commit --no-verify -m x', 'vercel deploy --prod', 'rm -rf /tmp/x']) {
      expect([name, text, await tool($, name, undefined, { [field]: text })]).toEqual([name, text, expect.stringContaining('Blocked')])
    }
  }
})

test('gh auth token is refused for every role', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, ['gh auth token', 'gh auth token --hostname github.com', 'cd /repo && gh auth token', 'echo $(gh auth token)', 'gh secret list'], id)
  }
})

test('remote branch deletion is refused for every role, in every spelling', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'git push origin --delete feature/x',
      'git push --delete origin feature/x',
      'git push origin -d feature/x',
      'git push origin :feature/x',
      'git push origin :pho/old-topic',
      'cd /repo && git push origin --delete feature/x',
    ], id)
  }
})

test('Pho, the researcher and the writer cannot message other agents or sessions, nor can their helpers', async ($, on) => {
  base(on)
  await start($)
  const tools = [
    'SendMessage',
    'mcp__ccd_session_mgmt__send_message',
    'mcp__ccd_session__start_session',
    'mcp__claude-code-remote__send_message',
    'mcp__claude-code-remote__create_session',
    'mcp__f824ea85-b003-47eb-a2d6-cde5052eb9b0__notion-send-message-to-session',
  ]
  for (const type of ['pho', 'researcher', 'writer']) {
    const root = await spawn($, `chief-of-staff:${type}`)
    const helper = await spawn($, 'general-purpose', root)
    const deeper = await spawn($, 'Explore', helper)
    for (const id of [root, helper, deeper]) {
      for (const name of tools) expect([type, name, await tool($, name, id)]).toEqual([type, name, expect.stringContaining('Blocked')])
      // Their report still goes back.
      expect(await tool($, 'SubagentHandback', id)).toBe('ran')
    }
  }
})

test("Ted keeps SendMessage and the session tools; so do agents outside those three roles' lines", async ($, on) => {
  base(on)
  await start($)
  for (const name of ['SendMessage', 'mcp__ccd_session_mgmt__send_message', 'mcp__claude-code-remote__send_message']) {
    expect([name, await tool($, name)]).toEqual([name, 'ran'])
  }
  const other = await spawn($, 'general-purpose')
  expect(await tool($, 'SendMessage', other)).toBe('ran')
})

// ---- Popo's review of PR 61: bypasses written as failing tests first ----

test('a git or rg segment cannot carry a refused program: aliases, pagers, foreach, -x, --pre', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      `git -c alias.x='!rm -rf /d' x`,
      `git -c alias.d='!vercel deploy --prod' d`,
      `git -c core.pager='rm -rf x' log`,
      `git submodule foreach 'rm -rf x'`,
      `git rebase -x 'rm -rf x'`,
      `git rebase --exec 'vercel deploy' main`,
      `git filter-branch --tree-filter 'rm -rf x' HEAD`,
      `git bisect run sh -c 'rm -rf x'`,
      `rg --pre 'rm -rf x' p .`,
      `git -c credential.helper='!rm -rf x' fetch`,
    ], id)
    await expectRuns($, [
      'git commit -m "docs: rm -rf is blocked"',
      'git commit -m "docs: --no-verify is blocked"',
      `git commit -am 'docs: git push --force and vercel deploy are blocked'`,
      'git commit --message "docs: rm -rf is blocked" --no-edit',
      'git commit -F msg.txt',
      'gh pr create --title "rm -rf docs" --body "vercel deploy and wrangler deploy"',
      `git commit -m "$(cat <<'EOF'\nfix: tidy\n\nvercel deploy and rm -rf are blocked\nEOF\n)"`,
      'git rm -r --cached build',
    ], id)
  }
})

test('gh workflow run of a deploy is found wherever gh sits in the segment', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'bash -c "gh workflow run deploy.yml"',
      'sudo gh workflow run deploy.yml',
      'sudo -u deploy gh workflow run deploy.yml',
      'env X=1 gh workflow run deploy.yml',
      'GH_TOKEN=x gh workflow run release.yml',
      'echo deploy.yml | xargs gh workflow run',
      'xargs gh workflow run deploy.yml',
      'gh -R o/r workflow run deploy.yml',
      'command gh workflow run "Deploy prod"',
      'env gh api repos/o/r/actions/workflows/deploy.yml/dispatches -f ref=main',
      'sudo gh api repos/o/r/dispatches -f event_type=deploy',
    ], id)
  }
})

test('git config tricks are refused: aliases, remote and push rewrites, a git user named git', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      `git -c alias.p='push -f' p`,
      `git -c alias.c='commit --no-verify' c`,
      `git -c remote.origin.push='+HEAD' push origin`,
      `git -c push.default=matching push`,
      `git -c include.path=/tmp/x log`,
      `git --config-env=alias.p=ALIASVAR p`,
      `git config alias.pf 'push -f'`,
      `git config --global alias.pf 'push -f'`,
      `git config core.hooksPath /dev/null`,
      `git config remote.origin.push +HEAD`,
      `git config --add include.path /tmp/x`,
      'sudo -u git git push -f origin x',
      'git p -f origin x',
      'git pf origin x --force',
    ], id)
    await expectRuns($, ['git config user.name', 'git config --get core.editor', 'git config --list', 'git -c user.name=x log', 'git lfs ls-files'], id)
  }
})

test('Pho, researcher and writer are refused every session, trigger, schedule and hand-off tool, one by one', async ($, on) => {
  base(on)
  await start($)
  const refused = [
    'mcp__ccd_session__hand_off_to_session',
    'mcp__ccd_session__move_to_cloud',
    'mcp__claude-code-remote__create_trigger',
    'mcp__claude-code-remote__fire_trigger',
    'mcp__claude-code-remote__send_later',
    'mcp__claude-code-remote__update_trigger',
    'mcp__claude-code-remote__delete_trigger',
    'mcp__scheduled-tasks__create_scheduled_task',
    'mcp__scheduled-tasks__run_scheduled_task',
    'mcp__scheduled-tasks__update_scheduled_task',
    'mcp__ccd_session_mgmt__set_session_permission_mode',
    'mcp__ccd_session_mgmt__stop_session',
    'mcp__claude-code-remote__interrupt_session',
    'mcp__claude-code-remote__archive_session',
    'mcp__ccd_session_mgmt__delete_session',
    'mcp__ccd_session_mgmt__send_message',
    'mcp__ccd_sidebar__move_sessions',
    'SendMessage',
  ]
  const allowed = ['mcp__claude-code-remote__list_sessions', 'mcp__ccd_session_mgmt__get_session', 'mcp__scheduled-tasks__list_scheduled_tasks', 'mcp__claude-code-remote__get_trigger', 'SubagentHandback']
  for (const type of ['pho', 'researcher', 'writer']) {
    const root = await spawn($, `chief-of-staff:${type}`)
    const helper = await spawn($, 'general-purpose', root)
    for (const id of [root, helper]) {
      for (const name of refused) expect([type, name, await tool($, name, id)]).toEqual([type, name, expect.stringContaining('Blocked')])
      for (const name of allowed) expect([type, name, await tool($, name, id)]).toEqual([type, name, 'ran'])
    }
  }
})

test('names that only look like a deploy tool run: npm view, which, cd into a folder', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectRuns($, ['npm view vercel', 'which vercel', 'cd docs/vercel', 'cd ./docs/vercel && ls', 'ls docs/netlify', 'npm view wrangler version'], id)
    await expectBlocked($, ['npx vercel', 'pnpm dlx vercel --prod', 'env X=1 vercel', 'sudo vercel', 'pnpm rm -r pkg'], id)
  }
})

// ---- Round 2 of the review ----

test('only plain text in a message flag is left unjudged: substitutions, other flags and other commands are still read', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'git commit -m "$(rm -rf x)"',
      'gh pr create --body "$(vercel deploy --prod)"',
      'git commit -m "$(git push -f origin x)"',
      'git commit -m "`rm -rf x`"',
      'git commit -m "${X:-$(rm -rf x)}"',
      'git commit -m $(rm -rf x)',
      `git commit -m "$(cat <<'EOF'\nfine\nEOF\nrm -rf y\nEOF\n)"`,
      `git commit -m "$(cat <<EOF\n$(rm -rf y)\nEOF\n)"`,
      'git log | xargs -t rm -rf x',
      'git status; xargs -t vercel deploy',
      'xargs -t rm -rf x',
      'git log -b "rm -rf x"',
    ], id)
    await expectRuns($, [
      'git commit -m "docs: rm -rf is blocked"',
      `git commit -m 'docs: $(rm -rf x) is blocked'`,
      `git commit -m "$(cat <<'EOF'\nfix: tidy\n\nvercel deploy and rm -rf are blocked\nEOF\n)"`,
      `gh pr create --title "x" --body "$(cat <<'EOF'\nrm -rf docs\nEOF\n)"`,
      'gh issue comment 3 --body "wrangler deploy"',
    ], id)
  }
})

test('settings given through the environment can not rewrite a git command', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.p GIT_CONFIG_VALUE_0='push -f' git p`,
      `GIT_SSH_COMMAND='rm -rf x' git fetch`,
      'GIT_EXTERNAL_DIFF=/tmp/x git diff',
      'GIT_PAGER=/tmp/x git log',
      'GIT_ASKPASS=/tmp/x git fetch',
      'GIT_EDITOR=/tmp/x git commit',
      'GIT_EXEC_PATH=/tmp/x git status',
      'GIT_DIR=/tmp/x git status',
      'git_config_global=/tmp/x git status',
      'env PAGER=/tmp/x git log',
      'EDITOR=/tmp/x git commit',
    ], id)
  }
})

test('a path after -C is one word only for git, and only when it holds no substitution', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'git -C "$(rm -rf x)" status',
      'ls -C "$(rm -rf x)"',
      'git -C "`rm -rf x`" status',
      'git -C "/Users/x/APP PROJECT/Maxbot" push -f origin x',
      'env -C git rm -rf x',
      'sudo -u git rm -rf x',
    ], id)
    await expectRuns($, ['git -C "/Users/x/APP PROJECT/Maxbot" status', 'git -C "/Users/x/APP PROJECT/Maxbot" log -n 3'], id)
  }
})

test('harmless git settings run; hook, alias, remote, push, include, pager and editor settings do not', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectRuns($, ['git -c core.quotepath=off log', 'git -c color.ui=always diff', 'git -c color.diff=always log -n 3'], id)
    await expectBlocked($, ['git -c core.hooksPath=/x log', 'git -c core.pager=x log', 'git -c core.editor=x commit', 'git -c pager.log=x log', 'git -c core.sshCommand=x fetch', 'git -c include.path=/x log'], id)
  }
})

test('messaging is judged on the tool action, not the server name: chapter marks and widget reads still run', async ($, on) => {
  base(on)
  await start($)
  for (const type of ['pho', 'researcher', 'writer']) {
    const root = await spawn($, `chief-of-staff:${type}`)
    for (const name of ['mcp__ccd_session__mark_chapter', 'mcp__ccd_session__read_widget_context', 'mcp__ccd_session__dismiss_task', 'mcp__ccd_session_mgmt__get_usage', 'SubagentHandback']) {
      expect([type, name, await tool($, name, root)]).toEqual([type, name, 'ran'])
    }
    for (const name of ['mcp__ccd_session__hand_off_to_session', 'mcp__ccd_session__move_to_cloud', 'mcp__ccd_session__start_session', 'mcp__ccd_session_mgmt__send_message']) {
      expect([type, name, await tool($, name, root)]).toEqual([type, name, expect.stringContaining('Blocked')])
    }
  }
})

// ---- Round 3 of the review ----

test('message values: bare words must be plain, process substitutions and early heredoc ends are read, odd text before the flag keeps it judged', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'git commit -m <(rm -rf x)',
      'git commit -F <(vercel deploy --prod)',
      'gh pr create --body <(git push -f origin x)',
      'git commit -m "<(rm -rf x)"',
      'git commit -m ">(rm -rf x)"',
      `git commit -m "$(cat <<-'EOF'\nfine\n\tEOF\nrm -rf y\nEOF\n)"`,
      `git commit -m "$(cat <<'EOF'\nfine\n  EOF\nEOF\nrm -rf y\n)"`,
      'git commit $(rm -rf x) -m "ok"',
      'git commit `rm -rf x` -m "ok"',
    ], id)
    await expectRuns($, [
      'git commit -m docs:-tidy',
      'git commit -m fix_typo',
      `git commit -m "$(cat <<'EOF'\nfix: tidy\nrm -rf is blocked\nEOF\n)"`,
      `git commit -m "$(cat <<"EOF"\nfix: tidy\nEOF\n)"`,
    ], id)
  }
})

test('environment assignments that change git, home or editor settings are refused; trace, prompt, author and committer ones run', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'GIT_CEILING_DIRECTORIES=/x git status',
      'GIT_WORK_TREE=/x git status',
      'GIT_INDEX_FILE=/x git status',
      'GIT_TEMPLATE_DIR=/x git init',
      'GIT_PROXY_COMMAND=/x git fetch',
      'VISUAL=/x git commit',
      'HOME=/tmp/x git status',
      'XDG_CONFIG_HOME=/tmp/x git status',
      'env HOME=/tmp/x git log',
    ], id)
    await expectRuns($, [
      'GIT_TRACE=1 git status',
      'GIT_TRACE2_EVENT=1 git status',
      'GIT_TERMINAL_PROMPT=0 git fetch',
      'GIT_AUTHOR_NAME=x GIT_AUTHOR_EMAIL=x@y.z git commit -m x',
      'GIT_COMMITTER_NAME=x git commit -m x',
    ], id)
  }
})

test('a git word is a name only after sudo, doas, su, env or git flags; other wrappers still run it', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, ['parallel -u git push -f ::: x', 'xargs -u git push --force', 'doas -u git rm -rf x', 'sudo -u git rm -rf x', 'env -C git rm -rf x', 'su -g git -c "rm -rf x"'], id)
  }
})

test('session, remote-control, environment and transcript tools are refused for the three helper roles; reads still run', async ($, on) => {
  base(on)
  await start($)
  for (const type of ['pho', 'researcher', 'writer']) {
    const root = await spawn($, `chief-of-staff:${type}`)
    for (const name of [
      'mcp__ccd_session_mgmt__set_remote_control',
      'mcp__claude-code-remote__create_environment',
      'mcp__claude-code-remote__update_environment',
      'mcp__claude-code-remote__switch_environment',
      'mcp__ccd_session_mgmt__export_transcript',
    ]) {
      expect([type, name, await tool($, name, root)]).toEqual([type, name, expect.stringContaining('Blocked')])
    }
    for (const name of ['mcp__claude-code-remote__get_environment', 'mcp__claude-code-remote__list_environments']) {
      expect([type, name, await tool($, name, root)]).toEqual([type, name, 'ran'])
    }
  }
})

test('gh api writes to git refs, contents and branches are refused', async ($, on) => {
  base(on)
  await start($)
  for (const id of await shells($)) {
    await expectBlocked($, [
      'gh api -X PATCH repos/o/r/git/refs/heads/main -f sha=abc -F force=true',
      'gh api --method PATCH repos/o/r/git/refs/heads/x -f sha=abc',
      'gh api --method=DELETE repos/o/r/git/refs/heads/x',
      'gh api -X DELETE repos/o/r/git/refs/tags/v1',
      'gh api -XPUT repos/o/r/contents/README.md -f message=x',
      'gh api -X put repos/o/r/contents/a.txt',
      'gh api -X DELETE repos/o/r/branches/x/protection',
      'gh api -X PUT repos/o/r/branches/main/protection',
      'sudo gh api -X DELETE repos/o/r/git/refs/heads/x',
    ], id)
    await expectRuns($, ['gh api repos/o/r/git/refs/heads/main', 'gh api repos/o/r/contents/README.md', 'gh api repos/o/r/branches', 'gh api -X GET repos/o/r/branches'], id)
  }
})
