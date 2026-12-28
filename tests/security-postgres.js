import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { URI } from 'otpauth'
import sharp from 'sharp'
import jsQR from 'jsqr'
import { guideFixture } from './guide-fixture.js'
import { loginPeer, loginLimiter } from '../loginLimits.js'
import { staffFactor } from '../postgres/mfa.js'
import { deletion } from '../postgres/privacy.js'

if (!process.env.GUIDE_TEST_POSTGRES) throw Error('Provide disposable PostgreSQL')
const dir = mkdtempSync(join(tmpdir(), 'security-fixture-'))
Object.assign(process.env, { HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir, SECURE_COOKIE: '0' })
delete process.env.SURVEY_SMTP_HOST
const mfaKey = randomBytes(32).toString('base64url')
const { owner, server, guideStore, pg, credentials, close } = await guideFixture({ mfaKey })
if (!server.listening) await once(server, 'listening')
after(async () => {
  await close()
  rmSync(dir, { recursive: true, force: true })
})
const origin = 'http://127.0.0.1:' + server.address().port
const post = (path, body, headers = {}) =>
  fetch(origin + '/api/' + path, {
    method: 'POST',
    headers: { 'X-Guide': 'staff', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
const one = (text, ...values) => owner.read((sql) => sql.get(text, ...values))
const run = (text, ...values) => owner.write((sql) => sql.run(text, ...values))

test('Staging requires MFA. Encrypted seeds are account-bound and a concurrent code works only once', async () => {
  assert.throws(() => staffFactor({ GUIDE_PG_ENV: 'staging' }))
  assert.throws(() => staffFactor({ GUIDE_PG_ENV: 'staging', GUIDE_STAFF_MFA_KEY: 'short' }))
  const { username, code, uri } = credentials
  const factor = URI.parse(uri)
  const { mfa_secret } = await one('SELECT mfa_secret FROM auth WHERE username=?', username)
  assert.ok(!mfa_secret.includes(factor.secret.base32))
  assert.throws(() => staffFactor(process.env).verify('another', mfa_secret, null, factor.generate()))
  assert.equal((await (await fetch(origin + '/api/session')).json()).mfa, true)
  const password = randomUUID()
  assert.equal((await post('login', { username, password, code })).status, 401)
  const otp = factor.generate()
  const results = await Promise.all([1, 2].map(() => post('login', { username, password, code, otp })))
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 401])
  assert.equal((await post('login', { username, password, otp })).status, 401)
  assert.equal((await post('login', { username, password })).status, 401)
  const cookie = results
    .find((r) => r.ok)
    .headers.get('set-cookie')
    .split(';')[0]
  const file = join(dir, 'private.png')
  const result = JSON.parse(
    execFileSync(process.execPath, ['scripts/staff.js', 'reset', username, 'editor'], {
      encoding: 'utf8',
      env: { ...process.env, GUIDE_OPERATOR_URL: pg.url, GUIDE_MFA_ENROLLMENT_FILE: file },
    }),
  )
  assert.ok(!result.uri)
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const enrollment = jsQR(new Uint8ClampedArray(data), info.width, info.height)
  assert.ok(enrollment && enrollment.data !== uri)
  assert.equal((await fetch(origin + '/api/docs/pajulahti', { headers: { cookie } })).status, 401)
  assert.equal(
    (
      await post('login', {
        username,
        password,
        code: result.code,
        otp: URI.parse(enrollment.data).generate(),
      })
    ).status,
    200,
  )
})

test('Staff, stay and Klubi limits use separate buckets across instances and ignore untrusted forwarders', async () => {
  const req = {
    socket: { remoteAddress: '127.0.0.1' },
    headers: { 'x-forwarded-for': '192.0.2.1', 'x-vercel-forwarded-for': '192.0.2.2' },
  }
  assert.equal(loginPeer(req), '127.0.0.1')
  assert.equal(loginPeer(req, true), '192.0.2.2')
  assert.throws(() =>
    loginPeer({ ...req, headers: { 'x-vercel-forwarded-for': '192.0.2.1,192.0.2.2' } }, true),
  )
  const email = 'limit@example.org'
  const details = { email, access: 'abcdef123456' }
  for (const [scope, path] of [
    ['visit', 'visit/pajulahti'],
    ['klubi', 'offers/pajulahti/login'],
  ]) {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => post(path, details, { 'x-forwarded-for': '192.0.2.' + i })),
    )
    assert.ok(results.every((r) => r.status === 403))
    assert.equal(await guideStore.write((sql) => loginLimiter(scope)(sql, req, email, Date.now())), null)
    assert.equal((await post(path, details)).status, 429)
    assert.equal((await post(path, { ...details, email: 'other@example.org' })).status, 403)
    assert.ok(await guideStore.write((sql) => loginLimiter(scope)(sql, req, email, Date.now() + 301000)))
  }
  assert.equal((await one("SELECT count(*) AS n FROM login_limits WHERE bucket LIKE '%@%'")).n, 0)
})

test('Erasure is previewed, rejects a stale scope and removes exactly the approved relationships', async () => {
  await run(`INSERT INTO stays(campus,name,email,"checkIn","checkOut",code,access)
    VALUES ('pajulahti','A','a@example.org','2026-01-01','2026-01-02','A','000000000001'),
    ('pajulahti','B','b@example.org','2026-02-01','2026-02-02','B','000000000002')`)
  await run("INSERT INTO campaigns(campus,settings,created) VALUES('pajulahti','{}',0)")
  await run(`INSERT INTO invitations(campaign,stay,code,"checkOut",mode,due,status,title,expires,answers)
    SELECT 1,id,code,"checkOut",'local','2026-02-03T10:00','ready','Camp',1,'{"text":"private"}' FROM stays ORDER BY id`)
  await run("INSERT INTO visit_sessions VALUES('private',1,1)")
  await run("INSERT INTO activity_plans VALUES(1,'[]')")
  await run("INSERT INTO stay_tags VALUES(1,'[]')")
  await run(
    `INSERT INTO klubi_members(name,email,tags,"accessHash") VALUES('A','a@example.org','[]','sample')`,
  )
  await run("INSERT INTO klubi_sessions VALUES('private',1,1)")
  const plan = () => deletion(owner, 'stays-before', '2026-02-01')
  const before = await plan()
  assert.equal(before.stays, 1)
  assert.equal(before.invitations, 1)
  await run('UPDATE invitations SET responded=100 WHERE stay=1')
  await assert.rejects(deletion(owner, 'stays-before', '2026-02-01', before.fingerprint))
  assert.equal((await one('SELECT count(*) AS n FROM stays')).n, 2)
  await deletion(owner, 'stays-before', '2026-02-01', (await plan()).fingerprint)
  for (const table of ['visit_sessions', 'activity_plans', 'stay_tags'])
    assert.equal((await one('SELECT count(*) AS n FROM ' + table)).n, 0)
  assert.equal((await one('SELECT count(*) AS n FROM stays')).n, 1)
  assert.equal((await one('SELECT stay FROM invitations')).stay, 2)
  const expired = await deletion(owner, 'surveys-before', '2026-02-01')
  await deletion(owner, 'surveys-before', '2026-02-01', expired.fingerprint)
  assert.equal((await one('SELECT count(*) AS n FROM invitations')).n, 0)
  const member = await deletion(owner, 'member', '1')
  await deletion(owner, 'member', '1', member.fingerprint)
  assert.equal((await one('SELECT count(*) AS n FROM klubi_sessions')).n, 0)
  await assert.rejects(deletion(owner, 'member', '-1'))
})
