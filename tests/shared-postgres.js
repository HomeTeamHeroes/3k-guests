import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, request } from 'node:http'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { URI } from 'otpauth'
import pg from 'pg'
import { staffFactor } from '../postgres/mfa.js'
import { freshPostgres } from './guide-fixture.js'
import { checkSharedRedemption } from './shared-redemption.js'
import { postgresConfig } from '../postgres/store.js'
import { digest } from '../surveyQueue.js'

const file = (f) => readFileSync('postgres/' + f + '.sql', 'utf8')
const campuses = ['pajulahti', 'kisakallio']
const email = () => 'test-' + randomBytes(12).toString('hex') + '@klubi.example.invalid'

async function checkRemoval(db, clients, id, managed) {
  // Both campuses used the same coupon number. No current offer is needed to read the original receipt.
  const receipts = []
  for (const [i, campus] of campuses.entries()) {
    const title = { fi: 'Etu ' + campus, en: 'Benefit ' + campus }
    const benefit = (i + 1) * 10 + '%'
    const usedAt = 1000 + i
    await db.query('INSERT INTO klubi.legacy(campus,old_id,member) VALUES($1,$2,$3)', [campus, id + 100, id])
    await db.query(
      'INSERT INTO klubi.coupon_uses(campus,coupon,member,used_at,title,benefit) VALUES($1,2,$2,$3,$4,$5)',
      [campus, id, usedAt, title, benefit],
    )
    receipts.push({ id: 2, title, benefit, usedAt })
  }
  const lookup = async ({ api, admin }) => (await api(admin + 'lookup', { id })).members
  const original = await lookup(clients[0])
  assert.equal(original[0].managed, managed)
  assert.equal(original[0].id, id)
  assert.deepEqual(
    original[0].receipts.slice(0, 2),
    receipts.map(({ title, usedAt }, i) => ({ campus: campuses[i], title, usedAt })).reverse(),
  )
  const route = (campus) => 'surveys/' + campus + '/remove-member/'
  for (const [i, { api }] of clients.entries()) {
    const path = route(campuses[i])
    await api(path + id, {}, 401, '')
    await api(route(campuses[1 - i]) + id, {}, 404)
    assert.deepEqual(await api(path + id, {}, 403), { error: 'forbidden' })
    assert.deepEqual(await api(path + id, { sharedKlubi: false }, 403), { error: 'forbidden' })
    assert.deepEqual(await api(path + 99999, {}, 403), { error: 'forbidden' })
    const mappings = await db.query('SELECT campus FROM klubi.legacy WHERE member=$1 AND old_id=$2', [
      id,
      id + 100,
    ])
    assert.deepEqual(mappings.rows.map((r) => r.campus).sort(), [...campuses].sort())
    for (const [j, host] of clients.entries()) {
      assert.deepEqual(await lookup(host), original)
      const { account, used } = await host.api(host.offers)
      assert.equal(account.id, id)
      assert.equal(account.marketing, false)
      assert.deepEqual(account.receipts, original[0].receipts)
      assert.deepEqual(used.find((r) => r.id === 2), receipts[j])
    }
  }
}

async function checkReimport(source, other, format) {
  const row = {
    externalId: 'withdrawal-' + format,
    email: email(),
    firstName: 'Test',
    lastName: 'Member',
    marketing: 'granted',
    marketingAt: '2025-01-01T10:00:00Z',
    wording: 'sample',
  }
  const batches = {
    api: { rows: [row] },
    csv: { csv: Object.keys(row).join(',') + '\n' + Object.values(row).join(',') },
  }
  const lookup = async ({ api, admin }) => (await api(admin + 'lookup', { email: row.email })).members
  const path = source.admin + 'import'
  const batch = batches[format]
  const { version, ...initial } = await source.api(path, batch)
  assert.deepEqual(initial, { add: 1, skipped: 0, errors: [] })
  const first = { ...batch, confirm: version }
  assert.deepEqual(await source.api(path, first), { add: 1, skipped: 0, errors: [], committed: true })
  const [{ id }] = await lookup(source)
  assert.ok(Number.isSafeInteger(id) && id > 0)
  for (const client of [source, other]) {
    await client.sign(row.email)
    const { account } = await client.api(client.offers)
    assert.equal(account.id, id)
    assert.equal(account.marketing, true)
  }

  await other.api(other.offers + '/marketing', { lang: 'fi', marketing: false })
  const [withdrawn] = await lookup(source)
  assert.equal(withdrawn.id, id)
  assert.equal(withdrawn.profile.marketing, false)
  assert.deepEqual(
    withdrawn.profile.consents.map(({ granted, source }) => [granted, source]),
    [
      [true, format],
      [false, 'account'],
    ],
  )

  // The original add preview is stale. Fresh confirmations must skip the old grant.
  assert.deepEqual(await source.api(path, first, 409), { error: 'changed' })
  assert.deepEqual(await lookup(source), [withdrawn])
  const alternate = format === 'api' ? batches.csv : batches.api
  for (const [client, input] of [
    [other, alternate],
    [source, batch],
  ]) {
    const route = client.admin + 'import'
    const { version: confirm, ...preview } = await client.api(route, input)
    assert.deepEqual(preview, { add: 0, skipped: 1, errors: [] })
    const result = await client.api(route, { ...input, confirm })
    assert.deepEqual(result, { add: 0, skipped: 1, errors: [], committed: true })
    for (const host of [source, other]) {
      assert.deepEqual(await lookup(host), [withdrawn])
      const { account } = await host.api(host.offers)
      assert.equal(account.id, id)
      assert.equal(account.marketing, false)
    }
  }
}

test('One protected roster and staff MFA with two independent campus guides', async (t) => {
  const before = { ...process.env },
    cleanup = []
  t.after(async () => {
    for (const f of cleanup.reverse()) await f()
    for (const k in process.env) if (!(k in before)) delete process.env[k]
    Object.assign(process.env, before)
  })
  // The simulated hosts must never use a developer's identity to contact staging mail.
  delete process.env.VERCEL_OIDC_TOKEN
  const central = await freshPostgres()
  cleanup.push(() => central.close())
  const db = new pg.Client(postgresConfig(central.url))
  await db.connect()
  cleanup.push(() => db.end())
  await db.query(file('shared'))
  await db.query(file('shared-import'))
  const key = randomBytes(32).toString('base64url'),
    username = 'test@staff.example.invalid'
  const password = randomUUID(),
    code = randomUUID()
  const enrollment = staffFactor({ GUIDE_PG_ID: 'klubi-staging', GUIDE_STAFF_MFA_KEY: key }).enroll(username)
  const totp = URI.parse(enrollment.uri)
  await db.query('INSERT INTO klubi.auth(username,setup,setup_expires,mfa_secret) VALUES($1,$2,$3,$4)', [
    username,
    digest(code),
    Date.now() + 3600000,
    enrollment.encrypted,
  ])
  const entries = []
  for (const campus of campuses) {
    const target = await freshPostgres(null, false, undefined, 'staging', campus)
    // Cluster roles are global. Remove central grants before dropping a disposable role.
    cleanup.push(async () => {
      await db.query('DROP OWNED BY ' + target.name)
      await target.close()
    })
    await db.query(file('shared-grants').replaceAll('klubi_runtime', target.name))
    await db.query("INSERT INTO klubi.binding VALUES($1,'staging',$2,$3,false)", [
      target.name,
      campus,
      target.id,
    ])
    await db.query(
      "INSERT INTO klubi.staff_grants(username,campus,staff_role) VALUES($1,$2,'staging-admin')",
      [username, campus],
    )
    const person = {
      id: 1,
      name: '',
      email: email(),
      tags: [],
      accessHash: 'preview-email',
      external_id: null,
      profile: {},
    }
    const receipt = {
      member: 1,
      campus,
      coupon: 1,
      title: { fi: campus },
      benefit: 'test',
      used_at: 123,
      stay: null,
    }
    const args = [campus, target.id, JSON.stringify([person]), JSON.stringify([receipt])]
    const stmt = 'select klubi.import_roster($1,$2,$3,$4)'
    await db.query(stmt, args)
    await db.query(stmt, args)
    await assert.rejects(db.query(stmt, [campus, target.id, JSON.stringify([{ ...person, id: 2 }]), '[]']), {
      code: '23505',
    })
    const sharedUrl = new URL(target.runtime)
    sharedUrl.pathname = new URL(central.url).pathname
    entries.push({ campus, target, sharedUrl })
  }
  assert.equal((await db.query('SELECT DISTINCT member FROM klubi.coupon_uses')).rowCount, 2)
  await db.query('UPDATE klubi.binding SET enabled=true')
  await db.query(file('admin-switch'))
  const clients = []
  for (const { campus, target, sharedUrl } of entries) {
    const host = campus + '-guide-stg-1228.vercel.app',
      origin = 'https://' + host
    Object.assign(process.env, {
      VERCEL: '1',
      VERCEL_ENV: 'production',
      VERCEL_PROJECT_ID: 'prj_Example',
      VERCEL_PROJECT_PRODUCTION_URL: host,
      GUIDE_STAGING_PROJECT_ID: 'prj_Example',
      GUIDE_STAGING_ORIGIN: origin,
      GUIDE_PG_ENV: 'staging',
      GUIDE_PG_URL: target.runtime,
      GUIDE_PG_ID: target.id,
      GUIDE_PREVIEW_CAMPUS: campus,
      GUIDE_STAFF_MFA_KEY: randomBytes(32).toString('base64url'),
      GUIDE_BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_fictional_' + randomUUID(),
      GUIDE_KLUBI_MFA_KEY: key,
      GUIDE_KLUBI_URL: sharedUrl.href,
    })
    const root = execFileSync(process.execPath, ['scripts/build-staging.js'], { encoding: 'utf8' }).trim()
    const app = await import(pathToFileURL(resolve(root, 'server.js')))
    const server = createServer(app.default).listen(0, '127.0.0.1')
    await once(server, 'listening')
    cleanup.push(async () => {
      server.close()
      server.closeAllConnections()
      await app.guideStore.close()
    })
    const cookies = new Map()
    const api = async (path, data, status = 200, override, signal) => {
      const result = await new Promise((ok, fail) => {
        const req = request(
          {
            hostname: '127.0.0.1',
            port: server.address().port,
            signal,
            path: '/api/' + path,
            method: data ? 'POST' : 'GET',
            headers: {
              host,
              origin,
              'x-guide': 'staff',
              'x-vercel-forwarded-for': '192.0.2.1',
              'x-forwarded-proto': 'https',
              'content-type': 'application/json',
              cookie: override ?? Array.from(cookies.values()).join('; '),
            },
          },
          async (res) => {
            let body = ''
            for await (const b of res) body += b
            for (const c of res.headers['set-cookie'] ?? []) cookies.set(c.split('=')[0], c.split(';')[0])
            ok({ status: res.statusCode, body })
          },
        )
        req.on('error', fail)
        req.end(data ? JSON.stringify(data) : undefined)
      })
      assert.equal(
        result.status,
        status,
        path + ' ' + result.status + ' ' + (result.status === status ? '' : result.body.slice(0, 80)),
      )
      return result.body.startsWith('{') ? JSON.parse(result.body) : {}
    }
    const offers = 'offers/' + campus,
      admin = 'surveys/' + campus + '/klubi/'
    const sign = async (address) => {
      const base = { email: address, intent: 'login' }
      await api(offers + '/code', { ...base, lang: 'en' })
      const { code } = await api(offers + '/test-inbox', {})
      return api(offers + '/verify', { ...base, code, remember: false })
    }
    clients.push({ api, offers, admin, sign, cookies, campus, owner: target.owner })
  }
  const [a, b] = clients
  const offer = 'admin-switch/offer', accept = 'admin-switch/accept'
  const verifier = () => randomBytes(32).toString('hex')
  await a.api(offer, { challenge: verifier() }, 403)
  const token = totp.generate()
  await a.api('login', { username, password, code }, 401)
  await a.api('login', { username, password, code, otp: token })
  await b.api('login', { username, password, otp: token }, 401)
  // Exercise an adjacent authenticator step without delaying the test.
  const next = totp.generate({ timestamp: Date.now() + 30000 })
  await b.api('login', { username, password, otp: next })
  const initial = await a.api('session')
  assert.equal(initial.campusSwitch, true)
  const expiry = async (campus) =>
    (await db.query('SELECT expires FROM klubi.sessions WHERE campus=$1', [campus])).rows[0].expires
  const original = await expiry('pajulahti')
  const proof = verifier()
  await a.api(offer, { challenge: digest(proof) })
  await a.api(accept, { verifier: proof }, 403)
  await b.api(accept, { verifier: verifier() }, 403)
  await db.query("UPDATE klubi.admin_switch SET deadline=now()-interval '1 second'")
  await b.api(accept, { verifier: proof }, 403)
  assert.ok((await a.api('session')).logged)
  for (const [source, dest] of [[a, b], [b, a]]) {
    const v = verifier()
    await source.api(offer, { challenge: digest(v) })
    await dest.api(accept, { verifier: v })
    await dest.api(accept, { verifier: v }, 403)
    assert.equal((await source.api('session')).logged, false)
    const session = await dest.api('session')
    assert.equal(session.campusSwitch, true)
    assert.equal(await expiry(session.campus), original)
    await dest.api('docs/' + session.campus)
  }
  const revoked = verifier()
  await a.api(offer, { challenge: digest(revoked) })
  await db.query("UPDATE klubi.staff_grants SET staff_role='reception' WHERE campus='kisakallio'")
  assert.equal((await a.api('session')).campusSwitch, undefined)
  await b.api(accept, { verifier: revoked }, 403)
  await a.api(offer, { challenge: verifier() }, 403)
  await db.query("UPDATE klubi.staff_grants SET staff_role='staging-admin' WHERE campus='kisakallio'")
  // Restore an independent host session for the remaining revocation tests.
  await db.query('UPDATE klubi.auth SET mfa_step=NULL')
  await b.api('login', { username, password, otp: totp.generate() })
  for (const { api, admin } of clients) {
    const session = await api('session')
    assert.ok(session.logged && session.publish && session.edit && session.surveys)
    assert.equal(session.role, 'staging-admin')
    const campus = session.campus
    assert.equal((await api('surveys/' + campus)).sharedKlubi, true)
    await api('surveys/' + campus + '/export', { campaign: 1 }, 403)
    await api('surveys/' + campuses.find((x) => x !== campus) + '/klubi/lookup', { id: 1 }, 404)
    const doc = await api('docs/' + campus)
    await api('docs/' + campus + '/save', { draft: doc.draft, version: doc.version })
    const saved = await api('docs/' + campus)
    await api('docs/' + campus + '/publish', { draft: saved.draft, version: saved.version })
    assert.equal((await api(admin + 'lookup', { id: 1 })).members[0].receipts[0].campus, campuses[0])
  }
  await t.test('Shared coupon confirmations and original receipts', (t) =>
    checkSharedRedemption(t, db, clients, email()),
  )
  const privateAddress = 'member@example.org',
    access = randomBytes(16).toString('hex')
  const {
    rows: [privateMember],
  } = await db.query(
    `INSERT INTO klubi.klubi_members(name,email,tags,"accessHash") VALUES('',$1,'[]',$2) RETURNING id`,
    [privateAddress, digest(access)],
  )
  for (const { api, offers } of clients) {
    await api(offers + '/code', { email: privateAddress, intent: 'login', lang: 'en' }, 400)
    await api(offers + '/login', { email: privateAddress, access })
    const wallet = await api(offers)
    assert.equal(wallet.account.id, privateMember.id)
    assert.equal(wallet.account.marketing, false)
    assert.ok(!wallet.testAddress)
  }
  await t.test('Both hosts preserve a reception-code member, sessions, mappings and receipts', () =>
    checkRemoval(db, clients, privateMember.id, false),
  )
  await b.api(b.offers + '/logout-all', {})
  assert.ok(!(await a.api(a.offers)).account)
  const guest = email()
  assert.ok((await a.sign(guest)).register)
  await a.api(a.offers + '/register', {
    email: guest,
    lang: 'en',
    remember: false,
    firstName: 'Testi',
    lastName: 'Malli',
    marketing: true,
    terms: true,
  })
  await b.sign(guest)
  const id = (await a.api(a.offers)).account.id
  assert.equal((await b.api(b.offers)).account.id, id)
  assert.ok(!(await b.api(b.offers, undefined, 200, Array.from(a.cookies.values()).join('; '))).account)
  await b.api(b.offers + '/marketing', { lang: 'en', marketing: false })
  assert.equal((await a.api(a.offers)).account.marketing, false)
  const row = { externalId: 'external-1', email: email(), firstName: 'Aino', lastName: 'Esimerkki' }
  const batch = { rows: [row] }
  const preview = await a.api(a.admin + 'import', batch)
  assert.equal((await a.api(a.admin + 'import', { ...batch, confirm: preview.version })).add, 1)
  assert.equal(
    (
      await b.api(b.admin + 'import', {
        csv: Object.keys(row).join(',') + '\n' + Object.values(row).join(','),
      })
    ).skipped,
    1,
  )
  await db.query(
    "INSERT INTO klubi.coupon_uses(campus,coupon,member,used_at,title,benefit) VALUES('kisakallio',1,$1,123,'{}','sample')",
    [id],
  )
  assert.equal((await a.api(a.offers)).account.receipts[0].campus, 'kisakallio')
  await t.test('Both hosts preserve an email member, withdrawal, sessions, mappings and receipts', () =>
    checkRemoval(db, clients, id, true),
  )
  const profile = (await b.api(b.admin + 'lookup', { id })).members[0].profile
  const change = { id, revision: profile.revision, checked: true, lang: 'en', email: email() }
  await b.api(b.admin + 'change-email', change)
  const box = await b.api(b.offers + '/test-inbox', {})
  await b.api(b.admin + 'change-email', { ...change, code: box.code })
  for (const c of clients) assert.ok(!(await c.api(c.offers)).account)
  await a.sign(change.email)
  assert.equal((await a.api(a.offers)).account.id, id)
  await t.test('Pajulahti API import preserves a Kisakallio withdrawal on CSV and API replay', () =>
    checkReimport(a, b, 'api'),
  )
  await t.test('Kisakallio CSV import preserves a Pajulahti withdrawal on API and CSV replay', () =>
    checkReimport(b, a, 'csv'),
  )
  await t.test('Coupon editing needs an explicit campus grant and cannot publish or delete through save', async () => {
    const { sampleCoupons } = await import('../scripts/couponSamples.js')
    const draft = { ...sampleCoupons()[0], enabled: false }
    await db.query(file('shared-coupon-edit'))
    for (const { api } of clients) {
      const campus = (await api('session')).campus
      const path = 'surveys/' + campus
      const save = path + '/coupon'
      await api(save, { ...draft, coupon_editor: true }, 403)
      assert.equal((await api(path)).coupons, undefined)
      await db.query('UPDATE klubi.staff_grants SET coupon_editor=true WHERE campus=$1 AND username=$2', [
        campus,
        username,
      ])
      assert.equal((await api('session')).logged, false)
      await db.query('UPDATE klubi.auth SET mfa_step=NULL')
      await api('login', { username, password, otp: totp.generate() })
      const dashboard = await api(path)
      assert.equal(dashboard.couponEditor, true)
      assert.equal(dashboard.campaigns, undefined)
      await api(save, { ...draft, enabled: true }, 403)
      const created = await api(save, draft)
      const edit = { ...draft, id: created.id, benefit: campus }
      await api(save, edit)
      const stored = (await api(path)).coupons.find((c) => c.id === created.id)
      assert.equal(stored.benefit, campus)
      assert.equal(stored.enabled, false)
      await api(path + '/remove-coupon/' + created.id, {}, 403)
      await api(path + '/campaign', {}, 403)
      await api(path + '/export', { campaign: 1 }, 403)
      await api('surveys/' + campuses.find((c) => c !== campus) + '/coupon', edit, 404)
    }
  })
  await db.query("DELETE FROM klubi.staff_grants WHERE campus='pajulahti'")
  assert.equal((await a.api('session')).logged, false)
  assert.ok((await b.api('session')).logged)
  await db.query('UPDATE klubi.auth SET disabled=true')
  assert.equal((await b.api('session')).logged, false)
})
