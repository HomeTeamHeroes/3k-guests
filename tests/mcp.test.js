import { guideFixture, staffCookie } from './guide-fixture.js'
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { createContentKey, revokeContentKey } from '../contentKeys.js'
import { contentOrigin, createContentClient } from '../mcp/contentClient.js'

const dir = mkdtempSync(join(tmpdir(), 'pajulahti-mcp-'))
process.env.DATA_DIR = dir
process.env.HOST = '127.0.0.1'
process.env.PORT = '0'
process.env.SECURE_COOKIE = '0'
delete process.env.SURVEY_SMTP_HOST
let publisher
const { server, owner, close, credentials, pg } = await guideFixture()
if (!server.listening) await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
const entry = join(import.meta.dirname, '../scripts/content-mcp.js')
const execute = promisify(execFile)
const staff = { 'X-Guide': 'staff', 'Content-Type': 'application/json' }
const requests = []
// Capture the original request before Express strips the mounted router prefix.
server.prependListener('request', (req) => {
  if (req.headers.authorization || req.url.startsWith('/api/content/')) {
    requests.push({
      method: req.method,
      url: req.url,
      staff: !!(req.headers.cookie || req.headers['x-guide']),
    })
  }
})
const clients = []
let codex, claude, copilot

async function asStaff(path = '', data) {
  const res = await fetch(origin + '/api/docs/pajulahti' + path, {
    headers: publisher && path === '/publish' ? { ...staff, cookie: publisher } : staff,
    method: data ? 'POST' : 'GET',
    body: data && JSON.stringify(data),
  })
  assert.equal(res.status, 200)
  return res.json()
}
const live = async () => (await (await fetch(origin + '/api/guide')).json()).pajulahti
const tools = async (client) => (await client.listTools()).tools
const names = async (client) => (await tools(client)).map((tool) => tool.name).sort()
const call = (client, name, args = {}) => client.callTool({ name, arguments: args })
async function run(client, name, args) {
  const result = await call(client, name, args)
  assert.ok(!result.isError, result.content[0].text)
  assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text))
  return result.structuredContent
}
async function denied(client, name, args) {
  const result = await call(client, name, args)
  assert.equal(result.isError, true, name)
  return result.structuredContent
}

// Launch real stdio processes from the generated client settings, resolving their secret placeholders locally.
async function configuration(kind, key) {
  const { stdout, stderr } = await execute(process.execPath, [entry, '--config', kind], {
    cwd: dir,
    windowsHide: true,
    env: {
      ...process.env,
      GUIDE_CONTENT_ORIGIN: origin,
      GUIDE_CONTENT_TOKEN: key.token,
      PAJULAHTI_CLAUDE_TOKEN: key.token,
      PAJULAHTI_COPILOT_TOKEN: key.token,
    },
  })
  assert.equal(stderr, '')
  assert.ok(!stdout.includes(key.token))
  if (kind === 'codex') {
    assert.match(stdout, /^\[mcp_servers\.pajulahti\]/)
    assert.match(stdout, /\[mcp_servers\.pajulahti\.env\]/)
    const option = (name) =>
      JSON.parse(
        stdout
          .split('\n')
          .find((l) => l.startsWith(name + ' = '))
          .split(' = ')[1],
      )
    assert.deepEqual(option('env_vars'), ['GUIDE_CONTENT_TOKEN'])
    return {
      command: option('command'),
      args: option('args'),
      env: { GUIDE_CONTENT_ORIGIN: option('GUIDE_CONTENT_ORIGIN') },
    }
  }
  const config = JSON.parse(stdout)
  const settings = (config.mcpServers || config.servers).pajulahti
  assert.equal(settings.type, 'stdio')
  if (kind === 'claude') {
    assert.equal(config.mcpServers.pajulahti.env.GUIDE_CONTENT_TOKEN, '${PAJULAHTI_CLAUDE_TOKEN}')
  } else if (kind === 'copilot') {
    assert.equal(config.mcpServers.pajulahti.env.GUIDE_CONTENT_TOKEN, '${PAJULAHTI_COPILOT_TOKEN}')
    assert.deepEqual(settings.tools, ['*'])
  } else {
    assert.equal(settings.env.GUIDE_CONTENT_TOKEN, '${input:pajulahti-token}')
    assert.equal(config.inputs[0].id, 'pajulahti-token')
    assert.equal(config.inputs[0].password, true)
  }
  return settings
}

async function connect(key, kind) {
  const config = kind
    ? await configuration(kind, key)
    : { command: process.execPath, args: [entry], env: { GUIDE_CONTENT_ORIGIN: origin } }
  assert.equal(config.env.GUIDE_CONTENT_ORIGIN, origin)
  const transport = new StdioClientTransport({
    command: config.command,
    args: config.args,
    cwd: dir,
    stderr: 'pipe',
    env: { ...config.env, GUIDE_CONTENT_TOKEN: key.token },
  })
  let diagnostics = ''
  transport.stderr.on('data', (data) => {
    diagnostics += data
  })
  const client = new Client({ name: 'test-' + (kind || 'reader'), version: '1.0.0' })
  clients.push({ client, check: () => assert.equal(diagnostics, '') })
  await client.connect(transport)
  return client
}

before(async () => {
  const login = await fetch(origin + '/api/login', {
    headers: staff,
    method: 'POST',
    body: JSON.stringify({ ...credentials, password: randomUUID() }),
  })
  assert.equal(login.status, 200)
  if (pg) publisher = await staffCookie(server, owner, 'publisher')
  staff.cookie = login.headers.get('set-cookie').split(';')[0]
  ;[codex, claude, copilot] = await Promise.all(
    ['codex', 'claude', 'copilot'].map(async (kind) =>
      connect(await createContentKey(owner, kind, { draftWrite: true }), kind),
    ),
  )
})

after(async () => {
  await Promise.all(clients.map(({ client }) => client.close()))
  await close()
  rmSync(dir, { recursive: true, force: true })
  for (const { check } of clients) check()
  const allowed = new Set([
    'GET /api/content/v1/pajulahti/draft',
    'GET /api/content/v1/pajulahti/live',
    'GET /api/content/v1/scopes',
    'PATCH /api/content/v1/pajulahti/draft',
    'POST /api/content/v1/pajulahti/validate',
  ])
  for (const req of requests) {
    assert.ok(allowed.has(req.method + ' ' + req.url))
    assert.equal(req.staff, false)
  }
})

const breakfast = { pageId: 'home', sectionId: 'today', itemId: 'breakfast' }
const title = (en) => ({ pageId: 'home', field: 'title', value: { en } })
const batch = (version, en) => ({ version, changes: [title(en)] })

test('All three client configurations negotiate six Pajulahti tools with a single draft write', async () => {
  for (const client of [codex, claude, copilot]) {
    assert.deepEqual(await names(client), [
      'get_draft',
      'get_published_content',
      'list_campuses',
      'save_draft_changes',
      'search_content',
      'validate_changes',
    ])
    const list = await tools(client)
    const writes = list.filter((t) => !t.annotations.readOnlyHint)
    assert.deepEqual(
      writes.map((t) => t.name),
      ['save_draft_changes'],
    )
    assert.deepEqual(writes[0].inputSchema.required, ['version', 'changes'])
    assert.equal(writes[0].inputSchema.additionalProperties, false)
    assert.deepEqual(await run(client, 'list_campuses'), {
      scopes: [{ id: 'pajulahti', permissions: ['content:read', 'draft:read', 'draft:write'] }],
    })
  }
  assert.deepEqual((await run(codex, 'get_published_content')).live, await live())
  const staffState = await asStaff()
  const draft = await run(claude, 'get_draft')
  assert.deepEqual(draft, { scope: 'pajulahti', version: staffState.version, draft: staffState.draft })
  const card = await run(copilot, 'get_draft', breakfast)
  assert.equal(card.draft.id, 'breakfast')
  assert.equal(card.version, draft.version)
  assert.equal(
    (await run(codex, 'get_published_content', { pageId: 'home', sectionId: 'today' })).live.id,
    'today',
  )
})

test('Read-only keys discover only permitted tools and lose access immediately on revocation or expiry', async () => {
  const publicKey = await createContentKey(owner, 'Live')
  const draftKey = await createContentKey(owner, 'Draft', { draft: true })
  const reader = await connect(publicKey, 'vscode')
  const reviewer = await connect(draftKey)
  const readTools = ['get_published_content', 'list_campuses', 'search_content']
  assert.deepEqual(await names(reader), readTools)
  assert.deepEqual(await names(reviewer), ['get_draft', ...readTools])
  const { version } = await run(reviewer, 'get_draft', breakfast)
  const query = { source: 'draft', query: 'Aamiainen' }
  assert.ok((await run(reviewer, 'search_content', query)).matches.some((m) => m.itemId === 'breakfast'))
  await denied(reader, 'get_draft')
  await denied(reader, 'search_content', query)
  for (const client of [reader, reviewer]) {
    for (const name of ['validate_changes', 'save_draft_changes'])
      await denied(client, name, batch(version, 'No'))
  }
  await revokeContentKey(owner, publicKey.id)
  await owner.write((sql) => sql.run('UPDATE content_keys SET expires=0 WHERE id=?', draftKey.id))
  assert.equal((await denied(reader, 'get_published_content')).status, 401)
  assert.equal((await denied(reviewer, 'search_content', query)).status, 401)
  assert.equal((await asStaff()).version, version)
})

test('No arbitrary requests, other campuses, staff actions, full drafts or malformed edits reach the API', async () => {
  const state = await asStaff()
  const count = requests.length
  for (const name of ['publish', 'restore', 'undo', 'list_snapshots', 'list_guests', 'send_email', 'fetch'])
    await denied(codex, name, {})
  await denied(codex, 'get_draft', { scope: 'kisakallio' })
  await denied(codex, 'get_published_content', { url: '/api/docs/shared' })
  await denied(codex, 'get_draft', { itemId: 'breakfast' })
  await denied(codex, 'search_content', { source: 'shared', query: 'password' })
  for (const args of [
    { version: state.version, draft: state.draft },
    { changes: [title('X')] },
    { ...batch(state.version, 'X'), publish: true },
    { version: state.version, changes: [{ ...breakfast, field: 'hidden', value: true }] },
    { version: state.version, changes: [{ ...title('X'), value: { de: 'Neuer Text' } }] },
  ])
    await denied(claude, 'save_draft_changes', args)
  assert.equal(requests.length, count)
  const bad = {
    version: state.version,
    changes: [title('X'), { ...breakfast, field: 'times', day: 'sun', value: { en: 'Closed' } }],
  }
  const failure = await denied(copilot, 'save_draft_changes', bad)
  assert.equal(failure.error, 'invalidDay')
  assert.equal(failure.index, 1)
  assert.deepEqual(await asStaff(), state)
})

test('Validation, draft-only edits, schedule search and staff recovery use the same Content API workflow', async () => {
  const before = await asStaff()
  const guest = await live()
  const original = await asStaff('/snapshots')
  const date = '2028-12-24'
  const args = {
    version: before.version,
    changes: [
      title('Winter opening hours'),
      {
        ...breakfast,
        field: 'exceptions',
        date,
        value: { fi: 'Jouluaaton aamiainen', en: 'Christmas Eve buffet', sv: 'Julaftonsfrukost' },
      },
    ],
  }
  const check = await run(codex, 'validate_changes', args)
  assert.equal(check.saved, false)
  assert.equal(check.changes.length, 2)
  assert.deepEqual(await asStaff('/snapshots'), original)
  const saved = await run(codex, 'save_draft_changes', args)
  assert.deepEqual(saved, { ...check, saved: true, version: before.version + 1 })
  const noop = await run(codex, 'save_draft_changes', { ...args, version: saved.version })
  assert.deepEqual(noop, { scope: 'pajulahti', version: saved.version, saved: false, changes: [] })
  assert.deepEqual(await live(), guest)
  assert.deepEqual((await asStaff()).history, before.history)
  const other = await run(claude, 'get_draft', breakfast)
  assert.equal(other.draft.exceptions[date].en, 'Christmas Eve buffet')
  assert.equal(other.draft.exceptions[date].sv, 'Julaftonsfrukost')
  assert.equal(other.version, saved.version)
  const query = { query: 'jouluaaton AAMIAINEN' }
  assert.equal((await run(copilot, 'search_content', query)).total, 0)
  const found = await run(copilot, 'search_content', { ...query, source: 'draft' })
  assert.equal(found.version, saved.version)
  assert.deepEqual(found.matches, [
    { ...breakfast, field: 'exceptions', date, lang: 'fi', excerpt: 'Jouluaaton aamiainen' },
  ])
  const dates = await run(copilot, 'search_content', { query: date, source: 'draft' })
  assert.equal(dates.matches[0].date, date)
  const first = await run(claude, 'search_content', { query: 'a', limit: 1 })
  assert.equal(first.nextOffset, 1)
  const next = await run(claude, 'search_content', { query: 'a', limit: 1, offset: first.nextOffset })
  assert.notDeepEqual(first.matches, next.matches)
  const index = await asStaff('/snapshots')
  assert.equal(index.snapshots.length, original.snapshots.length + 1)
  const snapshot = index.snapshots[0]
  assert.equal(snapshot.author, 'codex')
  assert.equal(snapshot.changeCount, 2)
  const recovered = await asStaff('/snapshots/' + snapshot.id + '/undo', { version: saved.version })
  assert.deepEqual(recovered.draft, before.draft)
  assert.deepEqual(await live(), guest)
})

test('Two assistants racing on a version get one save and one conflict, with no automatic retry', async () => {
  const { version } = await asStaff()
  const before = await asStaff('/snapshots')
  const issued = requests.length
  const results = await Promise.all(
    [claude, copilot].map((client, i) =>
      call(client, 'save_draft_changes', batch(version, 'Concurrent edit ' + i)),
    ),
  )
  assert.equal(results.filter((r) => r.isError).length, 1)
  const winner = results.findIndex((r) => !r.isError)
  const failure = results[1 - winner].structuredContent
  assert.equal(failure.error, 'conflict')
  assert.equal(failure.status, 409)
  assert.equal(failure.version, version + 1)
  assert.equal(requests.slice(issued).filter((r) => r.method === 'PATCH').length, 2)
  const index = await asStaff('/snapshots')
  assert.equal(index.snapshots.length, before.snapshots.length + 1)
  assert.equal(index.snapshots[0].author, ['claude', 'copilot'][winner])
  const state = await asStaff()
  assert.equal(state.draft.pages.find((p) => p.id === 'home').title.en, 'Concurrent edit ' + winner)
  assert.equal(state.version, version + 1)
})

test('A staff save invalidates a validated batch and only staff can publish the reviewed version', async () => {
  const prior = await asStaff()
  const args = batch(prior.version, 'Outdated wording')
  await run(copilot, 'validate_changes', args)
  prior.draft.pages.find((p) => p.id === 'home').title.en = 'Staff wording'
  const staffEdit = await asStaff('/save', prior)
  for (const name of ['validate_changes', 'save_draft_changes']) {
    const failure = await denied(copilot, name, args)
    assert.equal(failure.status, 409)
    assert.equal(failure.version, staffEdit.version)
  }
  await denied(copilot, 'publish', { version: staffEdit.version })
  assert.deepEqual(await asStaff(), staffEdit)
  const published = await asStaff('/publish', staffEdit)
  assert.equal(published.history.length, prior.history.length + 1)
  assert.equal((await run(codex, 'get_published_content', { pageId: 'home' })).live.title.en, 'Staff wording')
})

test('A Codex title edit leaves legacy data untouched and one staff undo restores the exact draft', async (t) => {
  const stored = async () =>
    (await owner.read((sql) => sql.get("SELECT draft FROM docs WHERE id='pajulahti'"))).draft
  const replace = (draft) =>
    owner.write((sql) => sql.run("UPDATE docs SET draft=? WHERE id='pajulahti'", draft))
  const initial = await stored()
  t.after(() => replace(initial))
  const legacy = JSON.parse(initial)
  const home = legacy.pages.find((p) => p.id === 'home')
  const activities = home.sections.find((s) => s.id === 'activities')
  activities.title.en = 'Activities and extra services'
  delete activities.items.find((i) => i.id === 'gym').times
  const [, arrival, help, club] = legacy.menu
  const web = legacy.pages.find((p) => p.id === 'services').sections[0].items.pop()
  legacy.menu = [
    arrival,
    help,
    club,
    { id: 'website', title: { fi: 'Verkkosivu', en: 'Website' }, icon: 'Globe', target: web.target },
  ]
  // Keep the older key order and formatting observable even if the data compares equal.
  home.title = { en: home.title.en, fi: home.title.fi }
  const raw = JSON.stringify(legacy, null, 2)
  await replace(raw)

  const before = await asStaff()
  const guest = await live()
  const draft = await run(codex, 'get_draft')
  assert.deepEqual(draft.draft, before.draft)
  assert.equal(draft.draft.menu[0].id, 'home')
  const shown = draft.draft.pages.find((p) => p.id === 'home').sections.find((s) => s.id === 'activities')
  assert.ok(shown.items.find((i) => i.id === 'gym').times.length)
  assert.notEqual(shown.title.en, activities.title.en)
  const fi = home.title.fi + ' · Esikatselu'
  const args = { version: draft.version, changes: [{ pageId: 'home', field: 'title', value: { fi } }] }
  const checked = await run(codex, 'validate_changes', args)
  assert.equal(checked.saved, false)
  assert.ok((await stored()) === raw)
  const saved = await run(codex, 'save_draft_changes', args)
  assert.deepEqual(saved.changes, [{ pageId: 'home', field: 'title', languages: ['fi'] }])
  assert.equal(saved.version, draft.version + 1)
  home.title.fi = fi
  home.title.needsReview = ['en']
  assert.deepEqual(JSON.parse(await stored()), legacy)
  const snapshot = (await asStaff('/snapshots')).snapshots[0]
  assert.equal(snapshot.version, saved.version)
  assert.ok(
    (await owner.read((sql) => sql.get('SELECT original FROM draft_snapshots WHERE id=?', snapshot.id)))
      .original === raw,
  )
  const preview = await (await fetch(origin + '/api/guide?preview=1', { headers: staff })).json()
  assert.equal(preview.pajulahti.pages.find((p) => p.id === 'home').title.fi, fi)
  assert.deepEqual(await live(), guest)
  const undone = await asStaff('/snapshots/' + snapshot.id + '/undo', { version: saved.version })
  assert.ok(
    (await stored()) === raw,
    'Undo must restore the exact original JSON, including whitespace and key order',
  )
  assert.deepEqual(undone, { ...before, version: saved.version + 1 })
  assert.equal((await asStaff('/snapshots')).snapshots[0].status, 'undone')
  assert.deepEqual(await live(), guest)
})

test('MCP rejects a batch that would create or remove a display-only legacy schedule', async (t) => {
  const stored = async () =>
    (await owner.read((sql) => sql.get("SELECT draft FROM docs WHERE id='pajulahti'"))).draft
  const replace = (draft) =>
    owner.write((sql) => sql.run("UPDATE docs SET draft=? WHERE id='pajulahti'", draft))
  const initial = await stored()
  t.after(() => replace(initial))
  const legacy = JSON.parse(initial)
  const home = legacy.pages.find((p) => p.id === 'home')
  const activities = home.sections.find((s) => s.id === 'activities')
  delete activities.items.find((i) => i.id === 'gym').times
  const original = JSON.stringify(legacy)
  await replace(original)
  const gym = { pageId: 'home', sectionId: 'activities', itemId: 'gym' }
  const { version, draft } = await run(claude, 'get_draft', gym)
  assert.equal(draft.times.length, 1)
  const index = await asStaff('/snapshots')
  for (const change of [
    { ...gym, field: 'times', day: 'daily', value: { fi: '10–18' } },
    { ...gym, field: 'title', value: { en: 'Our new gym' } },
  ]) {
    const args = { version, changes: [title('Must stay unchanged'), change] }
    for (const tool of ['validate_changes', 'save_draft_changes']) {
      const error = await denied(claude, tool, args)
      assert.equal(error.status, 422)
      assert.equal(error.error, 'legacyConflict')
      assert.match(error.message, /staff/)
    }
  }
  assert.ok((await stored()) === original)
  assert.deepEqual(await asStaff('/snapshots'), index)
})

test('MCP rejects unsafe origins and missing credentials without exposing secrets or following redirects', async (t) => {
  const key = await createContentKey(owner, 'Boundary check')
  for (const bad of [
    'http://guest.example.org',
    'https://guest.example.org/admin',
    'https://a:b@example.org',
    'https://guest.example.org/?token=' + key.token,
    'file:///tmp/server',
    'https://guest.example.org/#secret',
  ])
    assert.throws(
      () => contentOrigin(bad),
      (error) => !error.message.includes(key.token),
    )
  assert.equal(contentOrigin('https://guest.example.org/'), 'https://guest.example.org')
  assert.equal(contentOrigin('http://[::1]:4173'), 'http://[::1]:4173')
  await assert.rejects(
    execute(process.execPath, [entry], {
      env: { ...process.env, GUIDE_CONTENT_ORIGIN: origin, GUIDE_CONTENT_TOKEN: '' },
      windowsHide: true,
    }),
    (error) => error.code === 1 && error.stdout === '' && error.stderr.includes('GUIDE_CONTENT_TOKEN'),
  )
  const hits = []
  const stub = createServer((req, res) => {
    hits.push(req.url)
    if (hits.length === 1) res.writeHead(307, { Location: '/api/docs/pajulahti/publish' }).end()
    else res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: key.token }))
  })
  stub.listen(0, '127.0.0.1')
  await once(stub, 'listening')
  t.after(() => {
    stub.close()
    stub.closeAllConnections()
  })
  const api = createContentClient('http://127.0.0.1:' + stub.address().port, key.token)
  await assert.rejects(api.scopes(), (error) => error.result.error === 'unavailable')
  await assert.rejects(
    api.scopes(),
    (error) => error.result.status === 403 && !JSON.stringify(error.result).includes(key.token),
  )
  assert.deepEqual(hits, ['/api/content/v1/scopes', '/api/content/v1/scopes'])
})
