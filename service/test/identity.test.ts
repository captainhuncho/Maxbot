import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStore } from '../src/core/store.ts'
import { normalizeBundle, type IdentityBundle, type IdentityRecord } from '../src/identity/store.ts'
import { repositoryIdentity } from '../src/identity/seed.ts'
import { runWorkflow } from '../src/core/team.ts'
const origin = { system: 'hermes' as const, reference: 'Owner-provided synthetic export fixture; no live Hermes access' }
const entry = (agent: string, kind: IdentityRecord['kind'], id: string, text: string, sourceApproval: IdentityRecord['sourceApproval'] = 'unknown'): IdentityRecord => ({ agent, kind, id, text, sourceApproval, sourceRef: `fixture/${id}`, provenance: origin })
const bundle = (records: IdentityRecord[]): IdentityBundle => ({ version: 1, source: origin, records })
function setup() { const dir = mkdtempSync(join(tmpdir(), 'maxbot-identity-')); return { dir, store: createStore(dir) } }

test('import is inert; activation isolates agents and excludes pending/rejected/unverified lessons', () => {
  const { dir, store } = setup()
  try {
    const staged = store.stageIdentity(bundle([entry('Sam','role','brief','Test honestly'),entry('sam','memory','private','Tester private context'),entry('ted','memory','private','Ted private context'),entry('sam','lesson','pending','Never activate me','pending'),entry('sam','lesson','unknown','Do not trust source approval'),entry('sam','lesson','approved','Cite evidence','approved'),entry('sam','skill','method','Check requirements first'),entry('sam','memory','rejected','Rejected fact','rejected')]))
    assert.equal(store.identityContext('sam').records.length, 0)
    const result = store.activateIdentity(staged.id); assert.equal(result.loaded, 5); assert.equal(result.skipped, 3)
    const context = store.identityContext('tester'); assert.equal(context.records.length,4)
    assert(!JSON.stringify(context).includes('Ted private context'))
    assert(!JSON.stringify(context).includes('Never activate me'))
    assert.match(context.notice, /not permission/)
    assert.equal(store.identityContext('Sam').agent,'tester')
  } finally { store.close(); rmSync(dir,{recursive:true,force:true}) }
})

test('checksums, schema validation and conflict preview protect exact imports', () => {
  const {dir,store}=setup()
  try {
    const first=bundle([entry('Ted','role','brief','Original')]);const staged=store.stageIdentity(first)
    assert.equal(store.stageIdentity(JSON.parse(JSON.stringify(first))).id,staged.id)
    assert.equal(store.identityInventory().packages.length,1)
    assert.throws(()=>store.stageIdentity({...first,execute:'a command'}),/Invalid/)
    assert.throws(()=>store.stageIdentity(bundle([entry('Sam','memory','x','A'),entry('tester','memory','x','B')])),/duplicate/)
    assert.throws(()=>store.stageIdentity(bundle([entry('ted','memory','huge','x'.repeat(24001))])),/Invalid/)
    assert.throws(()=>store.activateIdentity('missing'),/not found/)
    store.activateIdentity(staged.id)
    const changed=store.stageIdentity(bundle([entry('ted','role','brief','Revised')]))
    assert.equal(changed.records[0].action,'replace');assert.equal(store.identityContext('ted').records[0].text,'Original')
    store.activateIdentity(changed.id);assert.equal(store.identityContext('ted').records[0].text,'Revised')
    assert.equal(store.identityPackage(staged.id).records[0].text,'Original')
    store.activateIdentity(staged.id);assert.equal(store.identityContext('ted').records[0].text,'Original')
  }finally{store.close();rmSync(dir,{recursive:true,force:true})}
})

test('export restores roles memory and skills on a new independent store after restart', () => {
  const a=setup();const b=setup()
  try {
    const original=bundle([entry('ted','role','brief','Chief of staff'),entry('ted','memory','preference','Concise evidence'),entry('pho','skill','method','Read then test'),entry('pho','skill-reference','unavailable','Reference only')])
    a.store.activateIdentity(a.store.stageIdentity(original).id)
    const exported=a.store.exportIdentity();a.store.close()
    b.store.activateIdentity(b.store.stageIdentity(exported).id)
    const restarted=createStore(b.dir)
    assert.deepEqual(restarted.exportIdentity().records,normalizeBundle(original).records)
    assert.equal(restarted.identityContext('builder').records.length,2)
    assert.equal(restarted.exportIdentity().records[0].provenance.system,'hermes')
    restarted.close()
  }finally{b.store.close();rmSync(a.dir,{recursive:true,force:true});rmSync(b.dir,{recursive:true,force:true})}
})

test('context is bounded and reports omitted records without cross-agent leakage', () => {
  const {dir,store}=setup()
  try {
    store.activateIdentity(store.stageIdentity(bundle([entry('ted','role','brief','x'.repeat(20000)),entry('ted','memory','large','y'.repeat(20000)),entry('pho','memory','private','Never share')])).id)
    const context=store.identityContext('ted');assert.equal(context.omittedRecords,1);assert(JSON.stringify(context).length<33000)
    assert(!JSON.stringify(context).includes('Never share'))
  }finally{store.close();rmSync(dir,{recursive:true,force:true})}
})

test('restored worker context reaches real workflow stages without expanding tools', async () => {
  const {dir,store}=setup()
  try {
    store.activateIdentity(store.stageIdentity(bundle(['planner','writer','reviewer'].map(role=>entry(role,'memory','fact',`${role} retained memory`)))).id)
    const w=store.createWorkflow('Portable trial','Supplied facts',['Use facts']);const observed:string[]=[]
    const result=await runWorkflow(store,w.id,async role=>({providerName:'offline-fixture',model:'fixture',provider:{start(session){
      const input=JSON.parse(session.input);assert.equal(input.agentContext.records[0].text,`${role} retained memory`)
      assert.deepEqual(session.tools.map(t=>t.name),['submit_handoff']);observed.push(role);let sent=false
      return{next:async()=>{if(sent)return{status:'complete',text:'Done',calls:[]};sent=true;return{status:'tools',text:'',calls:[{id:'handoff',name:'submit_handoff',input:role==='reviewer'?{artifactId:input.draft.id,verdict:'pass',checks:[{criterion:0,passed:true,evidence:'Facts stated'}]}:{content:'Supplied facts'}}]}}}
    }}}))
    assert.deepEqual(observed,['planner','writer','reviewer']);assert.equal(result.state,'awaiting_owner')
  }finally{store.close();rmSync(dir,{recursive:true,force:true})}
})

test('repository bootstrap imports actual briefs and marks skill names as references only', () => {
  const seeded=normalizeBundle(repositoryIdentity('..'))
  assert.equal(seeded.records.filter(r=>r.kind==='role').length,13)
  assert(seeded.records.some(r=>r.agent==='designer'&&r.sourceRef.endsWith(':JESSY.md')))
  assert(seeded.records.some(r=>r.kind==='skill-reference'&&r.id==='deep-research'))
  assert(!seeded.records.some(r=>r.kind==='memory'||r.kind==='skill'||r.kind==='lesson'))
})
