import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

function base(on: On) {
  mock.store(on)
  mock.clock(on)
  let n = 0
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => ({ value: { agent: `chief-of-staff:${e.name}` } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.list', () => ({ value: [] }))
  on('agent.spawn', () => ({ model: 'sonnet', agentId: `a${++n}` }))
  on('tool.call', () => ({ result: 'ran' }) as never)
}

async function spawn($: Engine, subagentType: string, parentAgentId?: string) {
  const out = (await $.agent.spawn({ prompt: 'Do it', subagentType, ...(parentAgentId ? { parentAgentId } : {}) } as never)) as {
    agentId?: string
  }
  return out.agentId!
}
const call = async ($: Engine, agentId: string, tool: string) => String((await $.tool.call({ tool, agentId } as never)).deny ?? 'ran')

// The report to the parent is the one thing a held agent must always be able to do.
// SubagentHandback has no recipient: it can only reach the agent that started the run.
const DRAFT = ['finance', 'marketing', 'support', 'sales', 'legal']
// Lawyer K drafts in the report only, so only these four save connector drafts.
const SAVERS = DRAFT.filter(name => name !== 'legal')
const HELD = ['ama', 'archivist', 'scout', 'popo', 'finance', 'marketing', 'support', 'sales', 'legal', 'tester', 'designer']

test('every held agent and its helper can hand its report back, and still cannot send or write', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const name of HELD) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    const helper = await spawn($, 'general-purpose', lead)
    for (const id of [lead, helper]) {
      expect(await call($, id, 'SubagentHandback')).toBe('ran')
      // Sam and Jessy are held by their tool bans, not a connector guard, so Edit is the check for them.
      const closed = name === 'tester' || name === 'designer' ? 'Edit' : 'mcp__gmail__send_message'
      expect(await call($, id, closed)).toContain('Blocked')
    }
  }
})

test('SendMessage stays closed for the read-only and inbox agents: it can reach other sessions, not just the parent', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const name of ['ama', 'archivist', 'scout', 'popo', ...DRAFT]) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    const helper = await spawn($, 'general-purpose', lead)
    for (const id of [lead, helper]) expect(await call($, id, 'SendMessage')).toContain('Blocked')
  }
})

test('the draft agents run only their listed local tools; Artifact, worktrees and the rest are blocked; only Kojo opens a web address', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const open = ['Read', 'Grep', 'Glob', 'WebSearch', 'TodoWrite', 'ToolSearch', 'Skill', 'mcp__chief-of-staff__board', 'SubagentHandback']
  const closed = ['SendMessage', 'Artifact', 'ArtifactData', 'ArtifactComments', 'EnterWorktree', 'ExitWorktree', 'TaskStop', 'Monitor', 'NotebookEdit']
  for (const name of DRAFT) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    const helper = await spawn($, 'general-purpose', lead)
    for (const id of [lead, helper]) {
      for (const tool of open) expect(await call($, id, tool)).toBe('ran')
      for (const tool of closed) expect(await call($, id, tool)).toContain('Blocked')
      // No web addresses for Ben, Mimi, Paul and Lawyer K: a planted line could send what they read
      // to a URL. Kojo keeps his, from 2026-11-15 (Maxwell, 2026-12-25).
      if (name === 'sales') expect(await call($, id, 'WebFetch')).toBe('ran')
      else expect(await call($, id, 'WebFetch')).toContain('Blocked')
    }
  }
})

test('connector tools that reach connection strings, credentials, env vars or keys are refused for the draft agents, Ama and Popo', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const secretish = [
    'mcp__neon__get_connection_string',
    'mcp__neon__list_credentials',
    'mcp__vercel__get_project_env',
    'mcp__supabase__get_publishable_keys',
  ]
  for (const name of [...DRAFT, 'ama', 'popo']) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    for (const tool of secretish) expect(await call($, lead, tool)).toContain('Blocked')
    if (name === 'legal') {
      expect(await call($, lead, 'mcp__gmail__search_threads')).toBe('ran')
    } else if (name !== 'popo') {
      for (const tool of ['mcp__gmail__create_draft', 'mcp__gmail__update_draft', 'mcp__gmail__search_threads']) expect(await call($, lead, tool)).toBe('ran')
    } else {
      expect(await call($, lead, 'mcp__github__list_pull_requests')).toBe('ran')
    }
  }
})

// A long run that ends with its report as plain text delivers nothing: every brief must say so, and Ted must chase it.
const COMPOSE = { model: 'm', promptModel: 'm', surfaces: [], tools: [], outputStyle: null, traits: [] } as never
const MEMBERS = ['pho', 'ama', 'archivist', 'scout', 'popo', 'finance', 'marketing', 'support', 'sales', 'legal', 'tester', 'designer', 'researcher', 'writer']

test('every registered member is told its report reaches Ted only through SubagentHandback', async ($, on) => {
  const prompts: Record<string, string> = {}
  mock.store(on)
  mock.clock(on)
  on('tool.register', (_, e) => ({ value: { tool: `mcp__chief-of-staff__${e.name}` } }))
  on('agent.register', (_, e) => {
    prompts[e.name] = (e as { prompt: string }).prompt
    return { value: { agent: `chief-of-staff:${e.name}` } }
  })
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.compose', () => ({ sections: [] }) as never)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(Object.keys(prompts).sort()).toEqual([...MEMBERS].sort())
  for (const name of MEMBERS) {
    const p = prompts[name]!
    expect(p).toContain('Your report reaches Ted only through the SubagentHandback tool.')
    expect(p).toContain('End every run by calling SubagentHandback with your whole report')
    expect(p).toContain('text you write without it is not delivered')
    expect(p).toContain('If the call is refused, say so in your final text.')
  }

  const persona = (await $.prompt.compose(COMPOSE)).sections.find(s => s.id === 'chief-of-staff:persona')?.text ?? ''
  expect(persona).toContain('When a specialist ends without delivering one, message that agent once')
  expect(persona).toContain('If it still does not arrive, tell Maxwell')
  // Legal goes to Lawyer K, and Ted shows it as a draft, not legal advice.
  expect(persona).toContain('goes to Lawyer K: chief-of-staff:legal')
  expect(persona).toContain('not legal advice')
})

test('Popo re-review: secrets, read-looking changes, connector fetches and the Chrome tools are refused; keyword and secret-scanning reads still run', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const chrome = ['mcp__claude-in-chrome__get_page_text', 'mcp__claude-in-chrome__read_page', 'mcp__claude-in-chrome__find', 'mcp__claude-in-chrome__read_console_messages', 'mcp__claude-in-chrome__read_network_requests']
  const changes = ['mcp__google_drive__get_or_create_drive', 'mcp__vercel__get_access_to_vercel_url']
  for (const name of [...DRAFT, 'ama', 'popo', 'archivist', 'scout']) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    const helper = await spawn($, 'general-purpose', lead)
    for (const id of [lead, helper]) {
      for (const tool of [...chrome, ...changes]) expect(await call($, id, tool)).toContain('Blocked')
    }
  }

  // Popo: a plain secret read is refused; the secret-scanning reads he is there for still run.
  const popo = await spawn($, 'chief-of-staff:popo')
  const popoHelper = await spawn($, 'general-purpose', popo)
  for (const id of [popo, popoHelper]) {
    expect(await call($, id, 'mcp__neon__get_realtime_secret')).toContain('Blocked')
    expect(await call($, id, 'mcp__github__run_secret_scanning')).toBe('ran')
    expect(await call($, id, 'mcp__github__list_secret_scanning_alerts')).toBe('ran')
  }

  // A connector fetch stays refused for Kojo and Ama (Ama has no WebFetch either).
  for (const name of ['sales', 'ama']) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    expect(await call($, lead, 'mcp__scrapling__fetch')).toContain('Blocked')
  }

  // Drafts still save, and "keyword" is not a key.
  for (const name of [...SAVERS, 'ama']) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    expect(await call($, lead, 'mcp__gmail__create_draft')).toBe('ran')
    expect(await call($, lead, 'mcp__gmail__update_draft')).toBe('ran')
  }
  const mimi = await spawn($, 'chief-of-staff:marketing')
  expect(await call($, mimi, 'mcp__x__get_keyword_ideas')).toBe('ran')
})

test('Fred, Frank and Popo may read access lists again, but never make access links or read secrets', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const name of ['archivist', 'scout', 'popo']) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    const helper = await spawn($, 'general-purpose', lead)
    for (const id of [lead, helper]) {
      for (const tool of ['mcp__vercel__list_access_groups', 'mcp__vercel__read_access_group', 'mcp__vercel__list_access_group_members']) {
        expect(await call($, id, tool)).toBe('ran')
      }
      for (const tool of ['mcp__vercel__get_access_to_vercel_url', 'mcp__neon__get_realtime_secret']) expect(await call($, id, tool)).toContain('Blocked')
    }
  }
})

test('the Claude Browser pane is left as it is: Popo may read a page with it (Maxwell, 2026-11-15)', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const popo = await spawn($, 'chief-of-staff:popo')
  expect(await call($, popo, 'mcp__Claude_Browser__get_page_text')).toBe('ran')
  expect(await call($, popo, 'mcp__Claude_Browser__read_page')).toBe('ran')
})

test('OAuth client reads and deletion or signed links are refused; access lists still run for the audit agents', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const name of ['popo', 'archivist', 'scout']) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    const helper = await spawn($, 'general-purpose', lead)
    for (const id of [lead, helper]) {
      for (const tool of ['mcp__neon__get_auth_oauth_client', 'mcp__neon__list_auth_oauth_clients', 'mcp__neon__list_auth_oauth_providers', 'mcp__neon__get_auth_oauth_server', 'mcp__neon__get_auth', 'mcp__neon__get_neon_auth_config', 'mcp__neon__presign_storage_object', 'mcp__s3__get_signed_url', 'mcp__x__get_access_url', 'mcp__x__get_access_link']) {
        expect(await call($, id, tool)).toContain('Blocked')
      }
      expect(await call($, id, 'mcp__vercel__list_access_groups')).toBe('ran')
      expect(await call($, id, 'mcp__neon__list_auth_trusted_domains')).toBe('ran')
    }
  }
  for (const name of [...DRAFT, 'ama', 'popo', 'archivist', 'scout']) {
    const lead = await spawn($, `chief-of-staff:${name}`)
    for (const tool of ['mcp__vercel__get_project_deletion_link', 'mcp__neon__presign_storage_object', 'mcp__s3__get_signed_url']) {
      expect(await call($, lead, tool)).toContain('Blocked')
    }
  }
})

test('Lawyer K reads and drafts in the report only: no shell, write, send, sign, accept, file or connector draft, and no secret reads', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const lead = await spawn($, 'chief-of-staff:legal')
  const helper = await spawn($, 'general-purpose', lead)
  const refused = [
    'Bash', 'Write', 'Edit', 'NotebookEdit', 'SendMessage', 'Artifact',
    'mcp__gmail__send_message', 'mcp__gmail__create_draft', 'mcp__gmail__update_draft', 'mcp__docs__update_draft',
    'mcp__docusign__sign_document', 'mcp__docusign__send_envelope', 'mcp__docusign__create_envelope',
    'mcp__stripe__accept_terms', 'mcp__companies__submit_filing', 'mcp__github__create_or_update_file', 'mcp__github__create_pull_request',
    'mcp__claude-in-chrome__get_page_text',
    'mcp__neon__get_connection_string', 'mcp__neon__list_credentials', 'mcp__vercel__get_project_env', 'mcp__supabase__get_publishable_keys', 'mcp__neon__get_realtime_secret',
  ]
  for (const id of [lead, helper]) {
    for (const tool of refused) expect(await call($, id, tool)).toContain('Blocked')
    for (const tool of ['Read', 'Grep', 'Glob', 'WebSearch', 'Skill', 'mcp__chief-of-staff__board', 'SubagentHandback', 'mcp__github__get_file_contents', 'mcp__gmail__search_threads']) {
      expect(await call($, id, tool)).toBe('ran')
    }
  }
  expect(await call($, lead, 'mcp__gmail__create_draft')).toContain('drafts in the report only')
  // Reading drafts is not saving one: open to Lawyer K as for Kojo.
  for (const id of [lead, helper]) {
    for (const tool of ['mcp__gmail__get_draft', 'mcp__gmail__list_drafts', 'mcp__docs__search_drafts']) expect(await call($, id, tool)).toBe('ran')
    // A read-looking name that also writes is a save.
    for (const tool of ['mcp__docs__get_or_create_draft', 'mcp__docs__read_and_update_draft']) expect(await call($, id, tool)).toContain('drafts in the report only')
  }
  // The report-only rule is Lawyer K's alone: Kojo still saves drafts.
  expect(await call($, await spawn($, 'chief-of-staff:sales'), 'mcp__gmail__create_draft')).toBe('ran')
})

test('Lawyer K started as a helper by any agent still drafts in the report only, and so do its helpers', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  for (const parent of ['chief-of-staff:pho', 'chief-of-staff:tester', 'chief-of-staff:designer', 'chief-of-staff:researcher', 'chief-of-staff:writer']) {
    const lawyer = await spawn($, 'chief-of-staff:legal', await spawn($, parent))
    const helper = await spawn($, 'general-purpose', lawyer)
    for (const id of [lawyer, helper]) {
      for (const tool of ['mcp__gmail__create_draft', 'mcp__gmail__update_draft']) expect(await call($, id, tool)).toContain('drafts in the report only')
      expect(await call($, id, 'mcp__gmail__get_draft')).toBe('ran')
    }
  }
})

test('Lawyer K: any draft action that is not a plain read is refused; plain draft reads still run', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const lead = await spawn($, 'chief-of-staff:legal')
  const helper = await spawn($, 'general-purpose', lead)
  const verbs = ['edit', 'patch', 'add', 'append', 'replace', 'overwrite', 'clear', 'discard', 'remove', 'apply']
  for (const id of [lead, helper]) {
    for (const verb of verbs) {
      for (const tool of [`mcp__docs__${verb}_draft`, `mcp__docs__get_draft_and_${verb}`, `mcp__docs__${verb}-draft-text`]) {
        expect(await call($, id, tool)).toContain('drafts in the report only')
      }
    }
    for (const tool of ['mcp__gmail__get_draft', 'mcp__gmail__list_drafts', 'mcp__docs__search_drafts', 'mcp__docs__read_draft', 'mcp__docs__get-draft']) {
      expect(await call($, id, tool)).toBe('ran')
    }
  }
  // Kojo is unchanged: his draft saves still run.
  expect(await call($, await spawn($, 'chief-of-staff:sales'), 'mcp__gmail__create_draft')).toBe('ran')
})

test('Lawyer K cannot open a web address, whoever started it and in its helpers; WebSearch still runs', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // A line planted in a contract could ask it to open an attacker's URL carrying what it read.
  const direct = await spawn($, 'chief-of-staff:legal')
  const viaPho = await spawn($, 'chief-of-staff:legal', await spawn($, 'chief-of-staff:pho'))
  for (const lawyer of [direct, viaPho]) {
    const helper = await spawn($, 'general-purpose', lawyer)
    for (const id of [lawyer, helper]) {
      expect(await call($, id, 'WebFetch')).toContain('Blocked')
      expect(await call($, id, 'mcp__scrapling__fetch')).toContain('Blocked')
      expect(await call($, id, 'WebSearch')).toBe('ran')
    }
  }
})

test('Ben, Mimi and Paul cannot open a web address, whoever started them and in their helpers; Kojo still can; WebSearch runs for all', async ($, on) => {
  base(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // A line planted in an email, invoice or page could ask them to open an attacker's URL carrying what they read.
  for (const name of SAVERS) {
    const direct = await spawn($, `chief-of-staff:${name}`)
    const viaPho = await spawn($, `chief-of-staff:${name}`, await spawn($, 'chief-of-staff:pho'))
    for (const lead of [direct, viaPho]) {
      const helper = await spawn($, 'general-purpose', lead)
      for (const id of [lead, helper]) {
        // Kojo keeps WebFetch (Maxwell, 2026-12-25); a connector page fetch stays refused for him too.
        if (name === 'sales') expect(await call($, id, 'WebFetch')).toBe('ran')
        else expect(await call($, id, 'WebFetch')).toContain('does not open web addresses')
        expect(await call($, id, 'mcp__scrapling__fetch')).toContain('Blocked')
        expect(await call($, id, 'WebSearch')).toBe('ran')
      }
    }
  }
})
