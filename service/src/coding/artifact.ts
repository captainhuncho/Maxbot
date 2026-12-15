import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { isAbsolute } from 'node:path'

export type CodingBrief = {
  repo: string; title: string; request: string; criteria: string[]
  files: string[]; editable: string[]; testArgv: string[]
}
export type Snapshot = CodingBrief & { base: string; sources: Record<string, string>; modes: Record<string, '100644' | '100755'> }
export type Edit = { path: string; content: string }
export type CodeArtifact = { id: string; snapshot: Snapshot; edits: Edit[] }
const MAX_BYTES = 240_000

export function safePath(path: string) {
  if (!/^[a-zA-Z0-9_][a-zA-Z0-9_./-]*$/.test(path) || path.split('/').some(p => !p || p === '.' || p === '..' || p.startsWith('.'))
    || /(^|\/)(node_modules|vendor|credentials|secrets)(\/|$)|\.(pem|key)$|(^|\/)id_(rsa|ed25519)/i.test(path)) throw new Error('File path is outside the permitted source scope.')
}
function git(repo: string, ...args: string[]) {
  return execFileSync('/usr/bin/git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: MAX_BYTES + 1024,
    env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_NO_REPLACE_OBJECTS: '1', GIT_TERMINAL_PROMPT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] })
}
/** Read only explicitly selected regular text blobs from a pinned commit, never the working tree. */
export function snapshotBrief(brief: CodingBrief): Snapshot {
  if (!isAbsolute(brief.repo) || !brief.title?.trim() || brief.title.length > 500 || !brief.request?.trim() || brief.request.length > 16000
    || !Array.isArray(brief.criteria) || !brief.criteria.length || brief.criteria.length > 20 || brief.criteria.some(c => typeof c !== 'string' || !c.trim() || c.length > 2000)
    || !Array.isArray(brief.files) || !brief.files.length || brief.files.length > 40 || new Set(brief.files).size !== brief.files.length
    || !Array.isArray(brief.editable) || !brief.editable.length || brief.editable.some(p => !brief.files.includes(p))
    || !Array.isArray(brief.testArgv) || !brief.testArgv.length || brief.testArgv.length > 30
    || brief.testArgv.some(a => typeof a !== 'string' || a.length > 2000 || a.includes('\0'))
    || brief.testArgv[0] !== 'node') throw new Error('Invalid coding brief; select bounded source files and a node test command.')
  const repo = realpathSync(brief.repo)
  const base = git(repo, 'rev-parse', '--verify', 'HEAD^{commit}').trim()
  const sources: Record<string, string> = Object.create(null)
  const modes: Snapshot['modes'] = Object.create(null)
  for (const path of [...brief.files].sort()) {
    safePath(path)
    const entry = git(repo, 'ls-tree', '-z', base, '--', `:(literal)${path}`)
    const match = /^(100644|100755) blob ([0-9a-f]+)\t([^\0]+)\0$/.exec(entry)
    if (!match || match[3] !== path) throw new Error('Source must be a committed regular file; symlinks and submodules are excluded.')
    const content = git(repo, 'cat-file', 'blob', match[2])
    if (content.includes('\0') || content.includes('\uFFFD')) throw new Error('Only UTF-8 text source files are supported.')
    sources[path] = content
    modes[path] = match[1] as '100644' | '100755'
  }
  if (Buffer.byteLength(JSON.stringify(sources)) > MAX_BYTES) throw new Error('Source snapshot exceeds the context budget.')
  return { repo, title: brief.title, request: brief.request, criteria: brief.criteria, files: Object.keys(sources), editable: [...new Set(brief.editable)].sort(), testArgv: brief.testArgv, base, sources, modes }
}
export function artifactFor(snapshot: Snapshot, edits: Edit[]): CodeArtifact {
  if (!Array.isArray(edits) || !edits.length || edits.length > snapshot.editable.length || new Set(edits.map(e => e.path)).size !== edits.length) throw new Error('Invalid edit set.')
  for (const edit of edits) {
    safePath(edit.path)
    if (!snapshot.editable.includes(edit.path) || typeof edit.content !== 'string' || edit.content.includes('\0') || edit.content.includes('\uFFFD')) throw new Error('Edit is outside the owner-selected source scope.')
  }
  const sorted = [...edits].sort((a, b) => a.path.localeCompare(b.path))
  if (Buffer.byteLength(JSON.stringify(sorted)) > MAX_BYTES || sorted.every(e => snapshot.sources[e.path] === e.content)) throw new Error('Edit set is empty or exceeds the budget.')
  const id = createHash('sha256').update(JSON.stringify({ snapshot, edits: sorted })).digest('hex')
  return { id, snapshot, edits: sorted }
}
export function verifyArtifact(artifact: CodeArtifact) {
  for (const path of Object.keys(artifact.snapshot.sources)) safePath(path)
  if (artifactFor(artifact.snapshot, artifact.edits).id !== artifact.id) throw new Error('Artifact content no longer matches its identity.')
}
