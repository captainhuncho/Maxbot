import type { CodingJob } from '../coding/store.js'

/** Saved evidence only; never grants authority or substitutes for owner acceptance. */
export function codingContract(job: CodingJob) {
  const artifactId = job.artifact?.id
  const reviewMatches = !!artifactId && job.review?.artifactId === artifactId
  const criteria = job.snapshot.criteria.map((requirement, index) => {
    const matches = reviewMatches ? job.review!.checks.filter(c => c.criterion === index) : []
    const check = matches.length === 1 ? matches[0] : undefined
    return { index, requirement, status: !check || !check.evidence.trim() ? 'missing' : check.passed ? 'pass' : 'fail', evidence: check?.evidence }
  })
  const gaps: string[] = []
  if (!artifactId) gaps.push('No candidate artifact.')
  if (!artifactId || job.tests?.artifactId !== artifactId || !job.tests.passed || job.tests.exitCode !== 0 || job.tests.stopped) gaps.push('Passing tests for the current artifact are missing.')
  if (!reviewMatches || job.review?.verdict !== 'pass' || !job.review.security.passed || !job.review.security.evidence.trim()) gaps.push('Passing review and security evidence for the current artifact are missing.')
  if (!criteria.length || criteria.some(c => c.status !== 'pass')) gaps.push('Every acceptance criterion needs one passing evidence-backed assessment.')
  if (job.projectId && (job.teamGate?.state !== 'approved' || job.teamGate.artifactId !== artifactId)) gaps.push('Peer approval for the current artifact is missing.')
  return {
    goal: job.snapshot.request,
    deliverable: 'An inspectable code artifact within the registered file scope.',
    scope: { projectId: job.projectId, editable: job.snapshot.editable, testArgv: job.snapshot.testArgv },
    criteria, artifactId, evidenceGaps: gaps,
    readyForOwnerAcceptance: job.state === 'awaiting_owner' && gaps.length === 0,
    ownerAccepted: job.state === 'done' && !!job.acceptedAt,
    releaseAuthorized: false,
    notice: 'Saved test and reviewer evidence, not a fresh execution or a guarantee of correctness. Owner acceptance and release are separate.',
  }
}
