import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { identityRepository } from '../src/identity/store.ts'
import { continuityRepository } from '../src/identity/continuity.ts'

function fixture() {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE tasks (id TEXT PRIMARY KEY,body TEXT NOT NULL)')
  const identity = identityRepository(db,Date.now)
  const feed = continuityRepository(db,Date.now)
  function seed(agent: string, text: string) {
    const source = { system: 'owner', reference: 'fixture' }
    const pack = identity.stageIdentity({ version:1,source,records:[{agent,text,id:'memory',kind:'memory',sourceApproval:'unknown',sourceRef:'fixture',provenance:source}] })
    identity.activateIdentity(pack.id)
  }
  function task(id: string, owner: string, status = 'doing') {
    db.prepare('INSERT OR REPLACE INTO tasks VALUES (?,?)').run(id,JSON.stringify({id,owner,status,title:`Task ${id}`,updatedAt:'2026-01-01'}))
  }
  seed('ted','Ted private');seed('sam','Sam private')
  return {db,feed,seed,task}
}

test('feed isolates specialist memory and work; coordinator sees task index but not other memories', () => {
  const f=fixture()
  try {
    f.task('1','sam');f.task('2','pho');f.task('3','sam','done')
    const sam=f.feed.continuityRead('t3','sam')
    assert.equal(sam.agent,'tester');assert.equal(sam.payload?.work.length,1)
    assert.equal(sam.payload?.work[0].id,'1');assert(!JSON.stringify(sam).includes('Ted private'))
    const ted=f.feed.continuityRead('hermes','ted')
    assert.equal(ted.payload?.work.length,2);assert(!JSON.stringify(ted).includes('Sam private'))
    assert.throws(()=>f.feed.continuityRead('t3','unknown'),/No active/)
  } finally {f.db.close()}
})

test('delivery and acknowledgment are separate, revisions change with context/work, stale acknowledgments fail', () => {
  const f=fixture()
  try {
    const a=f.feed.continuityRead('t3','sam')
    assert.equal(f.feed.continuityStatus()[0].current,false)
    assert.throws(()=>f.feed.continuityAck('other','sam',a.revision),/Undelivered/)
    f.feed.continuityAck('t3','sam',a.revision)
    assert.equal(f.feed.continuityStatus()[0].current,true)
    const same=f.feed.continuityRead('t3','sam',a.revision)
    assert.equal(same.changed,false);assert.equal(same.payload,null)
    f.seed('sam','Updated memory')
    assert.equal(f.feed.continuityStatus()[0].current,false)
    assert.throws(()=>f.feed.continuityAck('t3','sam',a.revision),/stale/)
    const b=f.feed.continuityRead('t3','sam',a.revision)
    assert(b.changed);assert.notEqual(b.revision,a.revision)
    f.task('1','sam')
    assert.throws(()=>f.feed.continuityAck('t3','sam',b.revision),/stale/)
    const c=f.feed.continuityRead('t3','sam')
    f.feed.continuityAck('t3','sam',c.revision)
    f.task('1','sam','done')
    const d=f.feed.continuityRead('t3','sam',c.revision)
    assert.equal(d.payload?.work.length,0);assert(d.changed)
  } finally {f.db.close()}
})

test('task lists are bounded and invalid identifiers do not create receipts', () => {
  const f=fixture()
  try {
    for(let i=0;i<205;i++) f.task(String(i),'sam')
    const read=f.feed.continuityRead('t3','sam')
    assert.equal(read.payload?.work.length,200);assert.equal(read.payload?.omittedTasks,5)
    assert.throws(()=>f.feed.continuityRead('../bad','sam'),/Invalid/)
    assert.throws(()=>f.feed.continuityRead('t3','sam','bad'),/Invalid/)
    assert.equal(f.feed.continuityStatus().length,1)
  } finally {f.db.close()}
})
