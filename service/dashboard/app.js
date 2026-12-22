/* global document, window, fetch, crypto, setInterval, URLSearchParams, navigator, Blob, URL */
'use strict'
const $ = id => document.getElementById(id)
const view = { tasks: [], projects: '', selected: null, detail: null, detailSignature: '', listSignature: '', query: '', csrfToken: '', submissionId: null, loading: false, submitting: false, detailRequest: 0 }
const defaults = ['Deliver the requested outcome using the supplied context.', 'Flag missing evidence and unanswered questions.', 'Provide a clear, usable result.']
const labels = { queued: 'Queued', todo: 'Not dispatched', doing: 'Working', waiting: 'Waiting', plan: 'Planning', draft: 'Drafting', review: 'Reviewing', peer_review: 'Peer review', awaiting_owner: 'Needs your review', blocked: 'Blocked', done: 'Accepted' }
const activityWelcome = $('activity-content').cloneNode(true)
function el(tag, text, className) { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (className) n.className = className; return n }
function key(task) { return `${task.source || 'main'}:${task.id}` }
function category(task) { return task.state === 'blocked' || task.dispatch === 'blocked' || task.blocker ? 'blocked' : task.state === 'awaiting_owner' ? 'review' : task.state === 'done' ? 'done' : 'working' }
function status(task) { return category(task) === 'blocked' ? 'Blocked' : task.dispatch === 'queued' ? 'Queued' : labels[task.state] || 'Status unknown' }
async function api(path, options = {}) {
  const res = await fetch(path, { credentials: 'same-origin', ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.method === 'POST' ? { 'X-Maxbot-CSRF': view.csrfToken } : {}), ...options.headers } })
  let data; try { data = await res.json() } catch { throw Error('The workspace could not read the server response. Please try again.') }
  if (!res.ok) throw Error(typeof data.error === 'string' ? data.error : 'The request could not be completed. Please try again.')
  return data
}
function closePanels() { document.body.classList.remove('sidebar-open', 'activity-open'); $('scrim').hidden = true }
function panel(name) { closePanels(); document.body.classList.add(`${name}-open`); $('scrim').hidden = false }
function renderThreads() {
  const list = $('thread-list'); const focused = list.contains(document.activeElement) ? document.activeElement.dataset.key : null
  const fragment = document.createDocumentFragment(); const tasks = view.tasks.filter(t => `${t.title} ${t.id} ${t.owner || ''}`.toLowerCase().includes(view.query.toLowerCase()))
  for (const [group, title] of [['review', 'Needs your review'], ['working', 'In progress'], ['blocked', 'Blocked'], ['done', 'Accepted']]) {
    const rows = tasks.filter(t => category(t) === group)
    if (!rows.length) continue
    const section = el('div', undefined, 'thread-group'); const heading = el('div', undefined, 'group-label'); heading.append(el('span', title), el('span', rows.length)); section.append(heading)
    for (const task of rows) {
      const button = el('button', undefined, `thread-button ${group}`); button.type = 'button'; button.dataset.key = key(task); button.setAttribute('aria-current', String(view.selected && key(view.selected) === key(task)))
      button.setAttribute('aria-label', `${task.title || 'Untitled goal'} — ${status(task)}`)
      button.append(el('span', group === 'review' ? '•' : group === 'blocked' ? '!' : group === 'done' ? '✓' : '↗', 'thread-icon'))
      const copy = el('span', undefined, 'thread-copy'); copy.append(el('span', task.title || 'Untitled goal', 'thread-name'), el('span', `${status(task)}${task.source === 'trial' ? ' · Earlier trial' : ''}`, 'thread-meta')); button.append(copy)
      button.addEventListener('click', () => { void selectTask(task); closePanels() }); section.append(button)
    }
    fragment.append(section)
  }
  if (!tasks.length) fragment.append(el('p', view.tasks.length ? 'No goals match your search.' : 'Your goals will appear here. Start with an outcome you want the team to deliver.', 'sidebar-empty'))
  list.replaceChildren(fragment); list.setAttribute('aria-busy', 'false')
  if (focused) Array.from(list.querySelectorAll('button')).find(b => b.dataset.key === focused)?.focus({ preventScroll: true })
}
function newGoal() {
  view.selected = null; view.detail = null; view.detailSignature = ''; view.detailRequest++
  $('thread-title').textContent = 'New goal'; $('thread-status').textContent = ''; $('welcome').hidden = false; $('messages').hidden = true; $('composer-area').hidden = false; $('thread-actions').hidden = true
  $('activity-content').replaceChildren(...Array.from(activityWelcome.childNodes).map(n => n.cloneNode(true)))
  renderThreads(); closePanels(); $('goal-context').focus()
}
function syncProjects(projects = []) {
  const sig = JSON.stringify(projects.map(p => p.id)); if (view.projects === sig || view.submitting) return
  view.projects = sig; const select = $('goal-project'); const current = select.value; select.replaceChildren(new window.Option('Write & plan', ''))
  for (const p of projects) select.add(new window.Option(`Code · ${p.id}`, p.id))
  if (projects.some(p => p.id === current)) select.value = current
  $('project-help').textContent = select.value ? 'Registered project scope' : 'Supplied context · no live web research'
}
function workerState(worker = {}) {
  $('worker-title').textContent = worker.busy ? 'Team is working' : worker.running ? 'Team is ready' : 'Team is paused'
  $('worker-description').textContent = worker.running ? `${Number.isFinite(worker.remaining) ? worker.remaining : 0} tasks left in this session` : 'Resume to process queued goals'
  $('worker-dot').classList.toggle('paused', !worker.running); $('resume-worker').hidden = Boolean(worker.running)
}
async function refresh() {
  if (view.loading) return; view.loading = true
  try {
    const data = await api('/api/state'); const tasks = Array.isArray(data.tasks) ? data.tasks : []
    $('page-error').hidden = true; $('connection-text').textContent = 'Connected'; $('worker-dot').classList.remove('offline')
    workerState(data.worker); syncProjects(data.projects); view.tasks = tasks
    const sig = JSON.stringify(tasks); if (sig !== view.listSignature) { view.listSignature = sig; renderThreads() }
    const date = new Date(data.updatedAt || Date.now()); $('updated-at').textContent = `Updated ${Number.isNaN(date.getTime()) ? 'just now' : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date)}`
    if (view.selected) { const updated = tasks.find(t => key(t) === key(view.selected)); if (updated) view.selected = updated; await loadDetail(false) }
  } catch (error) { $('connection-text').textContent = 'Offline'; $('worker-dot').classList.add('offline'); $('page-error').textContent = `Updates paused. ${error.message} Previously loaded work is still shown.`; $('page-error').hidden = false; $('thread-list').setAttribute('aria-busy', 'false') }
  finally { view.loading = false }
}
function richText(text) {
  const inline = (tag, text) => {
    const node = el(tag)
    for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) node.append(part.startsWith('**') && part.endsWith('**') ? el('strong', part.slice(2, -2)) : part.startsWith('`') && part.endsWith('`') ? el('code', part.slice(1, -1)) : document.createTextNode(part))
    return node
  }
  const fragment = document.createDocumentFragment(); const lines = String(text || '').split('\n'); let paragraph = []; let list = null; let code = null; let quote = null
  const flush = () => { if (paragraph.length) { fragment.append(inline('p', paragraph.join('\n'))); paragraph = [] } list = null; quote = null }
  for (const line of lines) {
    if (line.startsWith('```')) { flush(); if (code !== null) { fragment.append(el('pre', code.join('\n'), 'raw-code')); code = null } else code = []; continue }
    if (code !== null) { code.push(line); continue }
    if (/^>/.test(line)) { if (!quote) { flush(); quote = el('blockquote'); fragment.append(quote) } quote.append(inline('span', line.replace(/^>\s?/, '') + '\n')); continue }
    quote = null
    if (/^#{1,4}\s/.test(line)) { flush(); fragment.append(el(line.startsWith('###') ? 'h4' : 'h3', line.replace(/^#+\s*/, ''))); continue }
    if (/^\s*(?:[-*]|\d+\.)\s+/.test(line)) { if (paragraph.length) flush(); const tag = /^\s*\d+\./.test(line) ? 'ol' : 'ul'; if (!list || list.tagName.toLowerCase() !== tag) { list = el(tag); fragment.append(list) } list.append(inline('li', line.replace(/^\s*(?:[-*]|\d+\.)\s+/, ''))); continue }
    if (!line.trim()) { flush(); continue } list = null; paragraph.push(line)
  }
  flush(); if (code !== null) fragment.append(el('pre', code.join('\n'), 'raw-code')); return fragment
}
function disclosure(title, content, id) { const d = el('details'); d.dataset.keep = id; d.append(el('summary', title), el('pre', content)); return d }
function message(author, stage, text, id, user = false) {
  const block = el('article', undefined, `message${user ? ' user' : ''}`); block.id = id
  const header = el('div', undefined, 'message-head'); header.append(el('span', user ? 'M' : '↗', `message-avatar${user ? ' owner' : ''}`), el('span', author, 'message-author'), el('span', stage, 'message-stage'))
  const body = el('div', undefined, 'message-body'); if (text) body.append(richText(text)); block.append(header, body); return { block, body }
}
function evidenceLink(target) { const button = el('button', 'View evidence ↗', 'text-button'); button.type = 'button'; button.addEventListener('click', () => { closePanels(); const node = $(target); node?.scrollIntoView({ behavior: 'auto', block: 'start' }); const first = node?.querySelector('summary'); if (first) first.parentElement.open = true }); return button }
function renderDetail(data, resetScroll) {
  const task = data.task || view.selected; const detail = data.detail || {}; const container = $('conversation'); const oldScroll = container.scrollTop; const nearBottom = container.scrollHeight - oldScroll - container.clientHeight < 70
  const opened = new Set(Array.from($('messages').querySelectorAll('details[open]')).map(d => d.dataset.keep))
  $('thread-title').textContent = task.title || 'Goal'; $('thread-status').textContent = status(task); $('thread-status').className = `header-status ${category(task)}`
  const messages = document.createDocumentFragment()
  const goal = detail.snapshot?.request || detail.context || detail.note || task.title
  const request = message('You', task.source === 'trial' ? 'Earlier trial · read-only' : 'Goal', goal, 'goal-message', true)
  const criteria = detail.snapshot?.criteria || detail.criteria
  if (Array.isArray(criteria) && criteria.length) request.body.append(disclosure('Definition of done', criteria.map((c, i) => `${i + 1}. ${c}`).join('\n'), 'criteria'))
  messages.append(request.block)
  if (detail.plan?.content) { const plan = message('Planner', 'Saved approach', '', 'plan-message'); plan.body.append(disclosure('View the plan', detail.plan.content, 'plan')); messages.append(plan.block) }
  if (detail.draft?.content) {
    const draft = message('Writer', 'Saved deliverable', detail.draft.content, 'deliverable-message')
    const controls = el('div', undefined, 'result-controls'); const copy = el('button', 'Copy result', 'button'); copy.type = 'button'
    copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(detail.draft.content); copy.textContent = 'Copied' } catch { copy.textContent = 'Copy unavailable — use Download' } })
    const download = el('button', 'Download .md', 'button'); download.type = 'button'; download.addEventListener('click', () => { const url = URL.createObjectURL(new Blob([detail.draft.content], { type: 'text/markdown;charset=utf-8' })); const link = el('a'); link.href = url; link.download = `maxbot-task-${String(task.id).replace(/[^a-zA-Z0-9_-]/g, '')}.md`; link.click(); URL.revokeObjectURL(url) })
    controls.append(copy, download); draft.body.append(controls, el('p', `Artifact ${detail.draft.id}`, 'artifact-id')); messages.append(draft.block)
  }
  if (detail.artifact?.edits?.length) {
    const code = message('Builder', 'Proposed code · not applied', '', 'deliverable-message'); code.body.append(el('p', 'The team produced these proposed file contents. The patch has not been deployed.'))
    for (const edit of detail.artifact.edits) code.body.append(disclosure(edit.path, edit.content, `edit:${edit.path}`))
    code.body.append(el('p', `Artifact ${detail.artifact.id}`, 'artifact-id')); messages.append(code.block)
  }
  if (detail.tests) { const tests = message('Tests', detail.tests.runner || 'Saved execution', '', 'tests-message'); tests.body.append(el('span', `${detail.tests.passed ? 'Passed' : 'Not passed'} · exit ${detail.tests.exitCode ?? 'unknown'}${detail.tests.stopped ? ' · stopped early' : ''}`, `message-label${detail.tests.passed ? '' : ' warning'}`), disclosure('Recorded output', detail.tests.output || 'No output recorded.', 'test-output')); messages.append(tests.block) }
  if (detail.review) {
    const review = message('Reviewer', 'Saved review', '', 'review-message'); review.body.append(el('span', detail.review.verdict === 'pass' ? 'Review passed' : 'Changes needed', `message-label${detail.review.verdict === 'pass' ? '' : ' warning'}`))
    for (const check of detail.review.checks || []) { const item = el('div', undefined, 'evidence-check'); item.append(el('strong', `${check.passed ? '✓' : '!'} Criterion ${Number(check.criterion) + 1}`), el('span', check.evidence || 'No evidence recorded.')); review.body.append(item) }
    if (detail.review.security) review.body.append(disclosure('Security review', detail.review.security.evidence || 'No evidence recorded.', 'security'))
    messages.append(review.block)
  }
  if (detail.discussion?.length) { const discussion = message('Team review', 'Recorded challenges', '', 'discussion-message'); for (const [i, entry] of detail.discussion.entries()) discussion.body.append(disclosure(`${entry.role} · ${entry.report?.verdict || 'report'}`, [entry.report?.evidence, entry.report?.respondsTo, entry.report?.proposal].filter(Boolean).join('\n\n'), `peer:${i}`)); messages.append(discussion.block) }
  const blocked = detail.blockedReason || detail.reason || task.blocker
  if (blocked) { const block = message('Team', 'Blocked', blocked, 'blocked-message'); messages.append(block.block) }
  if (!detail.draft && !detail.artifact && !blocked) { const progress = message('Team', status(task), task.dispatch === 'queued' ? 'Your goal is queued for the team. Saved plans and deliverables will appear here as work advances.' : 'Work is in progress. This workspace shows saved results as each stage completes.', 'progress-message'); messages.append(progress.block) }
  const next = message('Workspace', 'Next step', task.nextAction || (task.state === 'awaiting_owner' ? 'Review the exact deliverable and its evidence. Owner acceptance and shipping remain separate decisions.' : task.state === 'done' ? 'The owner accepted this deliverable. That does not mean it has been shipped.' : 'The team’s saved progress updates here automatically.'), 'next-message'); next.body.append(disclosure('Full saved evidence', JSON.stringify(data, null, 2), 'full-evidence')); messages.append(next.block)
  $('messages').replaceChildren(messages)
  for (const d of $('messages').querySelectorAll('details')) if (opened.has(d.dataset.keep)) d.open = true
  container.scrollTop = resetScroll ? 0 : nearBottom ? container.scrollHeight : oldScroll
  renderActivity(task, detail)
}
function renderActivity(task, detail) {
  const container = $('activity-content'); const oldScroll = container.scrollTop; const fragment = document.createDocumentFragment()
  const stage = el('div', undefined, `activity-stage ${category(task)}`); stage.append(el('strong', status(task)), el('p', task.source === 'trial' ? 'Earlier trial. Saved evidence only; no new work is running for this result.' : category(task) === 'review' ? 'The deliverable is ready for you to inspect. Nothing has been shipped.' : category(task) === 'blocked' ? 'Read the blocker in the workspace before deciding what happens next.' : category(task) === 'done' ? 'Accepted by the owner. Release is a separate decision.' : 'Showing actual saved stages and worker runs.')); fragment.append(stage)
  const events = []
  if (detail.plan) events.push(['Planner', 'Approach saved', 'plan-message'])
  if (detail.draft) events.push(['Writer', 'Deliverable saved', 'deliverable-message'])
  if (detail.artifact) events.push(['Builder', 'Proposed code saved', 'deliverable-message'])
  if (detail.tests) events.push(['Tests', detail.tests.passed ? 'Sandbox checks passed' : 'Checks did not pass', 'tests-message'])
  if (detail.review) events.push(['Reviewer', detail.review.verdict === 'pass' ? 'Review passed' : 'Review blocked', 'review-message'])
  for (const entry of detail.discussion || []) events.push([entry.role, `${entry.report?.verdict || 'Report saved'} · peer review`, 'discussion-message'])
  for (const [title, description, target] of events) { const item = el('div', undefined, 'activity-item'); item.append(el('h3', title), el('p', description), evidenceLink(target)); fragment.append(item) }
  if (detail.runs?.length) {
    const heading = el('span', 'WORKER RUNS', 'mini-label'); fragment.append(heading)
    for (const run of detail.runs) { const item = el('div', undefined, `activity-item${run.status === 'running' ? ' running' : ''}`); item.append(el('h3', run.role || 'Worker'), el('p', `${run.status || 'unknown'} · ${run.provider || 'provider unknown'}`), el('p', run.model || '')); fragment.append(item) }
  }
  if (!events.length && !detail.runs?.length) { const empty = el('div', undefined, 'activity-welcome'); empty.append(el('h3', 'Waiting for the next stage'), el('p', 'No completed stage has been recorded yet. The workspace will update automatically.')); fragment.append(empty) }
  container.replaceChildren(fragment); container.scrollTop = oldScroll
}
async function loadDetail(resetScroll) {
  if (!view.selected) return
  const request = ++view.detailRequest; const selected = key(view.selected)
  try {
    const data = await api(`/api/task?${new URLSearchParams({ source: view.selected.source || 'main', id: view.selected.id })}`)
    if (request !== view.detailRequest || !view.selected || key(view.selected) !== selected) return
    const signature = JSON.stringify(data); if (signature !== view.detailSignature || resetScroll) { view.detailSignature = signature; view.detail = data; renderDetail(data, resetScroll) }
  } catch (error) { if (request !== view.detailRequest) return; $('page-error').textContent = `Could not update this goal. ${error.message}`; $('page-error').hidden = false }
}
async function selectTask(task) {
  const changed = !view.selected || key(view.selected) !== key(task); view.selected = task; if (changed) { view.detailSignature = ''; $('messages').replaceChildren(el('p', 'Opening saved work…', 'empty-thread')) }
  $('thread-title').textContent = task.title || 'Goal'; $('thread-status').textContent = status(task); $('welcome').hidden = true; $('messages').hidden = false; $('composer-area').hidden = true; $('thread-actions').hidden = false
  renderThreads(); await loadDetail(changed)
}
$('new-goal').addEventListener('click', newGoal); $('start-another').addEventListener('click', newGoal)
$('open-sidebar').addEventListener('click', () => panel('sidebar')); $('open-activity').addEventListener('click', () => panel('activity')); $('close-sidebar').addEventListener('click', closePanels); $('close-activity').addEventListener('click', closePanels); $('scrim').addEventListener('click', closePanels)
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePanels() })
$('task-search').addEventListener('input', e => { view.query = e.target.value; renderThreads() })
$('refresh').addEventListener('click', refresh)
$('goal-project').addEventListener('change', () => { $('project-help').textContent = $('goal-project').value ? 'Registered project scope' : 'Supplied context · no live web research' })
for (const button of document.querySelectorAll('[data-prompt]')) button.addEventListener('click', () => { if (view.submitting) return; $('goal-context').value = button.dataset.prompt; view.submissionId = null; $('goal-context').focus() })
$('goal-form').addEventListener('input', () => { if (!view.submitting) view.submissionId = null })
$('goal-form').addEventListener('submit', async event => {
  event.preventDefault(); if (view.submitting) return
  const goal = $('goal-context').value.trim(); const title = $('goal-title').value.trim() || goal.split('\n')[0].slice(0, 160); const entered = $('goal-criteria').value.split('\n').map(s => s.trim()).filter(Boolean); const criteria = entered.length ? entered : defaults
  const feedback = $('form-status'); feedback.classList.remove('error')
  if (!goal || !title || criteria.length > 10 || criteria.some(c => c.length > 1000)) { feedback.textContent = 'Add a goal and up to 10 criteria, each under 1,000 characters.'; feedback.classList.add('error'); return }
  const body = { title, goal, criteria, projectId: $('goal-project').value || undefined, submissionId: view.submissionId ||= crypto.randomUUID() }
  view.submitting = true; const controls = Array.from($('goal-form').querySelectorAll('input,textarea,select,button')); for (const control of controls) control.disabled = true; feedback.textContent = 'Sending your goal to the team…'
  try {
    view.csrfToken = (await api('/api/session')).csrfToken
    const result = await api('/api/goals', { method: 'POST', body: JSON.stringify(body) })
    $('goal-form').reset(); $('goal-options').open = false; view.submissionId = null
    feedback.textContent = `Goal #${result.taskId}: ${labels[result.state] || result.state || 'saved'}.`
    await refresh(); const task = view.tasks.find(t => t.source === 'main' && String(t.id) === String(result.taskId)); if (task) await selectTask(task)
  } catch (error) { feedback.textContent = `${error.message} Your goal is still here. Retrying this unchanged submission will not create a duplicate.`; feedback.classList.add('error') }
  finally { view.submitting = false; for (const control of controls) control.disabled = false }
})
$('resume-worker').addEventListener('click', async () => { $('resume-worker').disabled = true; try { view.csrfToken = (await api('/api/session')).csrfToken; await api('/api/worker', { method: 'POST' }); await refresh() } catch (error) { $('page-error').textContent = error.message; $('page-error').hidden = false } finally { $('resume-worker').disabled = false } })
void refresh(); setInterval(() => { if (!document.hidden) void refresh() }, 5000)
