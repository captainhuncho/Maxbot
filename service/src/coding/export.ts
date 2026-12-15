import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { verifyArtifact, type CodeArtifact } from './artifact.js'

/** Export only. Never applies a change to the owner's repository or invokes repository hooks. */
export function exportPatch(artifact: CodeArtifact, destination: string) {
  verifyArtifact(artifact)
  const temp = mkdtempSync(join(tmpdir(), 'maxbot-patch-'))
  try {
    for (const edit of artifact.edits) {
      for (const [side, content] of [['before', artifact.snapshot.sources[edit.path]], ['after', edit.content]]) {
        const file = join(temp, side, edit.path)
        mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); writeFileSync(file, content, { mode: artifact.snapshot.modes[edit.path] === '100755' ? 0o700 : 0o600, flag: 'wx' })
      }
    }
    let patch: string
    try {
      patch = execFileSync('/usr/bin/git', ['diff', '--no-index', '--no-ext-diff', '--no-textconv', '--no-prefix', '--', 'before', 'after'], {
        cwd: temp, encoding: 'utf8', maxBuffer: 1_000_000, env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' },
      })
    } catch (error) {
      const result = error as { status?: number; stdout?: string }
      if (result.status !== 1 || typeof result.stdout !== 'string') throw new Error('Patch export failed.', { cause: error })
      patch = result.stdout
    }
    if (!patch.trim()) throw new Error('No patch to export.')
    writeFileSync(destination, patch, { mode: 0o600, flag: 'wx' })
    return { artifactId: artifact.id, base: artifact.snapshot.base, patch: destination }
  } finally { rmSync(temp, { recursive: true, force: true }) }
}
