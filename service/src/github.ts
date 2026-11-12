// Read-only GitHub overview across the owner's repositories.
// Needs GITHUB_TOKEN: a fine-grained token with read access to contents,
// pull requests, actions and metadata. Ted never writes with it from here.

const TOKEN = process.env.GITHUB_TOKEN ?? ''
const OWNER = process.env.GITHUB_OWNER ?? 'captainhuncho'
const API = 'https://api.github.com'

async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'maxbot-ted',
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
  })
  if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}`)
  return (await res.json()) as T
}

type Repo = { name: string; full_name: string; default_branch: string; pushed_at: string; archived: boolean; private: boolean }
type Commit = { sha: string; commit: { message: string; author: { name: string; date: string } } }
type Pull = { number: number; title: string; user: { login: string }; draft: boolean; created_at: string; updated_at: string }
type Runs = { workflow_runs: { name: string; conclusion: string | null; status: string; head_branch: string; html_url: string }[] }

const ago = (iso: string) => {
  const h = Math.round((Date.now() - Date.parse(iso)) / 36e5)
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`
}

/** A plain-text summary of what git is doing across the owner's repos. */
export async function githubOverview(days = 7): Promise<string> {
  const since = new Date(Date.now() - days * 864e5).toISOString()
  const repos = TOKEN
    ? await gh<Repo[]>(`/user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&per_page=50`)
    : await gh<Repo[]>(`/users/${OWNER}/repos?sort=pushed&per_page=50`)
  const active = repos.filter(r => !r.archived && r.pushed_at >= since).slice(0, 12)
  if (active.length === 0) return `No repository had a push in the last ${days} days.`

  const parts = await Promise.all(
    active.map(async repo => {
      const [commits, pulls, runs] = await Promise.all([
        gh<Commit[]>(`/repos/${repo.full_name}/commits?sha=${repo.default_branch}&since=${since}&per_page=5`).catch(() => []),
        gh<Pull[]>(`/repos/${repo.full_name}/pulls?state=open&per_page=10`).catch(() => []),
        gh<Runs>(`/repos/${repo.full_name}/actions/runs?branch=${repo.default_branch}&per_page=1`).catch(() => ({ workflow_runs: [] })),
      ])
      const run = runs.workflow_runs[0]
      const ci = !run ? 'no CI' : run.status !== 'completed' ? `CI running (${run.name})` : `CI ${run.conclusion} (${run.name})`
      const lines = [`${repo.full_name}: last push ${ago(repo.pushed_at)}, ${ci} on ${repo.default_branch}`]
      for (const c of commits) lines.push(`  commit ${c.sha.slice(0, 7)} ${c.commit.message.split('\n')[0]} (${c.commit.author.name}, ${ago(c.commit.author.date)})`)
      for (const p of pulls) lines.push(`  PR #${p.number}${p.draft ? ' (draft)' : ''} ${p.title} by ${p.user.login}, updated ${ago(p.updated_at)}`)
      return lines.join('\n')
    }),
  )
  return parts.join('\n\n')
}
