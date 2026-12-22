import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { identityRepository } from '../src/identity/store.ts'
import { identityHandoff } from '../src/identity/context.ts'

test('handoff reads current activation, isolates agents, and has a content revision independent of export time', () => {
  const db = new DatabaseSync(':memory:')
  const store = identityRepository(db, () => 0)
  const source = { system: 'owner' as const, reference: 'Fixture' }
  const record = (agent: string, text: string) => ({ agent, text, id: 'status', kind: 'memory' as const, sourceRef: 'fixture', sourceApproval: 'unknown' as const, provenance: source })
  try {
    assert.throws(() => identityHandoff(store, 'sam'), /No active context/)
    const first = store.stageIdentity({ version: 1, source, records: [record('sam', 'First'), record('ted', 'Ted private')] })
    store.activateIdentity(first.id)
    const a = identityHandoff(store, 'sam', () => 0)
    const b = identityHandoff(store, 'tester', () => 1000)
    assert.equal(a.revision, b.revision)
    assert.notEqual(a.generatedAt, b.generatedAt)
    assert(!JSON.stringify(a).includes('Ted private'))
    const next = store.stageIdentity({ version: 1, source, records: [record('sam', 'Updated')] })
    assert.equal(identityHandoff(store, 'sam').revision, a.revision)
    store.activateIdentity(next.id)
    const c = identityHandoff(store, 'sam')
    assert.notEqual(c.revision, a.revision)
    assert.equal(c.context.records[0].text, 'Updated')
    assert.match(c.usage, /does not prove/)
  } finally { db.close() }
})
