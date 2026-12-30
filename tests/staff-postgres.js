import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { guideFixture, staffCookie } from './guide-fixture.js'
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
    guideStore.write((sql) => sql.run("UPDATE auth SET staff_role='publisher'")),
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
  assert.equal((await request('surveys/pajulahti', second)).status, 403)
  assert.equal((await request('surveys/kisakallio', second)).status, 404)
  assert.equal((await request('logout', second, {}, { origin: 'https://other.invalid' })).status, 403)
  assert.equal(
    (await request('logout', second, {}, { origin: origin.replace('http:', 'https:') })).status,
    403,
  )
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

test('Named pilot roles have separate read, write, lookup and export boundaries', async () => {
  const role = (name) => staffCookie(server, owner, name)
  const reception = await role('reception'),
    marketing = await role('marketing'),
    publisher = await role('publisher'),
    lead = await role('export-lead')
  const path = 'surveys/pajulahti'
  const call = (cookie, url, body, status = 200) =>
    request(path + url, cookie, body).then(async (response) => {
      assert.equal(response.status, status, url)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      return response.json()
    })
  for (const cookie of [reception, lead]) {
    for (const url of ['guide?preview=1', 'docs/pajulahti', 'docs/shared', 'docs/pajulahti/snapshots'])
      assert.equal((await request(url, cookie)).status, 403)
    for (const url of [
      'docs/pajulahti/save',
      'docs/pajulahti/publish',
      'docs/pajulahti/snapshots/1/undo',
      'upload/start',
    ])
      assert.equal((await request(url, cookie, {})).status, 403)
  }
  for (const cookie of [marketing, publisher, lead]) {
    for (const url of [
      '/lookup',
      '/import',
      '/remove/1',
      '/member',
      '/rotate/1',
      '/tags/1',
      '/remove-member/1',
      '/invitation/1',
      '/access/1',
    ])
      await call(cookie, url, {}, 403)
  }
  for (const cookie of [reception, publisher, lead]) {
    for (const url of ['/programme', '/campaign', '/retry/1', '/cancel/1', '/coupon', '/remove-coupon/1'])
      await call(cookie, url, {}, 403)
  }
  for (const cookie of [reception, publisher, marketing]) await call(cookie, '/export', { campaign: 1 }, 403)
  for (const cookie of [reception, publisher, marketing, lead]) {
    await call(cookie, '/access/1', undefined, 403)
    await call(cookie, '/outbox/1', undefined, 403)
    assert.equal((await request('surveys/kisakallio', cookie)).status, 404)
  }
  assert.equal((await request('docs/pajulahti/save', publisher, {})).status, 403)
  const doc = await (await request('docs/pajulahti', marketing)).json()
  assert.equal((await request('docs/pajulahti/publish', marketing, doc)).status, 403)
  const changed = structuredClone(doc)
  changed.draft.pages[0].title.en = 'Unreviewed replacement'
  assert.equal((await request('docs/pajulahti/publish', publisher, changed)).status, 403)
  assert.equal((await request('docs/pajulahti/save', marketing, changed)).status, 200)
  assert.equal((await request('docs/pajulahti/publish', publisher, doc)).status, 409)
  const email = 'pilot-one@example.invalid'
  const csv =
    'email,checkIn,checkOut,eventCode,tags\n' +
    email +
    ',2026-03-01,2026-03-02,GROUP-A,group-a\npilot-two@example.invalid,2026-03-01,2026-03-02,GROUP-B,group-b'
  await call(reception, '/import', { csv, save: true })
  const person = await call(reception, '/lookup', { email })
  assert.equal(person.stays.length, 1)
  assert.doesNotMatch(JSON.stringify(person), /pilot-two|access|name|answers/)
  const id = person.stays[0].id
  await call(reception, '/access/' + id, { email: 'pilot-two@example.invalid' }, 404)
  assert.match((await call(reception, '/access/' + id, { email })).access, /^[a-f0-9]{12}$/)
  assert.deepEqual(await call(reception, ''), { klubiPreview: true })
  for (const bad of [{ name: 'A' }, { notes: 'private' }, { dob: '2001-01-01' }, { tags: ['diagnosis'] }])
    await call(reception, '/member', { email, tags: [], ...bad }, 422)
  await call(reception, '/tags/' + id, { tags: ['private note'] }, 422)
  await call(reception, '/member', { email, tags: ['group-a'] })
  assert.deepEqual(Object.keys(await call(reception, '/lookup', { email })), ['stays'])
  assert.deepEqual(Object.keys(await call(reception, '/lookup', { email, area: 'members' })), ['members'])
  await call(reception, '/lookup', { email, area: 'all' }, 422)
  const p = {
    code: 'GROUP-A',
    title: 'Group A',
    visible: false,
    url: '',
    body: { fi: 'Harjoitus', en: '', sv: '' },
  }
  await call(marketing, '/programme', { ...p, visible: true }, 403)
  await call(marketing, '/programme', p)
  const before = (await call(publisher, '/releases')).items[0]
  await call(marketing, '/programme', { ...p, title: 'Latest' })
  await call(publisher, '/release', { version: before.version, enabled: true }, 409)
  const { version } = (await call(publisher, '/releases')).items[0]
  await call(marketing, '/release', { version, enabled: true }, 403)
  await call(publisher, '/release', { version, enabled: true })
  await call(marketing, '/programme', p, 403)
  const settings = {
    mode: 'local',
    lang: 'fi',
    subject: 'Kiitos',
    body: 'Hei',
    code: 'GROUP-A',
    from: '',
    until: '',
    date: '2020-01-01',
    offset: 0,
    time: '10:00',
  }
  const preview = await call(marketing, '/campaign', { settings })
  assert.deepEqual(Object.keys(preview).sort(), ['count', 'fingerprint', 'immediate', 'skipped'])
  assert.equal(preview.count, 1)
  const { id: campaign } = await call(marketing, '/campaign', { settings, confirmation: preview.fingerprint })
  // Old text and other historical fields must never leave the database via a report.
  await owner.write((sql) =>
    sql.run(
      'UPDATE invitations SET responded=1,answers=? WHERE campaign=?',
      JSON.stringify({ overall: 5, recommend: 10, comment: 'private history', email }),
      campaign,
    ),
  )
  for (const cookie of [marketing, lead, reception]) {
    const summary = await call(cookie, '')
    assert.doesNotMatch(
      JSON.stringify(summary),
      /pilot-one|pilot-two|@|history|answers|token|responded|access|members|stays|invitations/,
    )
  }
  assert.equal((await call(marketing, '')).campaigns[0].summary.count, 1)
  await call(lead, '/export', { campaign, includeEmails: true }, 422)
  const result = await call(lead, '/export', { campaign })
  assert.deepEqual(result, { csv: '\uFEFFoverall,service,dining,facilities,recommend\r\n5,,,,10' })
  assert.equal((await request('surveys/kisakallio/export', lead, { campaign })).status, 404)
})

test('Staff access is checked again after a queued operation waits for the roster', async () => {
  const account = await provisionStaff(owner, 'add', 'queued.reception', 'reception')
  const cookie = cookieOf(await login({ ...account, password: randomUUID() }))
  let saving
  await owner.write(async (sql) => {
    await sql.get('SELECT pg_advisory_xact_lock(301,1)')
    saving = request('surveys/pajulahti/import', cookie, {
      csv: 'email,checkIn,checkOut\nqueue@example.invalid,2026-01-01,2026-01-02',
      save: true,
    })
    const timeout = Date.now() + 10000
    while (
      !(await owner.read((db) =>
        db.get("SELECT 1 FROM pg_stat_activity WHERE usename=? AND wait_event_type='Lock'", pg.name),
      ))
    ) {
      assert.ok(Date.now() < timeout)
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    await provisionStaff(owner, 'reset', account.username, 'marketing')
  })
  assert.equal((await saving).status, 401)
  assert.equal((await request('surveys/pajulahti', cookie)).status, 401)
  assert.equal(
    (
      await owner.read((sql) =>
        sql.get("SELECT COUNT(*) AS n FROM stays WHERE email='queue@example.invalid'"),
      )
    ).n,
    0,
  )
})
