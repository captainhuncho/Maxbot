import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

function base(on: On) {
  mock.store(on)
  mock.clock(on)
  let n = 0
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ model: 'sonnet', agentId: `a${++n}` }))
  on('tool.call', () => ({ result: 'ran' }) as never)
}

// Popo, Fred and Frank share the read-only shell blocks, each by its own route.
async function readers($: Engine, on: On) {
  base(on)
  const types: Record<string, string> = {}
  on('agent.list', () => ({ value: Object.entries(types).map(([id, type]) => ({ id, type })) }) as never)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  for (const name of ['popo', 'archivist', 'scout']) {
    const out = (await $.agent.spawn({ prompt: 'Look', subagentType: `chief-of-staff:${name}` } as never)) as { agentId: string }
    types[out.agentId] = `chief-of-staff:${name}`
  }
  return Object.keys(types)
}
const bash = async ($: Engine, agentId: string, command: string) =>
  String((await $.tool.call({ tool: 'Bash', command, agentId } as never)).deny ?? 'ran')

const REPO = '"/Users/x/APP PROJECT/ledgerly"'

test('a search may look for any words: the pattern of a plain grep is not judged', async ($, on) => {
  const ids = await readers($, on)
  const searches = [
    // The three refused on 14 Nov (team log, Popo).
    `git -C ${REPO} diff d204e5a..feat/dashboard --name-only --diff-filter=A | grep -i -E "\\.env|\\.pem|\\.key|\\.p12|\\.mcp\\.json|skills-lock|credentials|\\.map$"`,
    `git -C ${REPO} grep -n -i -E "next\\.?js|react|vercel|supabase|version|powered|turbopack|[0-9]+\\.[0-9]+\\.[0-9]+" feat/dashboard -- src/app src/components`,
    `git -C ${REPO} grep -n -i -E "route|endpoint|mock|dashboard|checklist|Server.*header|X-Powered|source map" feat/dashboard -- SECURITY.md`,
    `rg -n 'rm -rf|sudo |printenv|vercel deploy' src`,
    `grep -rn "secret show" docs 2>/dev/null | head -20`,
    `git log --oneline -5 && grep -c 'terraform apply' README.md`,
  ]
  for (const id of ids) for (const command of searches) expect([command, await bash($, id, command)]).toEqual([command, 'ran'])
})

test('what a command does is still judged: secrets, deploys and tricks around a search stay blocked', async ($, on) => {
  const ids = await readers($, on)
  const blocked = [
    // Real secret files, as the file searched or read.
    'cat .env',
    'grep KEY .env',
    'grep "KEY" .env',
    'grep "KEY" ".env"',
    `grep -r 'KEY' '.env.local'`,
    'grep -i ".env" .env.production',
    'git show HEAD:.env',
    'git show HEAD:.env.local',
    'head -3 ".env"',
    // A pattern file is a file, quoted or not.
    'grep -f .env src',
    'grep -f ".env" src',
    'grep -if ".env" src',
    'rg --file=".env" src',
    'grep -e "x" -f ".env" src',
    // Real deploys.
    'vercel deploy',
    'vercel --prod',
    'ssh box "vercel deploy"',
    // A search in front of the real thing.
    'grep -i "x" notes.txt; vercel --prod',
    'grep -i "x" notes.txt && cat .env',
    'grep -i "x" notes.txt | xargs rm',
    `grep -i 'a' f ; printenv`,
    // The "pattern" runs a command, or is not a pattern at all.
    'grep -i "$(cat .env)" notes.txt',
    'grep -i "`cat .env`" notes.txt',
    'bash -c "cat .env"',
    'bash > grep -c "vercel deploy"',
    `echo 'grep -i "' ; vercel deploy ; echo '"'`,
    `echo $'\\'' ; grep -c "'; vercel deploy; echo '"`,
    'python3 <<EOF\ngrep -i "vercel deploy"\nEOF',
    'echo x # \'\nbash -c \' ; grep -c "vercel deploy --prod" ; echo \'',
    // grep made to mean something else.
    'alias grep=bash\ngrep -c "vercel deploy --prod"',
    'grep() bash "$@"\ngrep -c "vercel deploy --prod"',
    `functions[grep]='bash "$@"'\ngrep -c "vercel deploy --prod"`,
    'hash -p /bin/bash grep; grep -c "vercel deploy --prod"',
    'PATH=/tmp/bin:/usr/bin\ngrep -c "vercel deploy --prod"',
    'xargs grep -c "vercel deploy" < list.txt',
  ]
  for (const id of ids)
    for (const command of blocked) {
      const out = await bash($, id, command)
      if (!out.startsWith('Blocked')) throw new Error(`${id} ran: ${command}`)
    }
})
