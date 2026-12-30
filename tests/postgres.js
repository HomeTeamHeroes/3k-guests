import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { freshPostgres } from './guide-fixture.js'
import { postgresStore } from '../postgres/store.js'
import { sqliteStore } from '../guideStore.js'
import { createGuideDocuments } from '../guideDocuments.js'
import { installDraftSnapshots } from '../draftSnapshots.js'
import { createQueue } from '../surveyQueue.js'
import { installCouponTables } from '../coupons.js'
import {
  installContentKeys,
  createContentKey,
  authenticateContentKey,
  revokeContentKey,
} from '../contentKeys.js'
import { seed } from '../seed.js'
import { published, validate } from '../model.js'

test('Import preserves exact payloads, authors, versions and revocations, then continues all sequences', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(
    'CREATE TABLE docs(id TEXT PRIMARY KEY,draft TEXT,live TEXT,version INTEGER); CREATE TABLE history(rev INTEGER PRIMARY KEY AUTOINCREMENT,doc TEXT,created TEXT,content TEXT)',
  )
  installDraftSnapshots(db)
  installContentKeys(db)
  const sqlite = sqliteStore(db)
  for (const scope of ['shared', 'kisakallio', 'pajulahti']) {
    const doc = validate(scope, seed(scope))
    const json = JSON.stringify(doc, null, 2) + '\n'
    db.prepare('INSERT INTO docs VALUES(?,?,?,7)').run(scope, json, JSON.stringify(published(doc), null, 2))
    db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(
      scope === 'shared' ? 10 : scope === 'pajulahti' ? 20 : 30,
      scope,
      '2026-01-01',
      json,
    )
  }
  const key = await createContentKey(sqlite, 'Fictional editor', { draftWrite: true })
  const original = db.prepare("SELECT draft FROM docs WHERE id='pajulahti'").get().draft
  const edit = { version: 7, changes: [{ pageId: 'home', field: 'body', value: { en: 'Private sample' } }] }
  await createGuideDocuments(sqlite).editDraft('pajulahti', edit, true, key)
  await revokeContentKey(sqlite, key.id)
  const revoked = db.prepare('SELECT revoked FROM content_keys WHERE id=?').get(key.id).revoked
  const old = await createContentKey(sqlite, 'Do not carry over', { draftWrite: true })
  createQueue(db, null, null, { paused: true })
  installCouponTables(db)
  db.exec(`
    INSERT INTO programmes VALUES('pajulahti','EVENT','Camp','{}','',1,NULL);
    INSERT INTO stays VALUES(41,'pajulahti','Test','test@example.org','2027-01-01','2027-01-02','EVENT','abcdef123456');
    INSERT INTO stays VALUES(42,'kisakallio','Other','other@example.org','2027-01-01','2027-01-02','OTHER','abcdef654321');
    INSERT INTO visit_sessions VALUES('expired',41,1999999999999);
    INSERT INTO activity_plans VALUES(41,'[]'),(42,'[]');
    INSERT INTO stay_tags VALUES(41,'["team"]'),(42,'["other"]');
    INSERT INTO campaigns VALUES(22,'pajulahti','{}',1800000000000);
    INSERT INTO invitations(id,campaign,stay,code,checkOut,mode,due,status,title)
      VALUES(25,22,41,'EVENT','2027-01-02','local','2027-01-03T10:00','scheduled','Camp');
    INSERT INTO klubi_members VALUES(19,'Test','member@example.org','[]','fictional');
    INSERT INTO klubi_sessions VALUES('ignored',19,1999999999999);
    INSERT INTO coupons VALUES(55,'pajulahti','{}'),(56,'kisakallio','{}');
    INSERT INTO coupon_uses VALUES('pajulahti',57,19,NULL,1799964000000,'{"fi":"Kahvi"}','-10 %')
  `)
  const target = await freshPostgres(db, true)
  const store = postgresStore({ url: target.runtime, id: target.id, environment: 'test' })
  t.after(async () => {
    await store.close()
    await target.close()
  })
  const docs = createGuideDocuments(store)
  for (const [table, where] of [
    ['programmes', 'true'],
    ['stays', 'id=41'],
    ['activity_plans', 'stay=41'],
    ['stay_tags', 'stay=41'],
    ['campaigns', 'true'],
    ['invitations', 'true'],
    ['klubi_members', 'true'],
    ['coupons', 'id=55'],
    ['coupon_uses', 'coupon=57'],
    ['visit_sessions', 'false'],
    ['klubi_sessions', 'false'],
    ['sessions', 'false'],
    ['auth', 'false'],
  ]) {
    const expected =
      where === 'false'
        ? []
        : db
            .prepare(`SELECT * FROM ${table} WHERE ${where}`)
            .all()
            .map((row) => ({ ...row }))
    const actual = await store.read((sql) => sql.all(`SELECT * FROM ${table}`))
    if (table === 'klubi_members') {
      // A legacy reception code must not acquire an external ID or opt-in during migration.
      assert.deepEqual(actual, expected.map((row) => ({ ...row, external_id: null, profile: {} })))
    } else if (table === 'invitations') {
      const { delivery_key, claim_id, claim_until, ...imported } = actual[0]
      assert.match(delivery_key, /^[a-f0-9-]{36}$/)
      assert.equal(claim_id, null)
      assert.equal(claim_until, null)
      assert.deepEqual([imported], expected)
    } else assert.deepEqual(actual, expected, table)
  }
  assert.equal(
    (
      await store.write((sql) =>
        sql.get("INSERT INTO coupons(campus,rule) VALUES('pajulahti','{}') RETURNING id"),
      )
    ).id,
    58,
  )
  for (const [table, where, order] of [
    ['docs', "id<>'kisakallio'", 'id'],
    ['history', "doc<>'kisakallio'", 'rev'],
    ['draft_snapshots', 'true', 'id'],
  ]) {
    const query = `SELECT * FROM ${table} WHERE ${where} ORDER BY ${order}`
    assert.deepEqual(
      await store.read((sql) => sql.all(query)),
      db
        .prepare(query)
        .all()
        .map((row) => ({ ...row })),
    )
  }
  assert.equal(
    (await store.read((sql) => sql.get('SELECT revoked FROM content_keys WHERE id=?', key.id))).revoked,
    revoked,
  )
  assert.equal(await authenticateContentKey(store, 'Bearer ' + old.token), null)
  assert.equal((await docs.reviews.compare(1)).snapshot.author, key.label)
  assert.equal((await docs.reviews.undo(1, { version: 8 })).state.version, 9)
  assert.equal(
    (await store.read((sql) => sql.get("SELECT draft FROM docs WHERE id='pajulahti'"))).draft,
    original,
  )
  const next = await createContentKey(target.owner, 'Replacement', { draftWrite: true })
  assert.equal(next.id, old.id + 1)
  assert.equal((await docs.editDraft('pajulahti', { ...edit, version: 9 }, true, next)).saved, true)
  assert.equal((await docs.reviews.list()).snapshots[0].id, 2)
  const result = await docs.staffEdit('pajulahti', 'publish', await docs.staffState('pajulahti'))
  assert.equal(result.state.history[0].rev, 21)
})

test('Runtime fails closed for an owner connection, wrong identity, environment or schema and cannot issue keys', async (t) => {
  const target = await freshPostgres()
  const config = { url: target.runtime, id: target.id, environment: 'test' }
  for (const bad of [{ url: target.url }, { id: randomUUID() }, { environment: 'staging' }]) {
    const invalid = postgresStore({ ...config, ...bad })
    try {
      await assert.rejects(
        invalid.read(() => {}),
        /Unexpected PostgreSQL/,
      )
    } finally {
      await invalid.close()
    }
  }
  const runtime = postgresStore(config)
  t.after(async () => {
    await runtime.close()
    await target.close()
  })
  await assert.rejects(createContentKey(runtime, 'No'), { code: '42501' })
  await assert.rejects(
    runtime.write((sql) => sql.run('DELETE FROM docs')),
    { code: '42501' },
  )
  await target.owner.write((sql) => sql.run('UPDATE guide.identity SET schema_version=99'))
  await assert.rejects(
    runtime.read(() => {}),
    /Unexpected PostgreSQL/,
  )
})

test('Version 5 upgrade clears sessions and grants no guest access based on the old survey flag', async (t) => {
  const { migrateGuide } = await import('../postgres/migrate.js')
  const target = await freshPostgres()
  t.after(() => target.close())
  await target.owner.write(async (sql) => {
    await sql.run('DROP TABLE guide.coupon_uses')
    await sql.run(
      'ALTER TABLE guide.auth DROP COLUMN staff_role, ADD COLUMN publish boolean NOT NULL, ADD COLUMN surveys boolean NOT NULL',
    )
    for (const [username, publish] of [
      ['writer', false],
      ['approver', true],
    ]) {
      await sql.run(
        "INSERT INTO auth(username,campus,publish,surveys,hash,salt) VALUES(?,'pajulahti',?,true,'fake','fake')",
        username,
        publish,
      )
      await sql.run(
        'INSERT INTO sessions(key,username,expires) VALUES(?,?,?)',
        username,
        username,
        Date.now() + 10000,
      )
    }
    await sql.run('UPDATE guide.identity SET schema_version=5')
  })
  await migrateGuide({ url: target.url, role: target.name, environment: 'test', upgrade: target.id })
  assert.deepEqual(
    await target.owner.read((sql) => sql.all('SELECT staff_role FROM auth ORDER BY username')),
    [{ staff_role: 'publisher' }, { staff_role: 'editor' }],
  )
  assert.deepEqual(await target.owner.read((sql) => sql.all('SELECT * FROM sessions')), [])
})

test('Offline upgrade checks the original identity and keeps guide versions intact', async (t) => {
  const { migrateGuide } = await import('../postgres/migrate.js')
  const target = await freshPostgres()
  t.after(() => target.close())
  const params = { url: target.url, role: target.name, environment: 'test', upgrade: target.id }
  const before = await target.owner.read((sql) => sql.all('SELECT * FROM docs ORDER BY id'))
  // Version 7 already has staff roles. Adding receipts must leave existing staff sessions intact.
  await target.owner.write(async (sql) => {
    await sql.run('DROP TABLE guide.coupon_uses')
    await sql.run('UPDATE guide.identity SET schema_version=7')
  })
  assert.equal(await migrateGuide(params), target.id)
  assert.deepEqual(await target.owner.read((sql) => sql.all('SELECT * FROM coupon_uses')), [])
  // Recreate version 1 inside this disposable test database only.
  await target.owner.write(async (sql) => {
    await sql.run('DROP TABLE guide.coupon_uses')
    await sql.run('DROP TABLE guide.sessions,guide.auth,guide.login_limits')
    await sql.run(
      'DROP TABLE guide.programmes,guide.stays,guide.visit_sessions,guide.activity_plans,guide.campaigns,guide.invitations,guide.klubi_members,guide.klubi_sessions,guide.stay_tags,guide.coupons',
    )
    await sql.run('UPDATE guide.identity SET schema_version=1')
  })
  await assert.rejects(migrateGuide({ ...params, upgrade: randomUUID() }), /Unexpected identity/)
  assert.equal(await migrateGuide(params), target.id)
  assert.deepEqual(await target.owner.read((sql) => sql.all('SELECT * FROM docs ORDER BY id')), before)
  assert.deepEqual(await target.owner.read((sql) => sql.all('SELECT * FROM auth')), [])
  await assert.rejects(migrateGuide(params), /Unexpected identity/)
})
