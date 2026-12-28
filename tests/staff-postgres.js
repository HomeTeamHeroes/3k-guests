import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { guideFixture } from './guide-fixture.js'
import { provisionStaff } from '../postgres/staff.js'

if (!process.env.GUIDE_TEST_POSTGRES) throw new Error('Provide a disposable PostgreSQL cluster')
const dir = mkdtempSync(join(tmpdir(), 'staff-test-'))
Object.assign(process.env, { HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir, SECURE_COOKIE: '0' })
delete process.env.SURVEY_SMTP_HOST
const { server, db, owner, guideStore, pg, credentials, close } = await guideFixture()
if (!server.listening) await once(server, 'listening')
after(async () => {
  await close()
  rmSync(dir, { recursive: true, force: true })
})
const origin = 'http://127.0.0.1:' + server.address().port
const request = (path, cookie = '', data, headers = {}) =>
  fetch(origin + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { cookie, 'x-guide': 'staff', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data),
  })
const login = (body, cookie) => request('login', cookie, body)
function cookieOf(res) {
  assert.equal(res.status, 200)
  const value = res.headers.get('set-cookie')
  assert.match(value, /HttpOnly/)
  assert.match(value, /SameSite=Strict/)
  return value.split(';')[0]
}

test('Operator setup is single-use, mandatory and bound to the named account', async () => {
  assert.equal(existsSync(join(dir, 'admin-setup.txt')), false)
  assert.equal(db, null)
  assert.equal(existsSync(join(dir, 'guide.sqlite')), false)
  await assert.rejects(provisionStaff(guideStore, 'add', 'other', 'publisher'), { code: '42501' })
  await assert.rejects(
    guideStore.write((sql) => sql.run('UPDATE auth SET publish=true')),
    { code: '42501' },
  )
  const password = randomUUID()
  const { username, code } = credentials
  assert.equal((await login({ username, password })).status, 401)
  const race = await Promise.all([login({ username, password, code }), login({ username, password, code })])
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 401])
  const first = cookieOf(race.find((r) => r.ok))
  const row = await owner.read((sql) => sql.get('SELECT * FROM auth WHERE username=?', username))
  assert.equal(row.setup, null)
  assert.equal(row.setup_expires, null)
  assert.notEqual(row.hash, password)
  const second = cookieOf(await login({ username, password }, first))
  assert.notEqual(second, first)
  assert.equal((await request('docs/pajulahti', first)).status, 401)
  assert.equal((await request('surveys/pajulahti', second)).status, 200)
  assert.equal((await request('surveys/kisakallio', second)).status, 404)
  assert.equal((await request('logout', second, {}, { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await request('logout', second, {}, { origin: origin.replace('http:', 'https:') })).status, 403)
  assert.equal((await request('logout', second, {})).status, 200)
  assert.equal((await request('docs/pajulahti', second)).status, 401)
})

test('Editor can save and preview but cannot publish or access surveys. Reset and disable invalidate all sessions', async () => {
  const operator = (...args) =>
    JSON.parse(
      execFileSync(process.execPath, [join(import.meta.dirname, '../scripts/staff.js'), ...args], {
        env: { ...process.env, GUIDE_OPERATOR_URL: pg.url },
        encoding: 'utf8',
      }),
    )
  const { username, code } = operator('add', 'test.writer', 'editor')
  const password = randomUUID()
  const editor = cookieOf(await login({ username, code, password }))
  const second = cookieOf(await login({ username, password }))
  const path = 'docs/pajulahti'
  const state = await (await request(path, editor)).json()
  const saved = await request(path + '/save', editor, state)
  assert.equal(saved.status, 200)
  assert.equal((await request('guide?preview=1', editor)).status, 200)
  assert.equal((await request(path + '/publish', editor, await saved.json())).status, 403)
  assert.equal((await request('docs/kisakallio', editor)).status, 404)
  assert.equal((await request('surveys/pajulahti', editor)).status, 403)
  assert.equal((await request('surveys/pajulahti/member', editor, {})).status, 403)
  const reset = operator('reset', username, 'publisher')
  assert.equal((await request(path, editor)).status, 401)
  assert.equal((await request(path, second)).status, 401)
  assert.equal((await login({ username, password })).status, 401)
  const publisher = cookieOf(await login({ username, code: reset.code, password: randomUUID() }))
  assert.equal((await request('surveys/pajulahti', publisher)).status, 403)
  const current = await (await request(path, publisher)).json()
  assert.equal((await request(path + '/publish', publisher, current)).status, 200)
  operator('disable', username)
  assert.equal((await request(path, publisher)).status, 401)
})

test('Expired codes and sessions fail. Concurrent failures share a rate limit without blocking another account', async () => {
  const expired = await provisionStaff(owner, 'add', 'expired', 'editor')
  await owner.write((sql) => sql.run('UPDATE auth SET setup_expires=0 WHERE username=?', expired.username))
  assert.equal((await login({ ...expired, password: randomUUID() })).status, 401)
  const attempts = await Promise.all(
    Array.from({ length: 9 }, (_, i) =>
      request(
        'login',
        '',
        { username: 'unknown', password: randomUUID() },
        { 'x-forwarded-for': '192.0.2.' + i },
      ),
    ),
  )
  assert.deepEqual(attempts.map((r) => r.status).sort(), [...Array(8).fill(401), 429])
  const good = await provisionStaff(owner, 'add', 'current', 'editor')
  const cookie = cookieOf(await login({ ...good, password: randomUUID() }))
  await owner.write((sql) => sql.run('UPDATE sessions SET expires=0'))
  assert.equal((await request('guide?preview=1', cookie)).status, 401)
})

test('Disabling a publisher while a publication waits cancels the queued write', async () => {
  const account = await provisionStaff(owner, 'add', 'queued', 'publisher')
  const cookie = cookieOf(await login({ ...account, password: randomUUID() }))
  const state = await (await request('docs/pajulahti', cookie)).json()
  let publish
  await owner.write(async (sql) => {
    await sql.get("SELECT id FROM docs WHERE id='pajulahti' FOR UPDATE")
    publish = request('docs/pajulahti/publish', cookie, state)
    const timeout = Date.now() + 10000
    while (
      !(await owner.read((db) =>
        db.get("SELECT 1 FROM pg_stat_activity WHERE usename=? AND wait_event_type='Lock'", pg.name),
      ))
    ) {
      assert.ok(Date.now() < timeout)
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    await provisionStaff(owner, 'disable', account.username)
  })
  assert.equal((await publish).status, 401)
  const { version } = await owner.read((sql) => sql.get("SELECT version FROM docs WHERE id='pajulahti'"))
  assert.equal(version, state.version)
})
