// Isolated rehearsal only. The disposable fixture checks for loopback before creating a database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { generateIdentity, identityToRecipient } from 'age-encryption'
import { URI } from 'otpauth'
import { staffFactor } from '../postgres/mfa.js'
import { provisionStaff } from '../postgres/staff.js'
import { deletion } from '../postgres/privacy.js'
import { backup, recovery } from '../postgres/recovery.js'
import { freshPostgres } from './guide-fixture.js'

async function localApp(t, db, campus) {
  const dir = await mkdtemp(join(tmpdir(), 'staff-privacy-'))
  const original = process.env
  let app,
    closed = false
  async function close() {
    if (closed) return
    closed = true
    process.env = original
    app?.server.close()
    app?.server.closeAllConnections()
    await app?.guideStore.close()
    await rm(dir, { recursive: true, force: true })
  }
  t.after(close)
  t.after(() => db.close())
  process.env = {
    HOST: '127.0.0.1',
    PORT: '0',
    DATA_DIR: dir,
    SURVEY_QUEUE_PAUSED: '1',
    GUIDE_PREVIEW_CAMPUS: campus,
    GUIDE_PG_ENV: 'test',
    GUIDE_PG_URL: db.runtime,
    GUIDE_PG_ID: db.id,
    GUIDE_STAFF_MFA_KEY: randomBytes(32).toString('base64url'),
  }
  app = await import('../server.js?privacy=' + campus)
  if (!app.server.listening) await once(app.server, 'listening')
  const base = 'http://127.0.0.1:' + app.server.address().port + '/api/'
  async function api(path, status, cookie = '', data) {
    const res = await fetch(base + path, {
      method: data ? 'POST' : 'GET',
      headers: { cookie, 'x-guide': 'staff', 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      redirect: 'error',
    })
    assert.equal(res.status, status, path + ' returned ' + res.status)
    return res
  }
  return { api, close }
}

async function snapshot(store) {
  const objects = new Map()
  const archive = {
    get: async (key) => objects.get(key),
    put: async (key, bytes) => {
      assert.ok(!objects.has(key))
      objects.set(key, Buffer.from(bytes))
    },
  }
  const identity = await generateIdentity()
  const release = randomBytes(20).toString('hex')
  const recipient = await identityToRecipient(identity)
  const { set, tables, images } = await backup({ store, archive, release, recipient })
  assert.equal(tables, 18)
  assert.equal(images, 0)
  return () => recovery({ set, archive, release, identity, imagesFor: () => ({}) })
}

async function reconcile(store) {
  // An ordinary stay removal already detached the invitation. A stay-only query cannot find it.
  for (const [scope, value, counts] of [
    ['surveys-before', '2027-01-03', { invitations: 1, stays: 0, members: 0 }],
    ['stays-before', '2027-01-03', { invitations: 1, stays: 1, members: 0 }],
    ['member', '1', { invitations: 0, stays: 0, members: 1 }],
  ]) {
    const { fingerprint, ...selected } = await deletion(store, scope, value)
    assert.deepEqual(selected, counts)
    assert.deepEqual(await deletion(store, scope, value, fingerprint), { ...counts, deleted: true })
  }
  await store.read(async (sql) => {
    for (const table of [
      'visit_sessions',
      'activity_plans',
      'stay_tags',
      'klubi_members',
      'klubi_sessions',
      'coupon_uses',
    ])
      assert.equal((await sql.get('SELECT count(*) AS n FROM ' + table)).n, 0, table)
    assert.deepEqual(await sql.all('SELECT id FROM stays'), [{ id: 3 }])
    assert.deepEqual(await sql.all('SELECT id,stay FROM invitations'), [{ id: 3, stay: 3 }])
  })
}

for (const campus of ['pajulahti', 'kisakallio']) {
  test(campus + ' MFA grants, revocation, retention boundaries and erasure after restore', async (t) => {
    const original = await freshPostgres(null, false, undefined, 'test', campus)
    const { owner } = original
    const { api, close } = await localApp(t, original, campus)
    const factor = staffFactor(process.env)
    const roles = ['reception', 'marketing', 'editor', 'publisher', 'export-lead']
    const sessions = {}
    for (const role of roles) {
      const { username, code, uri } = await provisionStaff(owner, 'add', 'fictional.' + role, role, factor)
      const body = { username, password: randomUUID(), code }
      await api('login', 401, '', body)
      const res = await api('login', 200, '', { ...body, otp: URI.parse(uri).generate() })
      sessions[role] = res.headers.get('set-cookie').split(';')[0]
    }
    const { reception, marketing, publisher, editor, 'export-lead': lead } = sessions
    const staff = 'surveys/' + campus
    const other = campus === 'pajulahti' ? 'kisakallio' : 'pajulahti'
    const docs = 'docs/' + campus
    const email = 'removed@example.invalid'
    const csv = [
      'email,checkIn,checkOut,eventCode',
      email + ',2027-01-01,2027-01-02,TEST',
      'early@example.invalid,2027-01-01,2027-01-02,TEST',
      'retained@example.invalid,2027-01-01,2027-01-03,TEST',
    ].join('\n')
    await api(staff + '/import', 200, reception, { csv, save: true })
    await api(staff + '/access/1', 200, reception, { email })
    const state = await (await api(docs, 200, marketing)).json()
    await api(docs + '/save', 200, editor, state)
    await api(docs + '/publish', 200, publisher, await (await api(docs, 200, publisher)).json())
    for (const role of roles) {
      const cookie = sessions[role]
      if (cookie !== reception) await api(staff + '/lookup', 403, cookie, { email })
      if (cookie !== publisher) await api(docs + '/publish', 403, cookie, state)
      if (cookie !== lead) await api(staff + '/export', 403, cookie, { campaign: 1 })
      if (cookie !== marketing) await api(staff + '/campaign', 403, cookie, {})
      await api('surveys/' + other, 404, cookie)
    }
    await api(staff + '/campaign', 200, marketing, {
      settings: {
        mode: 'local',
        lang: 'fi',
        subject: 'Test',
        body: 'Test',
        code: 'TEST',
        from: '',
        until: '',
        date: '2027-01-01',
        offset: 0,
        time: '10:00',
      },
    })
    await owner.write(async (sql) => {
      await sql.run("INSERT INTO campaigns(campus,settings,created) VALUES(?,'{}',0)", campus)
      await sql.run(`INSERT INTO invitations(campaign,stay,code,"checkOut",mode,due,status,title,expires,answers,responded)
        SELECT 1,id,code,"checkOut",'local','2027-01-03T10:00','ready','Test',
        EXTRACT(EPOCH FROM (TIMESTAMP '2027-01-03' AT TIME ZONE 'Europe/Helsinki'))*1000
        - CASE WHEN id=1 THEN 1 ELSE 0 END,
        CASE WHEN id=1 THEN '{"overall":5,"recommend":10,"comment":"fictional"}'::json END,
        CASE WHEN id=1 THEN 1 END FROM stays ORDER BY id`)
      await sql.run("INSERT INTO visit_sessions VALUES('test',2,1)")
      await sql.run("INSERT INTO stay_tags VALUES(2,'[]') ON CONFLICT DO NOTHING")
      await sql.run("INSERT INTO activity_plans VALUES(2,'[]')")
      await sql.run(
        `INSERT INTO klubi_members(name,email,tags,"accessHash") VALUES('',?,'[]','fictional')`,
        email,
      )
      await sql.run("INSERT INTO klubi_sessions VALUES('test',1,1)")
      await sql.run(
        `INSERT INTO coupon_uses VALUES (?,8,NULL,2,1,'{}','Test'), (?,9,1,NULL,1,'{}','Test')`,
        campus,
        campus,
      )
    })
    await api(staff + '/export', 422, lead, { campaign: 1, includeEmails: true })
    const result = await api(staff + '/export', 200, lead, { campaign: 1 })
    assert.equal(result.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await result.json(), {
      csv: '\uFEFFoverall,service,dining,facilities,recommend\r\n5,,,,10',
    })
    await api(staff + '/remove/1', 200, reception, {})
    assert.deepEqual(
      await owner.read((sql) =>
        sql.get('SELECT stay,answers IS NOT NULL AS retained FROM invitations WHERE id=1'),
      ),
      { stay: null, retained: true },
    )
    const restore = await snapshot(owner)
    for (const role of roles) {
      await provisionStaff(owner, 'disable', 'fictional.' + role)
      await api(role === 'editor' || role === 'publisher' ? docs : staff, 401, sessions[role])
    }
    await close()
    const previous = await deletion(owner, 'member', '1')
    await reconcile(owner)
    const restored = await freshPostgres(null, false, await restore(), 'test', campus)
    t.after(() => restored.close())
    await restored.owner.read(async (sql) => {
      const staff = await sql.get(
        'SELECT count(*) AS n FROM auth WHERE disabled AND mfa_secret IS NULL AND hash IS NULL',
      )
      assert.equal(staff.n, roles.length)
      assert.equal((await sql.get('SELECT count(*) AS n FROM sessions')).n, 0)
    })
    await assert.rejects(deletion(restored.owner, 'member', '1', previous.fingerprint), /Review changed/)
    await reconcile(restored.owner)
  })
}
