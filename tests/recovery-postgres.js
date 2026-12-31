import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { generateIdentity, identityToRecipient } from 'age-encryption'
import sharp from 'sharp'
import { freshPostgres } from './guide-fixture.js'
import { createGuideDocuments } from '../guideDocuments.js'
import { createContentKey } from '../contentKeys.js'
import { provisionStaff } from '../postgres/staff.js'
import { backup, recovery } from '../postgres/recovery.js'
import { scheduledBackup, checkSchedule } from '../postgres/backupSchedule.js'
import { postgresStore } from '../postgres/store.js'
import { euArchive } from '../postgres/archive.js'
import { S3Client } from '@aws-sdk/client-s3'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

function storage() {
  const data = new Map()
  return {
    data,
    async get(key) {
      return data.get(key) ?? null
    },
    async put(key, bytes) {
      assert.ok(!data.has(key))
      data.set(key, Buffer.from(bytes))
    },
    async read(key) {
      const bytes = data.get(key)
      return bytes
        ? {
            statusCode: 200,
            blob: { contentType: 'image/webp', size: bytes.length },
            stream: new Response(bytes).body,
          }
        : null
    },
    async save(key, bytes) {
      return this.put(key, bytes)
    },
  }
}
test('An independent encrypted set restores history, exact undo, survey relationships and media without reactivating logins', async (t) => {
  const original = await freshPostgres()
  let closed = false
  t.after(async () => {
    if (!closed) await original.close()
  })
  const archive = storage(),
    images = storage(),
    destination = storage()
  const identity = await generateIdentity()
  const recipient = await identityToRecipient(identity)
  const release = randomBytes(20).toString('hex')
  const store = original.owner
  const docs = createGuideDocuments(store)
  const key = await createContentKey(store, 'Fictional backup writer', { draftWrite: true })
  const state = await docs.staffState('pajulahti')
  const names = [randomUUID() + '.webp', randomUUID() + '.webp']
  state.draft.media[0].src = '/uploads/' + names[0]
  const published = (await docs.staffEdit('pajulahti', 'publish', state)).state
  published.draft.media[0].src = '/uploads/' + names[1]
  const saved = (await docs.staffEdit('pajulahti', 'publish', published)).state
  const exact = await store.read(
    async (sql) => (await sql.get("SELECT draft FROM docs WHERE id='pajulahti'")).draft,
  )
  await docs.editDraft(
    'pajulahti',
    {
      version: saved.version,
      changes: [{ pageId: 'home', field: 'body', value: { en: 'Private fictional revision' } }],
    },
    true,
    key,
  )
  await provisionStaff(store, 'add', 'backup.test', 'publisher')
  await store.write(async (sql) => {
    await sql.run("INSERT INTO sessions VALUES('old','backup.test',1999999999999)")
    await sql.run(`INSERT INTO stays(campus,name,email,"checkIn","checkOut",code,access)
      VALUES('pajulahti','Sample','guest@example.org','2027-01-01','2027-01-02','CAMP','abcdef123456')`)
    await sql.run("INSERT INTO visit_sessions VALUES('expired',1,1999999999999)")
    await sql.run(
      `INSERT INTO coupon_uses VALUES('pajulahti',8,NULL,1,1799964000000,'{"fi":"Kahvi"}','-10 %')`,
    )
    await sql.run("INSERT INTO campaigns(campus,settings,created) VALUES('pajulahti','{}',0)")
    await sql.run(`INSERT INTO invitations(campaign,stay,code,"checkOut",mode,due,status,title,claim_id,claim_until)
      VALUES(1,1,'CAMP','2027-01-02','local','2027-01-03T10:00','scheduled','Sample',gen_random_uuid(),1999999999999)`)
  })
  const config = { store, archive, images, recipient, release }
  await assert.rejects(backup(config), /verification/)
  const completed = () =>
    [...archive.data.keys()].filter((k) => /^(frequent|daily)\/[\w-]+\/[a-f0-9]{64}\.age$/.test(k))
  assert.equal(completed().length, 0)
  for (const name of names)
    await images.put(
      name,
      await sharp({ create: { width: 50, height: 50, channels: 3, background: 'blue' } })
        .webp()
        .toBuffer(),
    )
  const expected = new Map(images.data)
  const result = await backup(config)
  assert.equal(result.images, 2)
  assert.equal(result.tables, 18)
  await backup(config)
  assert.equal(completed().length, 2)
  assert.equal([...archive.data.keys()].filter((k) => k.startsWith('media/') && k.endsWith('.age')).length, 2)
  const daily = storage()
  const old = await backup({ ...config, archive: daily, selfContained: true })
  const retained = await backup({ ...config, archive: daily, selfContained: true })
  const expired = old.set.slice(0, old.set.lastIndexOf('/') + 1)
  for (const key of daily.data.keys()) if (key.startsWith(expired)) daily.data.delete(key)
  assert.ok([...daily.data.keys()].every((k) => k.startsWith(retained.set.split('/').slice(0, 2).join('/') + '/')))
  assert.equal([...daily.data.keys()].filter((k) => k.includes('/media/')).length, 2)
  assert.ok(
    [...archive.data.values()].every(
      (item) => !item.includes('guest@example.org') && !item.includes('Private fictional revision'),
    ),
  )
  const was = await store.read((sql) => sql.get('SELECT delivery_key FROM invitations'))
  const history = await store.read((sql) => sql.all('SELECT * FROM history ORDER BY rev'))
  const snapshot = await docs.staffState('pajulahti')
  // Close and remove the source cluster database and simulated store before starting recovery.
  await original.close()
  closed = true
  images.data.clear()
  const restore = {
    set: result.set,
    archive,
    identity,
    release,
    imagesFor: (id) => {
      assert.notEqual(id, original.id)
      return destination
    },
  }
  await assert.rejects(recovery({ ...restore, identity: await generateIdentity() }))
  await assert.rejects(recovery({ ...restore, release: 'wrong' }))
  const part = result.set.slice(0, result.set.lastIndexOf('/')) + '/docs-0.age'
  const bytes = archive.data.get(part)
  archive.data.set(part, bytes.subarray(5))
  await assert.rejects(recovery(restore), /verification/)
  archive.data.set(part, bytes)
  const media = [...archive.data.keys()].find((key) => key.startsWith('media/') && key.endsWith('.age'))
  const encrypted = archive.data.get(media)
  archive.data.delete(media)
  await assert.rejects(
    freshPostgres(null, false, await recovery({ ...restore, imagesFor: () => storage() })),
    /verification/,
  )
  archive.data.set(media, encrypted)
  const isolated = storage()
  const fromDaily = await recovery({
    ...restore, set: retained.set, archive: daily, imagesFor: () => isolated,
  })
  const dailyDB = await freshPostgres(null, false, fromDaily)
  await dailyDB.close()
  assert.deepEqual(isolated.data, expected)
  const start = performance.now()
  const recovered = await freshPostgres(null, false, await recovery(restore))
  const runtime = postgresStore({ url: recovered.runtime, id: recovered.id, environment: 'test' })
  t.after(async () => {
    await runtime.close()
    await recovered.close()
  })
  assert.deepEqual(destination.data, expected)
  const reader = createGuideDocuments(runtime)
  assert.deepEqual(await reader.staffState('pajulahti'), snapshot)
  await runtime.read(async (sql) => {
    assert.deepEqual(await sql.all('SELECT * FROM history ORDER BY rev'), history)
    assert.equal((await sql.get('SELECT count(*) AS n FROM sessions')).n, 0)
    assert.equal((await sql.get('SELECT count(*) AS n FROM visit_sessions')).n, 0)
    assert.equal(
      (await sql.get('SELECT used_at FROM coupon_uses WHERE stay=1 AND coupon=8')).used_at,
      1799964000000,
    )
    assert.equal((await sql.get('SELECT disabled FROM auth')).disabled, true)
    assert.ok((await sql.get('SELECT revoked FROM content_keys')).revoked)
    assert.deepEqual(
      await sql.get(
        'SELECT delivery_key,status,claim_id FROM invitations i JOIN stays s ON s.id=i.stay JOIN campaigns c ON c.id=i.campaign',
      ),
      { ...was, status: 'scheduled', claim_id: null },
    )
  })
  const undo = await reader.reviews.undo(1, { version: snapshot.version })
  assert.equal(undo.state.version, snapshot.version + 1)
  assert.equal(
    await runtime.read(async (sql) => (await sql.get("SELECT draft FROM docs WHERE id='pajulahti'")).draft),
    exact,
  )
  const next = await reader.staffEdit('pajulahti', 'publish', undo.state)
  assert.equal(next.state.history[0].rev, snapshot.history[0].rev + 1)
  t.diagnostic(
    'Restore and checks including new database setup: ' + Math.round(performance.now() - start) + ' ms',
  )
})

test('Scheduled exports serialize on PostgreSQL and release the lock after a failed transfer', async (t) => {
  const db = await freshPostgres()
  t.after(() => db.close())
  const archive = storage()
  const release = 'e'.repeat(40)
  const recipient = await identityToRecipient(await generateIdentity())
  const opts = {
    source: db.id,
    release,
    key: randomBytes(32).toString('base64url'),
    store: db.owner,
    archive,
    start: Date.now() - 10000,
    end: Date.now() + 600000,
    clock: Date.now,
    capture: () => backup({ store: db.owner, images: storage(), archive, recipient, release }),
  }
  await assert.rejects(
    scheduledBackup({
      ...opts,
      capture: async () => {
        await assert.rejects(scheduledBackup(opts), /recovery point/)
        throw Error('Interrupted')
      },
    }),
    /Interrupted/,
  )
  assert.equal(archive.data.size, 0)
  const first = await scheduledBackup(opts)
  assert.equal(first.status, 'written')
  const repeated = await scheduledBackup(opts)
  assert.equal(repeated.status, 'verified')
  assert.deepEqual(repeated.point, first.point)
  assert.equal((await checkSchedule(opts)).latest.set, first.point.set)
})

test('Archive adapter scopes SDK requests to EU R2, disallows overwrites and propagates outages', async (t) => {
  assert.throws(() => euArchive({}))
  let endpoint
  t.mock.method(S3Client.prototype, 'send', async function (cmd) {
    endpoint = (await this.config.endpoint()).hostname
    assert.equal(cmd.input.Bucket, 'fictional-test')
    if (cmd.input.Key === 'missing') throw Object.assign(Error(), { name: 'NoSuchKey' })
    if (cmd.input.Key === 'denied') throw Error('denied')
    assert.equal(cmd.input.IfNoneMatch, '*')
  })
  const archive = euArchive({
    GUIDE_R2_ACCOUNT: 'a'.repeat(32),
    GUIDE_R2_BUCKET: 'fictional-test',
    GUIDE_R2_KEY: randomUUID(),
    GUIDE_R2_SECRET: randomUUID(),
  })
  t.after(() => archive.close())
  assert.equal(await archive.get('missing'), null)
  await assert.rejects(archive.get('denied'), /denied/)
  await archive.put('set', Buffer.from('test'))
  assert.equal(endpoint, 'a'.repeat(32) + '.eu.r2.cloudflarestorage.com')
})

test('A missing or stale receipt fails the backup age check', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'fictional-backup-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const check = () =>
    spawnSync(process.execPath, ['scripts/recovery.js', 'check'], {
      env: { ...process.env, GUIDE_RECEIPTS: dir },
    }).status
  assert.equal(check(), 1)
  for (const [age, status] of [
    [0, 0],
    [3600000, 1],
  ]) {
    writeFileSync(join(dir, 'latest.json'), JSON.stringify({ snapshot: new Date(Date.now() - age) }))
    assert.equal(check(), status)
  }
})
