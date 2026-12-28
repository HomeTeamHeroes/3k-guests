import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { guideFixture, staffCookie } from './guide-fixture.js'
import { createGuideDocuments } from '../guideDocuments.js'

test('Guest caches revalidate publication against the database and never share staff, survey or wallet responses', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'guest-cache-'))
  Object.assign(process.env, { HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir, SECURE_COOKIE: '0' })
  delete process.env.SURVEY_SMTP_HOST
  delete process.env.PHOTO_REUSE_CONFIRMED
  const { server, credentials, guideStore, pg, owner, close } = await guideFixture()
  t.after(async () => {
    await close()
    rmSync(dir, { recursive: true, force: true })
  })
  if (!server.listening) await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port
  const route = '/api/public/guide'
  const proxy = { 'X-Forwarded-Host': 'fictional.example.org' }
  const read = (path, headers = {}) => fetch(base + path, { headers })
  const get = (etag) => read(route, { ...proxy, ...(etag && { 'If-None-Match': etag }) })
  const headers = { 'X-Guide': 'staff', 'Content-Type': 'application/json' }
  const publisher = pg && (await staffCookie(server, owner, 'publisher'))
  const post = (path, data) =>
    fetch(base + '/api/' + path, {
      method: 'POST',
      headers: publisher && path.endsWith('/publish') ? { ...headers, cookie: publisher } : headers,
      body: JSON.stringify(data),
    })
  const login = await post('login', { ...credentials, password: randomUUID() })
  assert.equal(login.status, 200)
  headers.cookie = login.headers.get('set-cookie').split(';')[0]
  const before = await get()
  assert.equal(before.headers.get('cache-control'), 'public, no-cache, must-revalidate')
  assert.equal(before.headers.has('set-cookie'), false)
  const etag = before.headers.get('etag')
  const original = await before.json()
  assert.deepEqual(original, await (await read('/api/guide', proxy)).json())
  assert.equal(original.pajulahti.media.length, 0)
  const local = await read(route)
  assert.match(local.headers.get('cache-control'), /^private/)
  assert.ok((await local.json()).pajulahti.media.length > 0)
  const warm = await get(etag)
  assert.equal(warm.status, 304)
  assert.equal((await warm.text()).length, 0)
  for (const path of [
    '/api/guide?preview=1',
    '/api/docs/pajulahti',
    '/api/session',
    '/api/visit/pajulahti',
    '/api/offers/pajulahti',
    '/api/surveys/pajulahti',
    '/api/content/v1/pajulahti/live',
    '/admin',
    '/survey',
    '/preview/pajulahti',
  ]) {
    assert.equal((await read(path, headers)).headers.get('cache-control'), 'no-store', path)
  }
  assert.equal((await read(route + '?preview=1', headers)).status, 400)
  assert.equal((await read(route, { authorization: 'Bearer sample' })).status, 400)
  let queries = 0,
    transfers = 0,
    offline = false
  const other = createGuideDocuments(
    pg
      ? {
          publications: async (known) => {
            if (offline) throw Error('unavailable')
            queries++
            const records = await guideStore.publications(known)
            transfers += records.filter((row) => row.doc !== null).length
            return records
          },
        }
      : guideStore,
    false,
    !!pg,
  )
  const burst = () => Promise.all(Array.from({ length: 100 }, () => other.publicGuide(false)))
  for (const item of await burst()) assert.equal(item.etag, etag)
  const state = await (await read('/api/docs/pajulahti', headers)).json()
  const marker = randomUUID()
  state.draft.pages.find((page) => page.id === 'home').body.en = marker
  const saved = await (await post('docs/pajulahti/save', state)).json()
  assert.match(await (await read('/api/guide?preview=1', headers)).text(), new RegExp(marker))
  assert.equal((await get(etag)).status, 304)
  assert.deepEqual(await (await read(route, { ...headers, ...proxy })).json(), original)
  for (const item of await burst()) assert.equal(item.etag, etag)
  if (pg) {
    assert.equal(queries, 2)
    assert.equal(transfers, 2)
    t.diagnostic(
      'Two batches of 100 simultaneous reads used two revision queries and transferred two document bodies total.',
    )
  }
  const live = await (await post('docs/pajulahti/publish', saved)).json()
  const changed = await get(etag)
  assert.equal(changed.status, 200)
  const updated = changed.headers.get('etag')
  assert.notEqual(updated, etag)
  assert.ok((await changed.text()).includes(marker))
  assert.equal((await other.publicGuide(false)).etag, updated)
  if (pg) assert.equal(transfers, 3)
  const restore = await (
    await post('docs/pajulahti/restore', { version: live.version, rev: state.history[0].rev })
  ).json()
  assert.equal((await get(updated)).status, 304)
  assert.equal((await post('docs/pajulahti/publish', restore)).status, 200)
  assert.deepEqual(await (await get(updated)).json(), original)
  assert.equal((await other.publicGuide(false)).etag, etag)
  if (pg) {
    offline = true
    await assert.rejects(other.publicGuide(false), /unavailable/)
    offline = false
    assert.equal((await other.publicGuide(false)).etag, etag)
  }
})

test('A request after a publish never joins an earlier reader already inside a query', async () => {
  const started = Promise.withResolvers()
  const finish = Promise.withResolvers()
  let reads = 0
  const documents = createGuideDocuments({
    async publications(known) {
      const first = ++reads === 1
      if (first) {
        started.resolve()
        await finish.promise
      }
      const rev = first ? 1 : 2
      return [{ id: 'shared', rev, doc: known.shared === rev ? null : JSON.stringify({ ui: {}, rev }) }]
    },
  })
  const before = documents.publicGuide(true)
  await started.promise
  const after = await documents.publicGuide(true)
  finish.resolve()
  assert.equal(JSON.parse((await before).body).shared.rev, 1)
  assert.equal(JSON.parse(after.body).shared.rev, 2)
  assert.equal((await documents.publicGuide(true)).etag, after.etag)
})
