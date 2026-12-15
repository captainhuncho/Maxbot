import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, symlinkSync, linkSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createStore } from '../src/core/store.ts'
import { normalizeBundle } from '../src/identity/store.ts'
const script = resolve('scripts/export-hermes.py')
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'maxbot-owner-export-')); const home = join(root, 'home'); mkdirSync(home)
  const put = (path: string, text: string) => { const full = join(home, path); mkdirSync(resolve(full, '..'), { recursive: true }); writeFileSync(full, text) }
  const run = (extra: string[] = [], output = join(root, 'export')) => spawnSync('/usr/bin/python3', ['-I', script, '--home', home, '--agent', 'ted', '--output', output, ...extra], { encoding: 'utf8' })
  const report = () => JSON.parse(readFileSync(join(root, 'export/report.json'), 'utf8'))
  const bundles = () => readdirSync(join(root, 'export')).filter(x => /^bundle-.*\.json$/.test(x)).map(x => JSON.parse(readFileSync(join(root, 'export', x), 'utf8')))
  return { root, home, put, run, report, bundles, clean: () => rmSync(root, { recursive: true, force: true }) }
}

test('owner exporter preserves sources and emits importable private bundles without activating data', () => {
  const f = fixture()
  try {
    f.put('SOUL.md', 'Ted coordinates the team.'); f.put('memories/MEMORY.md', 'Owner prefers evidence.'); f.put('memories/USER.md', 'Owner profile.')
    f.put('skills/research/SKILL.md', 'Check sources.'); f.put('skills/research/references/guide.md', 'Supporting method.')
    f.put('skills/research/run.py', 'Never execute or export this script')
    f.put('config.yaml', 'Do not read configuration'); f.put('.env', 'Do not read environment')
    const result = f.run(); assert.equal(result.status, 0, result.stderr); assert(!result.stdout.includes('Owner prefers evidence'))
    assert.equal(readFileSync(join(f.home, 'memories/MEMORY.md'), 'utf8'), 'Owner prefers evidence.')
    assert.equal(statSync(join(f.root, 'export')).mode & 0o777, 0o700)
    assert.equal(statSync(join(f.root, 'export/bundle-001.json')).mode & 0o777, 0o600)
    const bundle = normalizeBundle(f.bundles()[0]); assert.equal(bundle.records.length, 5)
    assert(bundle.records.every(r => r.sourceApproval === 'unknown' && r.provenance.system === 'hermes'))
    assert(!JSON.stringify(bundle).includes('Never execute')); assert(!JSON.stringify(bundle).includes('configuration'))
    const store = createStore(join(f.root, 'state'))
    const staged = store.stageIdentity(bundle); assert.equal(store.identityContext('ted').records.length, 0)
    store.activateIdentity(staged.id); assert.equal(store.identityContext('ted').records.length, 5); store.close()
  } finally { f.clean() }
})

test('credential indicators, linked files and invalid text are skipped without leaking contents', () => {
  const f = fixture()
  try {
    f.put('SOUL.md', 'Safe role'); f.put('memories/MEMORY.md', 'api_key=' + 'sk-' + 'x'.repeat(40))
    f.put('skills/a/SKILL.md', 'Safe skill'); f.put('skills/a/secrets.md', 'Never export this')
    f.put('skills/a/binary.md', 'a\u0000b')
    f.put('skills/a/original.md', 'Hardlinked content'); linkSync(join(f.home, 'skills/a/original.md'), join(f.home, 'skills/a/hardlink.md'))
    const outside = join(f.root, 'outside.md'); writeFileSync(outside, 'Outside private data')
    symlinkSync(outside, join(f.home, 'skills/a/linked.md'))
    const result = f.run(); assert.equal(result.status, 0)
    const exported = JSON.stringify(f.bundles()); assert(!exported.includes('sk-')); assert(!exported.includes('Outside private data')); assert(!exported.includes('Hardlinked content'))
    const report = f.report(); assert(report.files.some((x: { reason?: string }) => x.reason === 'possible-secret-content'))
    assert(!JSON.stringify(report).includes('sk-')); assert(!result.stdout.includes('sk-'))
  } finally { f.clean() }
})

test('profiles need explicit identity mapping and cannot follow links outside the chosen home', () => {
  const f = fixture()
  try {
    f.put('SOUL.md', 'Ted'); f.put('profiles/work/SOUL.md', 'Sam tests'); f.put('profiles/work/memories/MEMORY.md', 'Sam private memory')
    assert.equal(f.run().status, 0); assert.deepEqual(f.report().availableProfiles, ['work'])
    assert(!JSON.stringify(f.bundles()).includes('Sam private memory'))
    const output = join(f.root, 'mapped'); assert.equal(f.run(['--profile', 'work=sam'], output).status, 0)
    const mapped = normalizeBundle(JSON.parse(readFileSync(join(output, 'bundle-001.json'), 'utf8')))
    assert(mapped.records.some(r => r.agent === 'tester' && r.text === 'Sam private memory'))
    assert(!mapped.records.some(r => r.agent === 'ted' && r.text === 'Sam private memory'))
    symlinkSync(f.root, join(f.home, 'profiles/linked'))
    assert.equal(f.run(['--profile', 'linked=pho'], join(f.root, 'invalid')).status, 1)
    assert.equal(f.run(['--profile', '../outside=pho'], join(f.root, 'traversal')).status, 1)
  } finally { f.clean() }
})

test('large and Unicode documents split losslessly into importer-sized records and bundles', () => {
  const f = fixture()
  try {
    const original = '😀'.repeat(20000) + ' end'
    f.put('memories/MEMORY.md', original)
    for (let i = 0; i < 10; i++) f.put(`skills/skill-${i}/SKILL.md`, 'procedure '.repeat(10000))
    assert.equal(f.run().status, 0)
    const bundles = f.bundles().map(normalizeBundle); assert(bundles.length > 1)
    const memories = bundles.flatMap(b => b.records).filter(r => r.kind === 'memory').sort((a, b) => a.id.localeCompare(b.id))
    assert.equal(memories.map(r => r.text).join(''), original)
    assert(bundles.every(b => b.records.length <= 500 && Buffer.byteLength(JSON.stringify(b)) < 1_000_000))
    assert(bundles.flatMap(b => b.records).every(r => r.text.length <= 24000))
  } finally { f.clean() }
})

test('empty exports report gaps, outputs never overwrite or write into the source', () => {
  const f = fixture()
  try {
    assert.equal(f.run([], join(f.home, 'inside')).status, 1)
    assert.equal(f.run().status, 2); assert.equal(f.report().records, 0)
    const original = readFileSync(join(f.root, 'export/report.json'), 'utf8')
    assert.equal(f.run().status, 1); assert.equal(readFileSync(join(f.root, 'export/report.json'), 'utf8'), original)
  } finally { f.clean() }
})


test('document budget preserves a clearly reported partial export', () => {
  const f = fixture()
  try {
    for (let i = 0; i < 70; i++) f.put(`skills/large-${i}/SKILL.md`, 'A'.repeat(230000))
    const result = f.run(); assert.equal(result.status, 0)
    assert.match(result.stdout, /PARTIAL SELECTION/)
    assert(f.report().selectionLimits.some((x: { reason: string }) => x.reason === 'document-byte-limit'))
    assert(f.bundles().flatMap(b => normalizeBundle(b).records).length > 0)
    assert.equal(statSync(join(f.home, 'skills/large-0/SKILL.md')).size, 230000)
  } finally { f.clean() }
})

test('owner diagnostics identify validation failures without printing paths or source contents', () => {
  const f = fixture()
  try {
    const missing = spawnSync('/usr/bin/python3', ['-I', script, '--home', join(f.root, 'missing-private-path'), '--agent', 'ted', '--output', join(f.root, 'export')], { encoding: 'utf8' })
    assert.equal(missing.status, 1); assert.match(missing.stderr, /home does not exist/)
    assert(!missing.stderr.includes('missing-private-path'))
    const linked = join(f.root, 'linked'); symlinkSync(f.home, linked)
    const linkResult = spawnSync('/usr/bin/python3', ['-I', script, '--home', linked, '--agent', 'ted', '--output', join(f.root, 'export')], { encoding: 'utf8' })
    assert.match(linkResult.stderr, /home is a symlink/)
    const absentParent = f.run([], join(f.root, 'private-parent', 'export'))
    assert.match(absentParent.stderr, /ENOENT/); assert(!absentParent.stderr.includes('private-parent'))
    f.run(); const existing = f.run(); assert.match(existing.stderr, /Output already exists/)
    assert(!existing.stderr.includes('Traceback'))
  } finally { f.clean() }
})


test('oversized skill trees retain roles and memory; owner can skip or batch skills', () => {
  const f = fixture()
  try {
    f.put('SOUL.md', 'Ted role'); f.put('memories/MEMORY.md', 'Ted memory')
    f.put('skills/large/SKILL.md', 'Large skill main document')
    for (let i = 0; i < 4002; i++) f.put(`skills/large/asset-${i}.txt`, 'Ignored asset')
    f.put('skills/small/SKILL.md', 'Small skill')
    assert.equal(f.run().status, 0)
    assert(f.report().selectionLimits.some((x: { reason: string }) => x.reason === 'skill-scan-limit'))
    const records = f.bundles().flatMap(b => normalizeBundle(b).records)
    assert(records.some(r => r.text === 'Ted memory')); assert(records.some(r => r.text === 'Large skill main document'))
    const only = join(f.root, 'only'); assert.equal(f.run(['--skip-skills'], only).status, 0)
    const onlyBundle = normalizeBundle(JSON.parse(readFileSync(join(only, 'bundle-001.json'), 'utf8')))
    assert.equal(onlyBundle.records.length, 2); assert(!onlyBundle.records.some(r => r.kind === 'skill'))
    const small = join(f.root, 'small'); assert.equal(f.run(['--skill-dir', 'small'], small).status, 0)
    const smallBundle = normalizeBundle(JSON.parse(readFileSync(join(small, 'bundle-001.json'), 'utf8')))
    assert(smallBundle.records.some(r => r.text === 'Small skill')); assert(!smallBundle.records.some(r => r.text === 'Large skill main document'))
    assert.equal(f.run(['--skill-dir', '../outside'], join(f.root, 'bad')).status, 1)
  } finally { f.clean() }
})
