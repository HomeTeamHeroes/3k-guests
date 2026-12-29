import { guideFixture, staffCookie } from './guide-fixture.js'
import { sqliteStore } from '../guideStore.js'
import sharp from 'sharp'
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  authenticateContentKey,
  createContentKey,
  installContentKeys,
  revokeContentKey,
} from '../contentKeys.js'
import { staffBodyLimit } from '../guideDocuments.js'

const dir = mkdtempSync(join(tmpdir(), 'guide-content-'))
process.env.DATA_DIR = dir
process.env.HOST = '127.0.0.1'
process.env.PORT = '0'
process.env.SECURE_COOKIE = '0'
delete process.env.PHOTO_REUSE_CONFIRMED
delete process.env.SURVEY_SMTP_HOST
const { server, db, owner, pg, close, credentials } = await guideFixture()
const one = (text, ...args) => owner.read((sql) => sql.get(text, ...args))
const all = (text, ...args) => owner.read((sql) => sql.all(text, ...args))
const run = (text, ...args) => owner.write((sql) => sql.run(text, ...args))
if (!server.listening) await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const api = '/api/content/v1/'
const campus = 'pajulahti'
const staff = { 'X-Guide': 'staff', 'Content-Type': 'application/json' }
const auth = (key) => ({ Authorization: 'Bearer ' + key.token })
const get = (path, headers) => fetch(host + path, { headers })
let publisher
const post = (path, data) =>
  fetch(host + path, {
    method: 'POST',
    headers: publisher && path.endsWith('/publish') ? { ...staff, cookie: publisher } : staff,
    body: JSON.stringify(data),
  })
const edit = (body, headers, { validate = false, scope = campus } = {}) =>
  fetch(host + api + scope + (validate ? '/validate' : '/draft'), {
    method: validate ? 'POST' : 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
const pageText = (en) => ({ pageId: 'home', field: 'body', value: { en } })
const staffDoc = () => json(get('/api/docs/pajulahti', staff))
const cli = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, [join(import.meta.dirname, '../scripts/content-key.js'), ...args], {
      encoding: 'utf8',
      env: pg ? { ...process.env, GUIDE_OPERATOR_URL: pg.url } : process.env,
      stdio: 'pipe',
    }),
  )

async function json(response, status = 200) {
  const res = await response
  assert.equal(res.status, status)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  return res.json()
}

before(async () => {
  if (pg) publisher = await staffCookie(server, owner, 'publisher')
  const login = await post('/api/login', { ...credentials, password: randomUUID() })
  assert.equal(login.status, 200)
  staff.cookie = login.headers.get('set-cookie').split(';')[0]
})
after(async () => {
  await close()
  rmSync(dir, { recursive: true, force: true })
})

test('Only an active bearer key authenticates, even with a valid staff session', async () => {
  const key = await createContentKey(owner, 'Expired', { draft: true })
  await run('UPDATE content_keys SET expires=? WHERE id=?', Date.now(), key.id)
  for (const headers of [
    {},
    staff,
    auth(key),
    { Authorization: 'Basic ' + key.token },
    { ...staff, Authorization: 'Bearer 3k_content_' + '0'.repeat(64) },
  ]) {
    const res = await get(api + 'scopes', headers)
    assert.match(res.headers.get('www-authenticate'), /^Bearer /)
    assert.deepEqual(await json(res, 401), { error: 'unauthorized' })
  }
  const active = await createContentKey(owner, 'Header only', { draft: true })
  for (const path of ['pajulahti/live', 'pajulahti/draft']) {
    await json(get(api + path + '?token=' + active.token, staff), 401)
    await json(get(api + path, { cookie: 'guide=' + active.token }), 401)
  }
})

test('The operator CLI issues, lists and revokes independent keys without storing or reprinting tokens', async () => {
  const first = cli('create', 'Published guide')
  const second = cli('create', 'Draft reader', '--draft', '--days', '7')
  assert.match(first.token, /^3k_content_[a-f0-9]{64}$/)
  assert.notEqual(first.token, second.token)
  assert.equal(Date.parse(first.expires) - Date.parse(first.created), 30 * 86400000)
  assert.equal(Date.parse(second.expires) - Date.parse(second.created), 7 * 86400000)
  const stored = await one('SELECT * FROM content_keys WHERE id=?', second.id)
  assert.ok(!JSON.stringify(stored).includes(second.token))
  const keys = cli('list')
  assert.ok(keys.every((item) => !('token' in item) && !('tokenHash' in item)))
  assert.deepEqual(keys.find((item) => item.id === second.id).permissions, ['content:read', 'draft:read'])
  assert.throws(() => cli('create', 'Invalid duration', '--days', '0'))
  assert.throws(() => cli('create', 'Invalid permission', '--write'))
  assert.equal((await one('SELECT count(*) AS total FROM content_keys')).total, keys.length)
  await json(get(api + 'pajulahti/draft', auth(second)))
  assert.deepEqual(cli('revoke', String(second.id)), { id: second.id, revoked: true })
  await json(get(api + 'pajulahti/draft', auth(second)), 401)
  await json(get(api + 'scopes', auth(first)))
})

test('Scopes and permissions are enforced separately from staff access and other campuses', async () => {
  for (const draft of [false, true]) {
    const headers = auth(await createContentKey(owner, 'Reader', { draft }))
    const permissions = draft ? ['content:read', 'draft:read'] : ['content:read']
    assert.deepEqual(await json(get(api + 'scopes', headers)), { scopes: [{ id: campus, permissions }] })
    for (const scope of ['shared', 'kisakallio', 'unknown']) {
      for (const view of ['live', 'draft']) {
        assert.deepEqual(await json(get(api + scope + '/' + view, headers), 403), { error: 'forbidden' })
      }
    }
    await json(get(api + 'pajulahti/draft', { ...staff, ...headers }), draft ? 200 : 403)
    for (const path of ['pajulahti/history', 'pajulahti/preview', 'keys', 'surveys/pajulahti'])
      await json(get(api + path, headers), 404)
  }
})

test('Live reads match the public Pajulahti guide including Swedish and starter photo restrictions', async () => {
  const headers = auth(await createContentKey(owner, 'Published only'))
  for (const proxy of [{}, { 'X-Forwarded-Host': 'guests.example.org' }]) {
    const { pajulahti } = await json(get('/api/guide', proxy))
    const data = await json(get(api + 'pajulahti/live?preview=1', { ...proxy, ...headers }))
    assert.deepEqual(data, { scope: campus, live: pajulahti })
    assert.ok(data.live.name.sv)
    if (proxy['X-Forwarded-Host']) assert.equal(data.live.media.length, 0)
  }
})

test('Even a draft writer cannot publish, access staff history or use guest, survey, mail or upload operations', async () => {
  const headers = auth(await createContentKey(owner, 'Editor', { draftWrite: true }))
  const snapshot = () => all('SELECT * FROM docs ORDER BY id')
  const before = await snapshot()
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS', 'HEAD']) {
    const res = await fetch(host + api + 'pajulahti/draft', { method, headers: { ...staff, ...headers } })
    assert.equal(res.status, 405)
    assert.equal(res.headers.get('allow'), 'GET, PATCH')
  }
  for (const [path, status] of [
    ['live', 405],
    ['publish', 404],
    ['restore', 404],
    ['history', 404],
  ]) {
    for (const method of ['PATCH', 'POST']) {
      const res = await fetch(host + api + 'pajulahti/' + path, { method, headers: { ...staff, ...headers } })
      assert.equal(res.status, status)
    }
  }
  for (const credentials of [headers, { ...staff, ...headers }]) {
    for (const path of [
      'docs/pajulahti',
      'guide?preview=1',
      'surveys/pajulahti',
      'surveys/pajulahti/outbox/1',
    ])
      assert.equal((await get('/api/' + path, credentials)).status, 403)
    for (const path of [
      'docs/pajulahti/save',
      'docs/pajulahti/publish',
      'docs/pajulahti/restore',
      'upload',
      'surveys/pajulahti/import',
      'surveys/pajulahti/member',
      'surveys/pajulahti/campaign',
    ]) {
      const res = await fetch(host + '/api/' + path, { method: 'POST', headers: credentials })
      assert.equal(res.status, 403)
    }
  }
  assert.deepEqual(await snapshot(), before)
})

test('Staff save, preview, publish and restore are reflected in the correct views without leaking history', async () => {
  const headers = auth(await createContentKey(owner, 'Review', { draft: true }))
  const state = () => json(get('/api/docs/pajulahti', staff))
  const draft = () => json(get(api + 'pajulahti/draft', headers))
  const live = () => json(get(api + 'pajulahti/live', headers))
  const original = await state()
  const initialLive = await live()
  const edited = structuredClone(original.draft)
  edited.pages.find((p) => p.id === 'home').body.en = 'Unpublished pilot update'
  edited.pages.push({
    id: 'hidden-test',
    title: { fi: 'Piilossa', en: 'Private page' },
    photo: '',
    body: { fi: '', en: '' },
    sections: [],
    hidden: true,
  })
  const saved = await json(post('/api/docs/pajulahti/save', { version: original.version, draft: edited }))
  assert.equal(saved.version, original.version + 1)
  assert.deepEqual(await draft(), { scope: campus, version: saved.version, draft: saved.draft })
  assert.deepEqual(await live(), initialLive)
  const preview = await json(get('/api/guide?preview=1', staff))
  assert.equal(preview.pajulahti.pages.find((p) => p.id === 'home').body.en, 'Unpublished pilot update')
  assert.ok(!preview.pajulahti.pages.some((p) => p.id === 'hidden-test'))
  await json(post('/api/docs/pajulahti/publish', original), 409)
  await json(post('/api/docs/pajulahti/save', { version: saved.version, draft: {} }), 422)
  assert.deepEqual(await state(), saved)
  const published = await json(post('/api/docs/pajulahti/publish', saved))
  assert.equal(published.history.length, original.history.length + 1)
  assert.deepEqual((await live()).live, preview.pajulahti)
  const restored = await json(
    post('/api/docs/pajulahti/restore', {
      version: published.version,
      rev: original.history[0].rev,
    }),
  )
  assert.equal(restored.version, published.version + 1)
  assert.deepEqual((await draft()).draft, original.draft)
  assert.deepEqual((await live()).live, preview.pajulahti)
})

test('Upgrading the read-only database preserves existing tokens without granting writes', async (t) => {
  const old = new DatabaseSync(':memory:')
  t.after(() => old.close())
  installContentKeys(old)
  const reader = await createContentKey(sqliteStore(old), 'Pre-upgrade reader', { draft: true })
  old.exec('ALTER TABLE content_keys DROP COLUMN draftWrite')
  installContentKeys(old)
  installContentKeys(old)
  const access = await authenticateContentKey(sqliteStore(old), auth(reader).Authorization)
  assert.deepEqual(access.permissions, ['content:read', 'draft:read'])
})

test('Draft changes and validation require a current Pajulahti writer regardless of staff cookies', async () => {
  const original = await staffDoc()
  const request = { version: original.version, changes: [pageText('Permission check')] }
  const reader = await createContentKey(owner, 'Read drafts', { draft: true })
  const publicOnly = await createContentKey(owner, 'Read live')
  const writer = cli('create', 'Pajulahti editor', '--draft-write')
  const expired = await createContentKey(owner, 'Expired writer', { draftWrite: true })
  await run('UPDATE content_keys SET expires=? WHERE id=?', Date.now(), expired.id)
  assert.deepEqual(writer.permissions, ['content:read', 'draft:read', 'draft:write'])
  assert.deepEqual((await json(get(api + 'scopes', auth(writer)))).scopes, [
    { id: campus, permissions: writer.permissions },
  ])
  for (const validate of [true, false]) {
    for (const headers of [{}, staff, auth(expired)]) await json(edit(request, headers, { validate }), 401)
    for (const key of [reader, publicOnly])
      await json(edit(request, { ...staff, ...auth(key) }, { validate }), 403)
    for (const scope of ['shared', 'kisakallio', 'invalid'])
      await json(edit(request, auth(writer), { validate, scope }), 403)
  }
  await revokeContentKey(owner, writer.id)
  await json(edit(request, auth(writer)), 401)
  assert.deepEqual(await staffDoc(), original)
})

test('Validation and targeted edits preserve other fields, publication history and other campuses', async () => {
  const headers = auth(await createContentKey(owner, 'Editor', { draftWrite: true }))
  const original = await staffDoc()
  const otherDocs = () => all('SELECT * FROM docs WHERE id<>? ORDER BY id', campus)
  const others = await otherDocs()
  const live = await json(get('/api/guide'))
  const meal = { pageId: 'home', sectionId: 'today', itemId: 'breakfast' }
  const sauna = { pageId: 'home', sectionId: 'activities', itemId: 'saunas' }
  const changes = [
    pageText('A new introduction for guests'),
    { pageId: 'home', sectionId: 'today', field: 'title', value: { fi: 'Päivän ateriat' } },
    { ...meal, field: 'times', day: 'daily', value: { en: '07:30–10:00' } },
    { ...meal, field: 'exceptions', date: '2027-01-02', value: { en: 'Brunch only' } },
    { ...meal, field: 'exceptions', date: '2027-01-04', value: { fi: 'Suljettu', en: 'Closed' } },
    { ...sauna, field: 'cta', value: { en: 'Check the sauna schedule' } },
    { ...sauna, field: 'times', day: 'wed', value: { fi: '17.00–20.00' } },
    { pageId: 'home', sectionId: 'events', itemId: 'christmas', field: 'eventStart', value: '2026-12-24' },
  ]
  const request = { version: original.version, changes }
  const check = await json(edit(request, headers, { validate: true }))
  assert.equal(check.saved, false)
  assert.equal(check.version, original.version)
  assert.deepEqual(await staffDoc(), original)
  const saved = await json(edit(request, headers))
  assert.equal(saved.saved, true)
  assert.equal(saved.version, original.version + 1)
  assert.equal(saved.scope, campus)
  assert.equal(saved.changes.length, changes.length)
  assert.deepEqual(saved.changes, check.changes)
  assert.deepEqual(saved.changes[0], { pageId: 'home', field: 'body', languages: ['en'] })
  const expected = structuredClone(original.draft)
  const home = expected.pages.find((p) => p.id === 'home')
  const section = (id) => home.sections.find((s) => s.id === id)
  const breakfast = section('today').items.find((i) => i.id === 'breakfast')
  const saunas = section('activities').items.find((i) => i.id === 'saunas')
  home.body.en = 'A new introduction for guests'
  section('today').title.fi = 'Päivän ateriat'
  section('today').title.needsReview = ['en', 'sv']
  breakfast.times[0].en = '07:30–10:00'
  breakfast.exceptions['2027-01-02'].en = 'Brunch only'
  breakfast.exceptions['2027-01-04'] = { fi: 'Suljettu', en: 'Closed' }
  saunas.cta.en = 'Check the sauna schedule'
  saunas.times[2].fi = '17.00–20.00'
  saunas.times[2].needsReview = ['en', 'sv']
  section('events').items.find((i) => i.id === 'christmas').eventStart = '2026-12-24'
  assert.deepEqual(await staffDoc(), { ...original, draft: expected, version: saved.version })
  const preview = await json(get('/api/guide?preview=1', staff))
  assert.equal(preview.pajulahti.pages.find((p) => p.id === 'home').body.en, home.body.en)
  assert.deepEqual(await json(get('/api/guide')), live)
  assert.deepEqual(await otherDocs(), others)
  const unchanged = await json(edit({ version: saved.version, changes }, headers))
  assert.deepEqual(unchanged, { scope: campus, saved: false, changes: [], version: saved.version })
})

test('Bad inputs, duplicate fields and missing IDs reject the entire batch without touching the draft', async () => {
  const headers = auth(await createContentKey(owner, 'Editor', { draftWrite: true }))
  const original = await staffDoc()
  const { version } = original
  const valid = pageText('Do not save this partial change')
  const meal = { pageId: 'home', sectionId: 'today', itemId: 'breakfast' }
  for (const body of [
    { version, draft: original.draft },
    { version, changes: [valid], publish: true },
    { changes: [valid] },
    { version: String(version), changes: [valid] },
    { version, changes: [] },
    { version, changes: Array(101).fill(valid) },
    { version, changes: [valid, valid] },
    { version, changes: [valid, { ...valid, pageId: 'map' }] },
    { version, changes: [valid, { ...meal, field: 'hidden', value: true }] },
    { version, changes: [valid, { ...meal, field: 'target', value: 'https://example.org' }] },
    { version, changes: [{ ...valid, value: { de: 'Neuer Text' } }] },
    { version, changes: [{ ...valid, itemId: 'call' }] },
    { version, changes: [pageText('a'.repeat(8001))] },
    { version, changes: [{ ...valid, path: 'pages/0/body' }] },
    { version, changes: [{ ...meal, field: 'times', day: 'wed', value: { en: 'Closed' } }] },
    { version, changes: [{ ...meal, field: 'exceptions', date: '2027-02-29', value: { en: 'Closed' } }] },
    {
      version,
      changes: [
        valid,
        { ...meal, field: 'from', value: '2027-01-03' },
        { ...meal, field: 'until', value: '2027-01-02' },
      ],
    },
  ])
    await json(edit(body, headers), 422)
  for (const validate of [true, false]) {
    const missing = { ...meal, sectionId: 'activities', field: 'title', value: { fi: 'Aamiainen' } }
    const res = edit({ version, changes: [valid, missing] }, headers, { validate })
    assert.deepEqual(await json(res, 404), { error: 'missingTarget', index: 1 })
  }
  await json(edit({ version, changes: [valid] }, { ...headers, 'Content-Type': 'text/plain' }), 415)
  await json(edit({ version, changes: [pageText('x'.repeat(270000))] }, headers), 413)
  assert.deepEqual(await staffDoc(), original)
})

test('Two writers with one version have exactly one winner, even on different targets', async () => {
  const writers = await Promise.all(
    ['A', 'B'].map(async (name) => auth(await createContentKey(owner, name, { draftWrite: true }))),
  )
  const original = await staffDoc()
  const requests = [
    { version: original.version, changes: [pageText('First writer')] },
    {
      version: original.version,
      changes: [{ pageId: 'help', field: 'title', value: { en: 'Second writer' } }],
    },
  ]
  const responses = await Promise.all(requests.map((request, i) => edit(request, writers[i])))
  assert.deepEqual(responses.map((res) => res.status).sort(), [200, 409])
  const winner = responses.findIndex((res) => res.ok)
  const version = original.version + 1
  assert.equal((await json(responses[winner])).version, version)
  assert.deepEqual(await json(responses[1 - winner], 409), { error: 'conflict', version })
  const expected = structuredClone(original.draft)
  if (winner === 0) expected.pages.find((p) => p.id === 'home').body.en = 'First writer'
  else expected.pages.find((p) => p.id === 'help').title.en = 'Second writer'
  assert.deepEqual(await staffDoc(), { ...original, draft: expected, version })
})

test('Staff saves invalidate checked edits, and only staff can publish after reviewing the new version', async () => {
  const headers = auth(await createContentKey(owner, 'Editor', { draftWrite: true }))
  const prior = await staffDoc()
  const pending = { version: prior.version, changes: [pageText('Reviewed copy')] }
  await json(edit(pending, headers, { validate: true }))
  prior.draft.pages.find((p) => p.id === 'home').body.fi = 'Vastaanoton muutos'
  const staffSave = await json(post('/api/docs/pajulahti/save', prior))
  for (const validate of [false, true])
    assert.deepEqual(await json(edit(pending, headers, { validate }), 409), {
      error: 'conflict',
      version: staffSave.version,
    })
  assert.deepEqual(await staffDoc(), staffSave)
  const fresh = await json(get(api + 'pajulahti/draft', headers))
  const saved = await json(edit({ ...pending, version: fresh.version }, headers))
  assert.equal(saved.version, staffSave.version + 1)
  await json(post('/api/docs/pajulahti/save', staffSave), 409)
  await json(post('/api/docs/pajulahti/publish', staffSave), 409)
  const reviewed = await staffDoc()
  const expected = { fi: 'Vastaanoton muutos', en: 'Reviewed copy' }
  assert.deepEqual(reviewed.draft.pages.find((p) => p.id === 'home').body, expected)
  const published = await json(post('/api/docs/pajulahti/publish', reviewed))
  assert.equal(published.history.length, prior.history.length + 1)
  const { live } = await json(get(api + 'pajulahti/live', headers))
  assert.equal(live.pages.find((p) => p.id === 'home').body.en, expected.en)
  await json(edit({ ...pending, version: reviewed.version }, headers), 409)
})

test('A small edit cannot grow the draft beyond what the staff editor can publish', async (t) => {
  const headers = auth(await createContentKey(owner, 'Editor', { draftWrite: true }))
  const row = async () => await one('SELECT draft,version FROM docs WHERE id=?', campus)
  const original = await row()
  const replace = (...args) => run('UPDATE docs SET draft=?,version=? WHERE id=?', ...args)
  t.after(() => replace(original.draft, original.version, campus))
  const draft = JSON.parse(original.draft)
  let bytes = Buffer.byteLength(original.draft)
  while (bytes < staffBodyLimit - 10000) {
    const page = {
      id: 'large-' + draft.pages.length,
      title: { fi: '', en: '' },
      body: { fi: 'a'.repeat(7800), en: '' },
      photo: '',
      sections: [],
    }
    draft.pages.push(page)
    bytes += Buffer.byteLength(JSON.stringify(page)) + 1
  }
  await replace(JSON.stringify(draft), original.version, campus)
  const before = await row()
  const change = pageText('Ä'.repeat(8000))
  for (const validate of [true, false]) {
    const res = edit({ version: before.version, changes: [change] }, headers, { validate })
    assert.deepEqual(await json(res, 413), { error: 'draftTooLarge' })
  }
  assert.deepEqual(await row(), before)
})

const snapshotsPath = '/api/docs/pajulahti/snapshots'
const snapshots = () => json(get(snapshotsPath, staff))
const compare = (id) => json(get(snapshotsPath + '/' + id, staff))
const undo = (id, version, status) => json(post(snapshotsPath + '/' + id + '/undo', { version }), status)
const homePage = (doc) => doc.draft.pages.find((p) => p.id === 'home')
const breakfast = { pageId: 'home', sectionId: 'today', itemId: 'breakfast' }

test('Legacy display values stay read-only during no-ops, targeted edits and selective undo', async (t) => {
  const headers = auth(await createContentKey(owner, 'Legacy editor', { draftWrite: true }))
  const stored = async () => (await one('SELECT draft FROM docs WHERE id=?', campus)).draft
  const replace = (...args) => run('UPDATE docs SET draft=? WHERE id=?', ...args)
  const initial = await stored()
  t.after(() => replace(initial, campus))
  const legacy = JSON.parse(initial)
  const activities = (draft) => homePage({ draft }).sections.find((s) => s.id === 'activities')
  const old = 'Activities and extra services'
  activities(legacy).title.en = old
  delete activities(legacy).items.find((i) => i.id === 'gym').times
  const raw = JSON.stringify(legacy)
  await replace(raw, campus)
  const before = await staffDoc()
  const visible = activities(before.draft).title.en
  assert.notEqual(visible, old)
  const title = (en) => ({ pageId: 'home', sectionId: 'activities', field: 'title', value: { en } })
  const index = await snapshots()
  const noOp = await json(edit({ version: before.version, changes: [title(visible)] }, headers))
  assert.deepEqual(noOp.changes, [])
  assert.equal(noOp.saved, false)
  assert.deepEqual(await snapshots(), index)
  assert.ok((await stored()) === raw)

  const updated = 'Choose an activity'
  const first = await json(edit({ version: before.version, changes: [title(updated)] }, headers))
  const firstId = (await snapshots()).snapshots[0].id
  assert.deepEqual((await compare(firstId)).changes[0].values, [
    { lang: 'en', before: visible, after: updated },
  ])
  const expected = structuredClone(legacy)
  activities(expected).title.en = updated
  assert.deepEqual(JSON.parse(await stored()), expected)
  const later = pageText('A separate change to keep')
  const second = await json(edit({ version: first.version, changes: [later] }, headers))
  await undo(firstId, first.version, 409)
  const recovered = await undo(firstId, second.version)
  homePage({ draft: legacy }).body.en = later.value.en
  assert.deepEqual(JSON.parse(await stored()), legacy)
  assert.equal(activities(recovered.draft).title.en, visible)
  assert.equal(homePage(recovered).body.en, later.value.en)
  const secondId = (await snapshots()).snapshots[0].id
  await undo(secondId, recovered.version)
  assert.ok((await stored()) === raw)
})

test('A Swedish-only draft edit previews privately and undo restores the exact implicit translation', async () => {
  const before = await staffDoc()
  const headers = auth(await createContentKey(owner, 'Swedish editor', { draftWrite: true }))
  const live = await json(get('/api/guide'))
  const sv = 'En ny hälsning till våra gäster'
  const changes = [{ pageId: 'home', field: 'title', value: { sv } }]
  const saved = await json(edit({ version: before.version, changes }, headers))
  const state = await staffDoc()
  assert.deepEqual(homePage(state).title, { ...homePage(before).title, sv })
  const preview = await json(get('/api/guide?preview=1', staff))
  assert.equal(preview.pajulahti.pages.find((p) => p.id === 'home').title.sv, sv)
  assert.deepEqual(await json(get('/api/guide')), live)
  const { id } = (await snapshots()).snapshots[0]
  assert.deepEqual((await compare(id)).changes[0].values, [
    { lang: 'sv', before: homePage(before).title.sv ?? null, after: sv },
  ])
  assert.deepEqual((await undo(id, saved.version)).draft, before.draft)
})

test('A snapshot storage failure rolls back the assistant save and version together', async (t) => {
  const headers = auth(await createContentKey(owner, 'Recovery check', { draftWrite: true }))
  const before = await staffDoc()
  const review = await snapshots()
  await refuseInsert(t, 'draft_snapshots')
  const response = await edit({ version: before.version, changes: [pageText('Must roll back')] }, headers)
  assert.equal(response.ok, false)
  assert.deepEqual(await staffDoc(), before)
  assert.deepEqual(await snapshots(), review)
})

test('Only a successful change creates a private snapshot with original content and accurate comparisons', async () => {
  const key = await createContentKey(owner, 'Marketing assistant', { draftWrite: true })
  const headers = auth(key)
  const before = await staffDoc()
  const { version } = before
  const original = await snapshots()
  const live = await json(get('/api/guide'))
  const staffDraft = structuredClone(before)
  homePage(staffDraft).body.en = 'Reception notes, still unpublished'
  const saved = await json(post('/api/docs/pajulahti/save', staffDraft))
  // Snapshots preserve the stored bytes, including legacy fields omitted from the pilot projection.
  const stored = await one('SELECT draft FROM docs WHERE id=?', campus)
  assert.deepEqual((await staffDoc()).draft, saved.draft)
  const changes = [
    pageText('Welcome to the autumn programme'),
    { ...breakfast, field: 'times', day: 'daily', value: { fi: '9.00–10.00' } },
    { ...breakfast, field: 'exceptions', date: '2027-10-15', value: { fi: 'Suljettu', en: 'Closed' } },
    { ...breakfast, field: 'until', value: '2028-01-01' },
  ]
  const batch = { version: saved.version, changes }
  await json(edit(batch, headers, { validate: true }))
  await json(edit({ version, changes }, headers), 409)
  await json(edit({ ...batch, changes: [pageText('Reception notes, still unpublished')] }, headers))
  await json(edit({ ...batch, changes: [...changes, { ...changes[0], pageId: 'missing' }] }, headers), 404)
  assert.deepEqual((await snapshots()).snapshots, original.snapshots)
  const patch = await json(edit(batch, headers))
  assert.equal(patch.saved, true)
  assert.ok(!JSON.stringify(patch).includes(key.label))
  const index = await snapshots()
  assert.equal(index.snapshots.length, original.snapshots.length + 1)
  const latest = index.snapshots[0]
  assert.equal(latest.version, patch.version)
  assert.equal(latest.author, key.label)
  assert.equal(latest.changeCount, 4)
  assert.equal(latest.status, 'pending')
  assert.ok(!('original' in latest) && !('changes' in latest))
  const row = await one('SELECT * FROM draft_snapshots WHERE id=?', latest.id)
  assert.equal(row.original, stored.draft)
  assert.equal(row.keyId, key.id)
  assert.ok(!JSON.stringify(row).includes(key.token))
  await revokeContentKey(owner, key.id)
  const review = await compare(latest.id)
  assert.equal(review.blocked, null)
  assert.equal(review.snapshot.author, key.label)
  assert.deepEqual(review.changes[0].values, [
    { lang: 'en', before: 'Reception notes, still unpublished', after: changes[0].value.en },
  ])
  assert.equal(review.changes[1].day, 'daily')
  assert.deepEqual(
    review.changes[1].trail.map((n) => n.id),
    ['home', 'today', 'breakfast'],
  )
  assert.deepEqual(review.changes[2].values, [
    { lang: 'fi', before: null, after: 'Suljettu' },
    { lang: 'en', before: null, after: 'Closed' },
  ])
  assert.deepEqual(review.changes[3].values, [{ lang: null, before: null, after: '2028-01-01' }])
  assert.deepEqual(await snapshots(), index)
  const reversed = await undo(latest.id, patch.version)
  assert.deepEqual(reversed, { ...saved, version: patch.version + 1 })
  assert.deepEqual(await json(get('/api/guide')), live)
  const archived = await compare(latest.id)
  assert.equal(archived.snapshot.status, 'undone')
  assert.equal(archived.snapshot.closedVersion, reversed.version)
  assert.equal(archived.blocked, 'closed')
  assert.deepEqual(archived.changes, review.changes)
  await undo(latest.id, reversed.version, 409)
  assert.deepEqual(await staffDoc(), reversed)
})

test('Snapshots and undo are restricted to authenticated Pajulahti staff, including when credentials mix', async () => {
  const headers = auth(await createContentKey(owner, 'Writer', { draftWrite: true }))
  const before = await staffDoc()
  const saved = await json(edit({ version: before.version, changes: [pageText('Private edit')] }, headers))
  const { id } = (await snapshots()).snapshots[0]
  for (const credentials of [{}, headers, { ...staff, ...headers }]) {
    const status = credentials.Authorization ? 403 : 401
    for (const suffix of ['', '/' + id])
      assert.equal((await get(snapshotsPath + suffix, credentials)).status, status)
    const res = await fetch(host + snapshotsPath + '/' + id + '/undo', {
      method: 'POST',
      headers: { 'X-Guide': 'staff', 'Content-Type': 'application/json', ...credentials },
      body: JSON.stringify({ version: saved.version }),
    })
    assert.equal(res.status, status)
  }
  for (const scope of ['shared', 'kisakallio']) {
    await json(get('/api/docs/' + scope + '/snapshots/' + id, staff), 404)
    await json(post('/api/docs/' + scope + '/snapshots/' + id + '/undo', { version: saved.version }), 404)
  }
  assert.equal(
    (
      await fetch(host + snapshotsPath + '/' + id + '/undo', {
        method: 'POST',
        headers: { cookie: staff.cookie },
      })
    ).status,
    403,
  )
  await json(get(api + 'pajulahti/snapshots', headers), 404)
  await json(get(snapshotsPath + '/missing', staff), 404)
  await undo(999999, saved.version, 404)
  await json(post(snapshotsPath + '/' + id + '/undo', { version: saved.version, draft: before.draft }), 422)
  const draft = await json(get(api + 'pajulahti/draft', headers))
  assert.deepEqual(Object.keys(draft).sort(), ['draft', 'scope', 'version'])
  assert.equal(draft.version, saved.version)
  await undo(id, saved.version)
})

test('Undo rejects a stale review, then preserves unrelated staff edits and reordered cards', async () => {
  const before = await staffDoc()
  const headers = auth(await createContentKey(owner, 'Assistant', { draftWrite: true }))
  const changes = [
    pageText('Temporary text'),
    { ...breakfast, field: 'title', value: { en: 'Morning buffet' } },
    { ...breakfast, field: 'exceptions', date: '2027-08-08', value: { en: 'Sunday hours' } },
  ]
  await json(edit({ version: before.version, changes }, headers))
  const { id } = (await snapshots()).snapshots[0]
  const modified = await staffDoc()
  const adjust = (doc) => {
    homePage(doc).body.fi = 'Henkilökunnan uusi teksti'
    const items = homePage(doc).sections.find((s) => s.id === 'today').items
    items.reverse()
    const row = items.find((item) => item.id === 'breakfast')
    row.exceptions['2027-08-08'] = { en: '', ...row.exceptions['2027-08-08'], fi: 'Sunnuntain aukioloajat' }
  }
  adjust(modified)
  const staffSave = await json(post('/api/docs/pajulahti/save', modified))
  assert.deepEqual(await undo(id, modified.version, 409), { error: 'conflict' })
  assert.deepEqual(await staffDoc(), staffSave)
  assert.equal((await compare(id)).blocked, null)
  const reversed = await undo(id, staffSave.version)
  adjust(before)
  // The restored English text predates the later Finnish edit.
  homePage(before).body.needsReview = ['en']
  assert.deepEqual(reversed.draft, before.draft)
  assert.deepEqual(reversed.history, before.history)
  await json(edit({ version: staffSave.version, changes }, headers), 409)
})

test('Overlapping edits block the whole undo until newer changes are undone', async () => {
  const headers = auth(await createContentKey(owner, 'Writer', { draftWrite: true }))
  const before = await staffDoc()
  const changes = [pageText('First wording'), { ...breakfast, field: 'title', value: { en: 'Early meal' } }]
  const a = await json(edit({ version: before.version, changes }, headers))
  const b = await json(edit({ version: a.version, changes: [pageText('Later wording')] }, headers))
  const [latest, first] = (await snapshots()).snapshots
  const original = await staffDoc()
  const review = await compare(first.id)
  assert.equal(review.blocked, 'overlap')
  assert.equal(review.changes[0].values[0].current, 'Later wording')
  assert.equal(review.changes[1].conflict, false)
  assert.deepEqual(await undo(first.id, b.version, 409), { error: 'undoBlocked' })
  assert.deepEqual(await staffDoc(), original)
  const reverted = await undo(latest.id, b.version)
  assert.equal((await compare(first.id)).blocked, null)
  assert.deepEqual((await undo(first.id, reverted.version)).draft, before.draft)
})

test('Publishing and restoring close the affected batches without removing their comparisons', async () => {
  const headers = auth(await createContentKey(owner, 'Editor', { draftWrite: true }))
  for (const action of ['publish', 'restore']) {
    const before = await staffDoc()
    const changes = [pageText('Copy before ' + action)]
    await json(edit({ version: before.version, changes }, headers))
    const { id } = (await snapshots()).snapshots[0]
    const edited = await staffDoc()
    const saved = await json(post('/api/docs/pajulahti/' + action, { ...edited, rev: before.history[0].rev }))
    const review = await compare(id)
    assert.equal(review.snapshot.status, action === 'publish' ? 'published' : 'restored')
    assert.equal(review.changes[0].values[0].after, changes[0].value.en)
    await undo(id, saved.version, 409)
    assert.deepEqual(await staffDoc(), saved)
  }
})

test('Undo never creates an invalid date range or recreates a card removed by staff', async () => {
  const headers = auth(await createContentKey(owner, 'Timetable editor', { draftWrite: true }))
  const today = (doc) => homePage(doc).sections.find((section) => section.id === 'today')
  const meal = (doc) => today(doc).items.find((item) => item.id === breakfast.itemId)
  const before = await staffDoc()
  Object.assign(meal(before), { from: '2027-01-01', until: '2027-01-10' })
  const saved = await json(post('/api/docs/pajulahti/save', before))
  const changes = [pageText('Winter menu'), { ...breakfast, field: 'until', value: '2027-01-31' }]
  await json(edit({ version: saved.version, changes }, headers))
  const { id } = (await snapshots()).snapshots[0]
  const staffEdit = await staffDoc()
  meal(staffEdit).from = '2027-01-20'
  const later = await json(post('/api/docs/pajulahti/save', staffEdit))
  assert.equal((await compare(id)).blocked, 'incompatible')
  await undo(id, later.version, 409)
  assert.deepEqual(await staffDoc(), later)

  today(later).items = today(later).items.filter((item) => item.id !== breakfast.itemId)
  const removed = await json(post('/api/docs/pajulahti/save', later))
  const review = await compare(id)
  assert.equal(review.blocked, 'overlap')
  assert.equal(review.changes[1].values[0].current, null)
  await undo(id, removed.version, 409)
  assert.deepEqual(await staffDoc(), removed)
  assert.equal((await snapshots()).snapshots[0].status, 'pending')
})

async function refuseInsert(t, table) {
  if (pg) {
    await run(`ALTER TABLE ${table} ADD CONSTRAINT refuse_insert CHECK (false) NOT VALID`)
    t.after(() => run(`ALTER TABLE ${table} DROP CONSTRAINT refuse_insert`))
  } else {
    db.exec(`CREATE TEMP TRIGGER refuse_insert BEFORE INSERT ON ${table}
      BEGIN SELECT RAISE(ABORT, 'Simulated storage failure'); END`)
    t.after(() => db.exec('DROP TRIGGER refuse_insert'))
  }
}
test('Failed publication rolls back the live copy, draft, history and snapshot closure', async (t) => {
  const headers = auth(await createContentKey(owner, 'Rollback test', { draftWrite: true }))
  const { version } = await staffDoc()
  await json(edit({ version, changes: [pageText('Keep me private')] }, headers))
  const state = await staffDoc()
  const pending = await snapshots()
  const live = await json(get('/api/guide'))
  await refuseInsert(t, 'history')
  assert.equal((await post('/api/docs/pajulahti/publish', state)).ok, false)
  assert.deepEqual(await staffDoc(), state)
  assert.deepEqual(await snapshots(), pending)
  assert.deepEqual(await json(get('/api/guide')), live)
})

test('Staff publish and restore contend for a single version while guests read committed content', async () => {
  const draft = await staffDoc()
  const live = await json(get('/api/guide'))
  homePage(draft).body.en = 'Race winner publication'
  const before = await json(post('/api/docs/pajulahti/save', draft))
  const race = () =>
    Promise.all([
      post('/api/docs/pajulahti/publish', before),
      post('/api/docs/pajulahti/restore', { version: before.version, rev: before.history.at(-1).rev }),
    ])
  let requests
  if (pg) {
    await owner.write(async (sql) => {
      await sql.get('SELECT id FROM docs WHERE id=? FOR UPDATE', campus)
      requests = race()
      // Confirm two distinct HTTP transactions are queued on the document lock.
      const timeout = Date.now() + 10000
      for (;;) {
        const { waiting } = await one(
          "SELECT count(DISTINCT pid) AS waiting FROM pg_stat_activity WHERE datname=current_database() AND usename=? AND wait_event_type='Lock'",
          pg.name,
        )
        if (waiting === 2) break
        assert.ok(Date.now() < timeout, 'expected two simultaneous blocked clients')
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      assert.deepEqual(await json(get('/api/guide')), live)
    })
  } else requests = race()
  const responses = await requests
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409])
  const winner = await json(responses.find((r) => r.ok))
  assert.equal(winner.version, before.version + 1)
  assert.deepEqual(await staffDoc(), winner)
  assert.equal(winner.history.length, before.history.length + Number(responses[0].ok))
  const after = await json(get('/api/guide'))
  if (responses[0].ok) assert.equal(homePage({ draft: after.pajulahti }).body.en, 'Race winner publication')
  else assert.deepEqual(after, live)
})

test('Guest access to a private upload follows publication and withdrawal', async () => {
  const image = await sharp({ create: { width: 10, height: 10, channels: 3, background: 'blue' } })
    .png()
    .toBuffer()
  const response = await fetch(host + '/api/upload', {
    method: 'POST',
    headers: { ...staff, 'Content-Type': 'image/png' },
    body: image,
  })
  assert.equal(response.status, 200)
  const { src } = await response.json()
  const doc = await staffDoc()
  const previous = doc.draft.media[0].src
  doc.draft.media[0].src = src
  const path = '/api/docs/pajulahti/'
  const saved = await json(post(path + 'save', doc))
  assert.equal((await get(src)).status, 404)
  assert.equal((await get(src, staff)).status, 200)
  await json(get('/api/guide?preview=1'), 401)
  const published = await json(post(path + 'publish', saved))
  assert.equal((await get(src)).status, 200)
  published.draft.media[0].src = previous
  homePage(published).body.en = 'Withdrawn upload ' + src
  const withdrawal = await json(post(path + 'save', published))
  await json(post(path + 'publish', withdrawal))
  assert.equal((await get(src)).status, 404)
  assert.equal((await get(src, staff)).status, 200)
})
