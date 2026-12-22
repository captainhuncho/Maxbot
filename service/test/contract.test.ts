import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codingContract } from '../src/coordinator/contract.js'
import type { CodingJob } from '../src/coding/store.js'

function candidate(): CodingJob {
  return { id: 'job', taskId: '1', projectId: 'project', state: 'awaiting_owner', updatedAt: '',
    snapshot: { request: 'Fix addition', criteria: ['Adds correctly'], editable: ['sum.cjs'], testArgv: ['node', 'test.cjs'] },
    artifact: { id: 'current' },
    tests: { artifactId: 'current', passed: true, exitCode: 0, stopped: false },
    review: { artifactId: 'current', verdict: 'pass', checks: [{ criterion: 0, passed: true, evidence: '2 + 3 returned 5' }], security: { passed: true, evidence: 'Pure numeric operation' } },
    teamGate: { state: 'approved', artifactId: 'current' },
  } as CodingJob
}

test('contract connects goal and criteria to current evidence without authorizing release', () => {
  const result = codingContract(candidate())
  assert.equal(result.goal, 'Fix addition')
  assert.equal(result.criteria[0].evidence, '2 + 3 returned 5')
  assert.equal(result.readyForOwnerAcceptance, true)
  assert.equal(result.ownerAccepted, false)
  assert.equal(result.releaseAuthorized, false)
})

test('stale artifacts, incomplete criteria and failed gates cannot appear ready', () => {
  const mutations: ((job: CodingJob) => void)[] = [
    j => { j.tests!.artifactId = 'old' }, j => { j.review!.artifactId = 'old' },
    j => { j.teamGate!.artifactId = 'old' }, j => { j.review!.checks = [] },
    j => { j.review!.checks.push({ ...j.review!.checks[0] }) },
    j => { j.review!.checks[0].evidence = ' ' }, j => { j.review!.checks[0].passed = false },
    j => { j.tests!.stopped = true }, j => { j.tests!.exitCode = 1 },
    j => { j.review!.security.passed = false }, j => { j.teamGate!.state = 'blocked' },
  ]
  for (const mutate of mutations) {
    const job = candidate(); mutate(job)
    const result = codingContract(job)
    assert.equal(result.readyForOwnerAcceptance, false)
    assert.ok(result.evidenceGaps.length)
  }
  const accepted = candidate(); accepted.state = 'done'; accepted.acceptedAt = '2026-12-15'
  const result = codingContract(accepted)
  assert.equal(result.ownerAccepted, true)
  assert.equal(result.readyForOwnerAcceptance, false)
  assert.equal(result.releaseAuthorized, false)
})
