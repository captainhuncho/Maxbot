import { execFileSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import type { IdentityBundle, IdentityRecord } from './store.js'

/** Only fixed, committed repository files; no Hermes home, credentials or executable skill loading. */
export function repositoryIdentity(repo: string): IdentityBundle {
  const cwd = realpathSync(repo)
  const git = (...args: string[]) => execFileSync('/usr/bin/git', args, { cwd, encoding: 'utf8', maxBuffer: 1_000_000, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_NO_REPLACE_OBJECTS: '1', GIT_TERMINAL_PROMPT: '0' } })
  const base = git('rev-parse', '--verify', 'HEAD^{commit}').trim()
  const source = { system: 'repository' as const, reference: `Maxbot git ${base}` }
  const roles: Record<string, string> = { ted: 'TED.md', pho: 'PHO.md', ama: 'AMA.md', archivist: 'FRED.md', scout: 'FRANK.md', popo: 'POPO.md', finance: 'BEN.md', marketing: 'MIMI.md', support: 'PAUL.md', sales: 'KOJO.md', legal: 'LAWYER-K.md', tester: 'SAM.md', designer: 'JESSY.md' }
  const records: IdentityRecord[] = Object.entries(roles).map(([agent, path]) => ({ id: 'role-brief', agent, kind: 'role', text: git('show', `${base}:${path}`), sourceRef: `${base}:${path}`, sourceApproval: 'unknown', provenance: source }))
  const skillSource = git('show', `${base}:mod/hooks/skills.ts`)
  for (const line of skillSource.split('\n')) {
    const match = /^ {2}([a-z]+): \[(.*)\],$/.exec(line)
    if (!match) continue
    for (const skill of match[2].matchAll(/'([a-z0-9:_-]+)'/g)) records.push({ id: skill[1], agent: match[1], kind: 'skill-reference', text: `Skill reference: ${skill[1]}. Procedure content has not been imported; availability and host compatibility are unverified.`, sourceRef: `${base}:mod/hooks/skills.ts`, sourceApproval: 'unknown', provenance: source })
  }
  return { version: 1, source, records }
}
