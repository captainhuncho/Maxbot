import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { verifyArtifact, type CodeArtifact } from './artifact.js'

export type TestEvidence = { artifactId: string; passed: boolean; exitCode: number | null; stopped: boolean; output: string; runner: 'bubblewrap'; argv: string[] }
/** No shell interpolation, inherited credentials, network, host home, Git metadata or writable source mount. */
export async function testArtifact(artifact: CodeArtifact): Promise<TestEvidence> {
  verifyArtifact(artifact)
  const workspace = mkdtempSync(join(tmpdir(), 'maxbot-code-'))
  try {
    const files = { ...artifact.snapshot.sources }
    for (const edit of artifact.edits) files[edit.path] = edit.content
    for (const [path, content] of Object.entries(files)) {
      const dest = join(workspace, path)
      mkdirSync(dirname(dest), { recursive: true, mode: 0o700 })
      writeFileSync(dest, content, { mode: 0o400, flag: 'wx' })
    }
    const args = ['--unshare-all', '--unshare-user', '--disable-userns', '--die-with-parent', '--new-session', '--cap-drop', 'ALL',
      '--clearenv', '--setenv', 'PATH', '/runtime:/usr/bin:/bin', '--setenv', 'HOME', '/tmp', '--setenv', 'TMPDIR', '/tmp',
      '--ro-bind', '/usr/bin', '/usr/bin', '--ro-bind', '/usr/lib', '/usr/lib', '--ro-bind', '/lib', '/lib', '--ro-bind', '/lib64', '/lib64',
      '--symlink', '/usr/bin', '/bin', '--dir', '/runtime', '--ro-bind', realpathSync(process.execPath), '/runtime/node',
      '--ro-bind', workspace, '/work', '--size', '67108864', '--tmpfs', '/tmp', '--proc', '/proc', '--dev', '/dev', '--chdir', '/work',
      '--', ...artifact.snapshot.testArgv]
    return await new Promise<TestEvidence>(resolve => {
      // CPU, file-size and descriptor bounds supplement the wall-clock/output limits. Not a VM or a memory cgroup.
      const child = spawn('/usr/bin/prlimit', ['--cpu=20', '--fsize=16777216', '--nofile=128', '--', '/usr/bin/bwrap', ...args], {
        env: { PATH: '/usr/bin:/bin' }, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
      })
      let output = ''; let stopped = false; let bytes = 0
      const stop = () => { stopped = true; if (child.pid) { try { process.kill(-child.pid, 'SIGKILL') } catch { /* already exited */ } } }
      const timer = setTimeout(stop, 30_000)
      const capture = (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes <= 65536) output += chunk.toString('utf8')
        else stop()
      }
      child.stdout.on('data', capture); child.stderr.on('data', capture)
      child.on('error', () => { stopped = true })
      child.on('close', exitCode => {
        clearTimeout(timer)
        resolve({ artifactId: artifact.id, passed: exitCode === 0 && !stopped, exitCode, stopped, output,
          runner: 'bubblewrap', argv: [...artifact.snapshot.testArgv] })
      })
    })
  } finally { rmSync(workspace, { recursive: true, force: true }) }
}
