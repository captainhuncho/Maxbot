// Live-site checks: each URL in SITES (comma-separated) gets a GET with a timeout.

const SITES = (process.env.SITES ?? '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean)

export type SiteResult = { url: string; ok: boolean; status: number | null; ms: number; error?: string }

export async function checkSites(): Promise<SiteResult[]> {
  return Promise.all(
    SITES.map(async url => {
      const start = Date.now()
      try {
        const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: AbortSignal.timeout(10_000) })
        return { url, ok: res.ok, status: res.status, ms: Date.now() - start }
      } catch (err) {
        return { url, ok: false, status: null, ms: Date.now() - start, error: (err as Error).message }
      }
    }),
  )
}

export async function siteStatus(): Promise<string> {
  if (SITES.length === 0) return 'No live sites are configured yet (SITES is empty).'
  const results = await checkSites()
  return results
    .map(r => `${r.ok ? 'UP' : 'DOWN'} ${r.url} ${r.status ?? r.error ?? ''} ${r.ms}ms`.trim())
    .join('\n')
}
