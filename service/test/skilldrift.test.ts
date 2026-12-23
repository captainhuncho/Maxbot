import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Each agent's skill shortlist lives twice: in mod/hooks/skills.ts, which the mod equips
// and the server seeds from, and in the "Starting set" line of the agent's brief. This
// fails when one is changed without the other. Researcher and writer have no brief;
// Popo's skills live in POPO.md and are checked by the mod's own tests.
const repo = join(import.meta.dirname, '..', '..')
const read = (file: string) => readFileSync(join(repo, file), 'utf8')
const briefs: Record<string, string> = {
  ted: 'TED.md', pho: 'PHO.md', ama: 'AMA.md', archivist: 'FRED.md', scout: 'FRANK.md',
  finance: 'BEN.md', marketing: 'MIMI.md', support: 'PAUL.md', sales: 'KOJO.md',
  legal: 'LAWYER-K.md', tester: 'SAM.md', designer: 'JESSY.md',
}
const noBrief = ['researcher', 'writer']

// The same line pattern src/identity/seed.ts uses, so this checks what the server loads.
function shortlists(): Record<string, string[]> {
  const lists: Record<string, string[]> = {}
  for (const line of read('mod/hooks/skills.ts').split('\n')) {
    const match = /^ {2}([a-z]+): \[(.*)\],$/.exec(line)
    if (match) lists[match[1]!] = [...match[2]!.matchAll(/'([a-z0-9:_-]+)'/g)].map(m => m[1]!)
  }
  return lists
}

function startingSet(file: string): string[] {
  const lines = read(file).split('\n').filter(l => l.includes('Starting set ('))
  assert.equal(lines.length, 1, `${file} should have exactly one "Starting set (" line`)
  const tail = lines[0]!.slice(lines[0]!.indexOf('Starting set ('))
  return [...tail.matchAll(/`([^`]+)`/g)].map(m => m[1]!)
}

test('every skills.ts shortlist has a brief, or is known to have none', () => {
  const lists = shortlists()
  assert.ok(Object.keys(lists).length >= Object.keys(briefs).length, 'skills.ts parsed no shortlists')
  for (const name of Object.keys(lists)) assert.ok(name in briefs || noBrief.includes(name), `${name} has a shortlist but no brief is mapped`)
  for (const name of Object.keys(briefs)) assert.ok(name in lists, `${briefs[name]} is mapped but skills.ts has no ${name} shortlist`)
})

test("each brief's starting set matches its shortlist in skills.ts, in the same order", () => {
  const lists = shortlists()
  for (const [name, file] of Object.entries(briefs)) assert.deepEqual(startingSet(file), lists[name], `${file} and skills.ts disagree on ${name}`)
})
