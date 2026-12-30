import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { randomBytes, randomUUID } from 'node:crypto'
import { installProduction, productionPlan } from '../postgres/production.js'
import { postgresConfig } from '../postgres/store.js'
import { productionRole, productionStore } from '../postgres/productionStore.js'
import { runProductionOutbox } from '../postgres/productionWorker.js'
import { validate, published } from '../model.js'
import { seed } from '../seed.js'
import { generateIdentity, identityToRecipient } from 'age-encryption'
import { backup } from '../postgres/recovery.js'
import { scheduledBackup } from '../postgres/backupSchedule.js'
import { writePoint } from '../postgres/productionBackup.js'
import { recordPoint, restorePoint } from '../postgres/productionRecovery.js'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import express from 'express'
import { once } from 'node:events'
import { installSurveys } from '../surveys.js'
import { digest } from '../surveyQueue.js'
import { sampleCoupons } from '../scripts/couponSamples.js'
import { rehearseAdmin } from './production-admin.js'

const hex = () => randomBytes(12).toString('hex')

// The only place these roles are given passwords. No hosted endpoint or
// pre-existing database can be used as a fixture.
async function disposable(t, campus = 'pajulahti') {
  const admin = new URL(process.env.GUIDE_TEST_POSTGRES)
  assert.equal(admin.hostname, '127.0.0.1')
  assert.equal(admin.pathname, '/postgres')
  const root = new pg.Client(postgresConfig(admin.href))
  await root.connect()
  const name = 'guide_test_' + hex()
  const project = 'fictional-' + hex()
  const branch = 'br-' + hex()
  const roles = []
  const stores = []
  await root.query('CREATE DATABASE ' + name)
  admin.pathname = '/' + name
  const owner = new pg.Client(postgresConfig(admin.href))
  t.after(async () => {
    for (const store of stores) await store.close()
    await owner.end()
    await root.query('DROP DATABASE ' + name)
    for (const role of roles) await root.query('DROP ROLE ' + role)
    await root.end()
  })
  await root.query(`ALTER DATABASE ${name} SET "neon.project_id"='${project}'`)
  await root.query(`ALTER DATABASE ${name} SET "neon.branch_id"='${branch}'`)
  await owner.connect()
  const config = { url: admin.href, project, branch, campus }
  async function connect(id) {
    const result = {}
    for (const purpose of ['app', 'worker', 'backup']) {
      const login = productionRole(id, purpose, campus)
      roles.push(login)
      const status = (
        await root.query(
          `SELECT rolcanlogin,rolsuper,rolcreaterole,rolcreatedb,
        rolreplication,rolbypassrls,rolinherit FROM pg_roles WHERE rolname=$1`,
          [login],
        )
      ).rows[0]
      assert.deepEqual(Object.values(status), Array(7).fill(false))
      const url = new URL(admin)
      url.username = login
      url.password = hex()
      await root.query(`ALTER ROLE ${login} LOGIN PASSWORD '${url.password}'`)
      const store = productionStore({ url: url.href, id, purpose, campus })
      const other = campus === 'pajulahti' ? 'kisakallio' : 'pajulahti'
      assert.throws(() => productionStore({ url: url.href, id, purpose, campus: other }), /login/)
      if (purpose === 'backup') result.backupUrl = url.href
      stores.push(store)
      result[purpose] = store
    }
    return result
  }
  return { owner, config, connect }
}

async function populate(owner, campus = 'pajulahti') {
  for (const id of ['shared', campus]) {
    const draft = validate(id, seed(id))
    await owner.query('INSERT INTO guide.docs(id,draft,live) VALUES ($1,$2,$3)', [
      id,
      draft,
      published(draft),
    ])
    await owner.query('INSERT INTO guide.history(doc,created,content) VALUES ($1,$2,$3)', [
      id,
      new Date().toISOString(),
      draft,
    ])
  }
}

test('A production install is empty and atomic, tied to one project and branch, with separate dormant roles', async (t) => {
  const { config, owner, connect } = await disposable(t)
  for (const changed of [{ project: 'other-project' }, { branch: 'br-something' }])
    await assert.rejects(installProduction({ ...config, ...changed }), /pinned empty/)
  assert.throws(() => productionPlan({ ...config, id: randomUUID(), branch: "br-unsafe'" }))
  await assert.rejects(
    installProduction({
      ...config,
      restore: async () => {
        throw Error('interrupted')
      },
    }),
    /interrupted/,
  )
  const id = await installProduction(config)
  await assert.rejects(installProduction(config), /pinned empty/)
  const { app, worker, backup } = await connect(id)
  await assert.rejects(
    app.read(() => {}),
    /identity/,
  )
  const tables = (
    await owner.query("SELECT tablename FROM pg_tables WHERE schemaname='guide' AND tablename<>'identity'")
  ).rows
  assert.equal(tables.length, 18)
  for (const row of tables)
    assert.equal(
      (await owner.query('SELECT count(*) AS n FROM guide.' + pg.escapeIdentifier(row.tablename))).rows[0].n,
      0,
    )
  await populate(owner)
  assert.equal((await app.publications({})).length, 2)
  await app.write(async (sql) => {
    await sql.run("UPDATE docs SET version=version+1 WHERE id='shared'")
    await sql.run(
      "INSERT INTO history(doc,created,content) SELECT id,'today',draft FROM docs WHERE id='shared'",
    )
    await sql.run(
      "INSERT INTO stays(campus,name,email,\"checkIn\",\"checkOut\",code,access) VALUES ('pajulahti','','test@example.invalid','2026-01-01','2026-01-02','CONF','code')",
    )
    await sql.run(`INSERT INTO programmes(campus,code,title,body,url,visible)
      VALUES('pajulahti','CONF','Test','{}','',1)`)
    const locked = await sql.get(`SELECT s.id FROM stays s JOIN programmes p
      ON p.campus=s.campus AND p.code=s.code WHERE s.access='code' FOR UPDATE`)
    assert.equal(locked.id, 1)
    await sql.run("INSERT INTO campaigns(campus,settings,created) VALUES('pajulahti','{}',1)")
    await sql.run(`INSERT INTO invitations(campaign,stay,code,"checkOut",mode,due,status,title)
      VALUES(1,1,'CONF','2026-01-02','local','2026-01-02T00:00','scheduled','test')`)
  })
  await owner.query("INSERT INTO guide.login_limits VALUES ('stale',1,1),('current',1,9223372036854775807)")
  assert.equal((await runProductionOutbox(worker, () => new Date('2026-01-03T00:00:00Z'))).released, 1)
  assert.deepEqual((await owner.query('SELECT bucket FROM guide.login_limits')).rows, [{ bucket: 'current' }])
  await assert.rejects(
    app.write((sql) => sql.run("UPDATE stays SET name='Not allowed'")),
    { code: '23514' },
  )
  await assert.rejects(
    app.write((sql) =>
      sql.run("INSERT INTO klubi_members VALUES (1,'name','no@example.invalid','[]','fake')"),
    ),
    { code: '23514' },
  )
  await assert.rejects(
    app.write((sql) =>
      sql.run(`INSERT INTO invitations(campaign,code,"checkOut",mode,due,status,title)
    VALUES(1,'CONF','2026-01-02','smtp','2026-01-02T00:00','scheduled','test')`),
    ),
    { code: '23514' },
  )
  const denied = async (store, query) =>
    assert.rejects(
      store.write((sql) => sql.run(query)),
      { code: '42501' },
    )
  for (const sql of [
    "UPDATE auth SET staff_role='publisher'",
    "UPDATE stays SET email='no@example.invalid'",
    'DELETE FROM history',
    'DELETE FROM content_keys',
    'UPDATE identity SET schema_version=1',
    'DELETE FROM coupon_uses',
    'CREATE TABLE guide.unwanted(id int)',
    'CREATE TEMP TABLE unwanted(id int)',
    'CREATE SCHEMA unwanted',
    "UPDATE auth SET mfa_secret='x'",
  ])
    await denied(app, sql)
  for (const sql of [
    'SELECT * FROM auth',
    'SELECT * FROM stays',
    'SELECT * FROM docs',
    'SELECT answers FROM invitations',
    'SELECT key FROM sessions',
    'DELETE FROM invitations',
    'UPDATE invitations SET answers=NULL',
    'DELETE FROM login_limits',
    'SELECT token FROM invitations',
  ])
    await denied(worker, sql)
  await assert.rejects(
    backup.write(() => {}),
    /Read-only/,
  )
  assert.equal((await backup.read((sql) => sql.get('SELECT count(*) n FROM history'))).n, 3)
  for (const store of [worker, backup]) await assert.rejects(store.publications({}), /identity/)
  await owner.query("UPDATE guide.identity SET neon_branch='br-copied'")
  for (const store of [app, worker, backup])
    await assert.rejects(
      store.read(() => {}),
      /identity/,
    )
  await assert.rejects(app.publications({}), /identity/)
})

// Exercise the real guest HTTP handlers with the restricted application
// login. Only this disposable test mounts them, never the closed entry point.
async function klubi(t, store) {
  const app = express()
  app.use(express.json())
  installSurveys({
    app,
    store,
    campus: 'pajulahti',
    paused: true,
    logged: () => false,
    fail: (res, status, error) => res.status(status).json({ error }),
    cookies: {
      prefix: '__Host-guide-production-',
      options: { secure: true, httpOnly: true, sameSite: 'strict' },
    },
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port + '/api/offers/pajulahti'
  async function call(path, cookie, body) {
    const r = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(r.status, 200)
    if (path === '/login') return r.headers.get('set-cookie').split(';')[0]
    return r.json()
  }
  return {
    login: (member) => call('/login', '', member),
    wallet: (cookie) => call('', cookie),
    redeem: (cookie, { id, version }) => call('/use', cookie, { id, version, cashier: true }),
  }
}

for (const campus of ['pajulahti', 'kisakallio']) {
  test(campus + ' restricted one-use production administration', async (t) => {
    const src = await disposable(t, campus)
    const id = await installProduction(src.config)
    const { app } = await src.connect(id)
    await populate(src.owner, campus)
    await rehearseAdmin(src, id, app)
  })

  test(
    campus + ' production writer checks its scope, takes the reader lock and verifies a retry',
    async (t) => {
      const src = await disposable(t, campus)
      const source = await installProduction(src.config)
      const { app, worker, backup: reader, backupUrl } = await src.connect(source)
      const noExport = (reason) =>
        assert.rejects(
          backup({
            store: reader,
            release: 'a'.repeat(40),
            archive: { put: assert.fail },
          }),
          reason,
        )
      await noExport(/Unexpected production identity, role or guide data/)
      const other = campus === 'pajulahti' ? 'kisakallio' : 'pajulahti'
      await assert.rejects(
        src.owner.query("INSERT INTO guide.docs(id,draft,live) VALUES ($1,'{}','{}')", [other]),
        { code: '23514' },
      )
      await populate(src.owner, campus)
      await src.owner.query("DELETE FROM guide.history WHERE doc='shared'")
      await noExport(/Recovery verification failed/)
      await src.owner.query(
        "INSERT INTO guide.history(doc,created,content) SELECT id,now(),draft FROM guide.docs WHERE id='shared'",
      )
      assert.equal(app.campus, campus)
      const rows = await app.publications({})
      assert.deepEqual(
        rows.map((row) => row.id),
        [campus, 'shared'],
      )
      const revisions = Object.fromEntries(rows.map((row) => [row.id, row.rev]))
      assert.ok((await app.publications(revisions)).every((row) => row.doc === null))
      assert.equal((await runProductionOutbox(worker)).released, 0)
      // Reuse the same three logins against a mismatched branch binding.
      // Even a cached publication and an already-open pool must fail closed.
      await src.owner.query("UPDATE guide.identity SET neon_branch='br-copied'")
      for (const store of [app, worker, reader])
        await assert.rejects(store.read(assert.fail), /Unexpected production identity/)
      await assert.rejects(app.publications(revisions), /Unexpected public database identity/)
      await noExport(/Unexpected production identity/)
      await src.owner.query('UPDATE guide.identity SET neon_branch=$1', [src.config.branch])
      assert.deepEqual(await app.publications({}), rows)
      const identity = await generateIdentity()
      const env = {
        GUIDE_PG_ID: source,
        GUIDE_BACKUP_URL: backupUrl,
        GUIDE_BACKUP_RECIPIENT: await identityToRecipient(identity),
        GUIDE_BLOB_ORIGIN: 'https://fictional.private.blob.vercel-storage.com',
        GUIDE_BLOB_READ_WRITE_TOKEN: hex(),
      }
      const lookup = async (pathname) => ({ pathname, url: env.GUIDE_BLOB_ORIGIN + '/' + pathname })
      const data = new Map()
      const opts = {
        campus,
        source,
        project: src.config.project,
        branch: src.config.branch,
        release: randomBytes(20).toString('hex'),
        key: randomBytes(32).toString('base64url'),
        start: Date.now() - 60000,
        end: Date.now() + 3600000,
        clock: Date.now,
        archive: {
          get: async (key) => data.get(key) ?? null,
          put: async (key, value) => {
            assert.ok(!data.has(key))
            data.set(key, Buffer.from(value))
          },
        },
      }
      await reader.read(async (sql) => {
        await sql.get('SELECT pg_advisory_xact_lock(301,2)')
        await assert.rejects(writePoint(env, opts, lookup), /unavailable recovery point/)
        assert.equal(data.size, 0)
      })
      const { status, point } = await writePoint(env, opts, lookup)
      assert.equal(status, 'written')
      assert.equal(point.tables, 18)
      const retry = { ...opts, clock: () => Date.parse(point.snapshot) }
      assert.deepEqual(await writePoint(env, retry, lookup), { status: 'verified', point })
      if (campus === 'kisakallio') {
        const dir = await mkdtemp(join(tmpdir(), 'verified-kisa-'))
        t.after(() => rm(dir, { recursive: true, force: true }))
        const { slot } = await recordPoint(retry, dir)
        const dest = await disposable(t, campus)
        const args = { opts: retry, identity, dir, slot, imagesFor: () => ({}) }
        await assert.rejects(restorePoint({ ...args, target: { ...dest.config, campus: other } }), /scope/)
        const restored = await restorePoint({ ...args, target: dest.config })
        const target = await dest.connect(restored)
        assert.deepEqual(await target.app.publications({}), rows)
      }
    },
  )
}

test('A signed production point restores content, media and Klubi receipts without reviving sessions', async (t) => {
  const src = await disposable(t)
  const dest = await disposable(t)
  const source = await installProduction(src.config)
  const { backup: reader, app: runtime } = await src.connect(source)
  await populate(src.owner)
  const member = { email: 'review@example.invalid', access: hex() }
  await runtime.write(async (sql) => {
    await sql.run(
      `INSERT INTO klubi_members(name,email,tags,"accessHash") VALUES('',?,'[]',?)`,
      member.email,
      digest(member.access),
    )
    await sql.run(
      "INSERT INTO coupons(campus,rule) VALUES('pajulahti',?)",
      JSON.stringify(sampleCoupons()[0]),
    )
  })
  const before = await klubi(t, runtime)
  const phone = await before.login(member)
  const second = await before.login(member)
  const [offer] = (await before.wallet(phone)).offers
  const receipt = await before.redeem(phone, offer)
  assert.ok(receipt.usedAt > 0)
  assert.deepEqual(await before.redeem(second, offer), { ...receipt, alreadyUsed: true })
  assert.deepEqual((await before.wallet(second)).used, [receipt])
  const name = randomUUID() + '.webp'
  const bytes = await sharp({ create: { width: 12, height: 10, channels: 3, background: '#557799' } })
    .webp()
    .toBuffer()
  await src.owner.query(
    `UPDATE guide.docs SET draft=jsonb_set(draft::jsonb,'{media,0,src}',to_jsonb($1::text))::json WHERE id='pajulahti'`,
    ['/uploads/' + name],
  )
  await src.owner.query(`
    INSERT INTO guide.auth(username,campus,staff_role,hash,salt,mfa_secret) VALUES('test','pajulahti','publisher','h','s','fake');
    INSERT INTO guide.sessions VALUES('old','test',9999999999999);
    INSERT INTO guide.content_keys(label,"tokenHash",scope,"draftRead",created,expires) VALUES('test','hash','pajulahti',1,1,2);
    INSERT INTO guide.campaigns(campus,settings,created) VALUES('pajulahti','{}',1);
    INSERT INTO guide.invitations(campaign,code,"checkOut",mode,due,status,title,token,claim_id,claim_until)
      VALUES(1,'CONF','2026-01-02','local','2026-01-02T00:00','ready','test','stale',gen_random_uuid(),4);`)
  const identity = await generateIdentity()
  const recipient = await identityToRecipient(identity)
  const release = randomBytes(20).toString('hex')
  const storage = new Map()
  const archive = {
    get: async (k) => storage.get(k) ?? null,
    put: async (k, v) => {
      assert.ok(!storage.has(k))
      storage.set(k, Buffer.from(v))
    },
  }
  const image = (data) => ({
    statusCode: 200,
    blob: { contentType: 'image/webp', size: data.length },
    stream: data,
  })
  const images = {
    read: async (key) => {
      assert.equal(key, name)
      return image(bytes)
    },
  }
  const opts = {
    source,
    project: src.config.project,
    branch: src.config.branch,
    release,
    key: randomBytes(32).toString('base64url'),
    store: reader,
    clock: Date.now,
    start: Date.now() - 1000,
    end: Date.now() + 3600000,
    archive,
    capture: () => backup({ store: reader, images, archive, recipient, release }),
  }
  const dir = await mkdtemp(join(tmpdir(), 'verified-point-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const { point } = await scheduledBackup(opts)
  assert.equal(point.images, 1)
  const { slot } = await recordPoint(opts, dir)
  const restored = new Map()
  const imagesFor = (id) => {
    assert.notEqual(id, source)
    return { save: async (k, v) => restored.set(k, v), read: async (k) => image(restored.get(k)) }
  }
  const args = { target: dest.config, opts, identity, dir, slot, imagesFor }
  await assert.rejects(restorePoint({ ...args, target: src.config }))
  for (const invalid of [
    slot.replace('T', ' '),
    slot.replace('.000Z', '.0001Z'),
    slot.replace('Z', '+00:00'),
  ])
    await assert.rejects(restorePoint({ ...args, slot: invalid }), /scope/)
  await assert.rejects(restorePoint({ ...args, slot: new Date(Date.parse(slot) - 1800000).toISOString() }))
  await assert.rejects(restorePoint({ ...args, opts: { ...opts, project: 'wrong-project' } }))
  await assert.rejects(restorePoint({ ...args, identity: await generateIdentity() }))
  const file = join(dir, Date.parse(slot) + '.json')
  const original = await readFile(file)
  await writeFile(file, '{}')
  await assert.rejects(restorePoint(args))
  await assert.rejects(recordPoint(opts, dir))
  await writeFile(file, original)
  await assert.rejects(
    restorePoint({
      ...args,
      imagesFor: () => ({
        save: async () => {
          throw Error('blob offline')
        },
      }),
    }),
    /blob offline/,
  )
  const newId = await restorePoint(args)
  assert.notEqual(newId, source)
  assert.deepEqual(restored.get(name), bytes)
  const { app } = await dest.connect(newId)
  const after = await klubi(t, app)
  assert.equal((await after.wallet(phone)).member, null)
  assert.deepEqual((await after.wallet(second)).used, [])
  const fresh = await after.login(member)
  const history = await after.wallet(fresh)
  assert.deepEqual(history.used, [receipt])
  assert.deepEqual(history.offers, [])
  assert.deepEqual(await after.redeem(fresh, offer), { ...receipt, alreadyUsed: true })
  const records = 'SELECT id,draft::text,live::text,version FROM guide.docs ORDER BY id'
  assert.deepEqual((await dest.owner.query(records)).rows, (await src.owner.query(records)).rows)
  await app.read(async (sql) => {
    for (const query of [
      'SELECT FROM auth WHERE NOT disabled OR mfa_secret IS NOT NULL',
      'SELECT FROM sessions',
      'SELECT FROM content_keys WHERE revoked IS NULL',
      'SELECT FROM invitations WHERE claim_id IS NOT NULL OR token IS NOT NULL',
    ])
      assert.equal((await sql.all(query)).length, 0)
  })
  await assert.rejects(restorePoint(args), /pinned empty/)
})
