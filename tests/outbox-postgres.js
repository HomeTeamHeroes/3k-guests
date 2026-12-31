import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { freshPostgres } from './guide-fixture.js'
import { postgresStore } from '../postgres/store.js'
import { migrateGuide } from '../postgres/migrate.js'
import { claimDue, releaseClaim, runOutbox } from '../postgres/outbox.js'
import { scheduled } from '../postgres/scheduled.js'

async function fixture(t, n = 1, due = '2026-03-29T03:30') {
  const target = await freshPostgres()
  const store = postgresStore({ url: target.runtime, id: target.id, environment: 'test' })
  t.after(async () => {
    await store.close()
    await target.close()
  })
  await store.write(async (sql) => {
    await sql.run("INSERT INTO campaigns(campus,settings,created) VALUES('pajulahti','{}',0)")
    await sql.run(
      `INSERT INTO stays(campus,name,email,"checkIn","checkOut",code,access)
      SELECT 'pajulahti','Sample',id||'@example.org','2026-03-27','2026-03-28','F',id::text FROM generate_series(1,?::int) id`,
      n,
    )
    await sql.run(
      `INSERT INTO invitations(campaign,stay,code,"checkOut",mode,due,status,title)
      SELECT 1,id,code,"checkOut",'local',?,'scheduled','Fictional' FROM stays`,
      due,
    )
  })
  return { store, target, rows: () => store.read((sql) => sql.all('SELECT * FROM invitations ORDER BY id')) }
}

const skipped = () => new Date('2026-03-29T01:00Z')
const later = () => new Date('2026-03-29T01:03Z')

test('Campus invitations still run after local member and staff sessions are retired', async (t) => {
  const { target, store } = await fixture(t)
  await target.owner.write(async (sql) => {
    await sql.run(
      'ALTER TABLE guide.coupon_uses ADD CONSTRAINT member_receipts_retired CHECK (member IS NULL) NOT VALID',
    )
    await sql.run(`REVOKE ALL ON guide.klubi_sessions, guide.sessions FROM "${target.name}"`)
  })
  await assert.rejects(
    store.read((sql) => sql.all('SELECT * FROM klubi_sessions')),
    /permission denied/,
  )
  assert.equal((await runOutbox(store, skipped)).released, 1)
  assert.equal((await runOutbox(store, skipped)).pending, 0)
})

test('Concurrent triggers catch up a missed Helsinki hour in bounded batches without changing released tokens', async (t) => {
  const { store, rows } = await fixture(t, 1101)
  assert.equal((await runOutbox(store, () => new Date('2026-03-29T00:59Z'))).released, 0)
  const runs = await Promise.all([1, 2, 3, 4].map(() => runOutbox(store, skipped)))
  assert.ok(runs.every((r) => r.claimed <= 500 && r.released === r.claimed))
  assert.equal(
    runs.reduce((sum, r) => sum + r.released, 0),
    1101,
  )
  const ready = await rows()
  assert.equal(new Set(ready.map((r) => r.delivery_key)).size, 1101)
  assert.equal(new Set(ready.map((r) => r.token)).size, 1101)
  assert.ok(ready.every((r) => r.status === 'ready' && r.claim_id === null && r.token.length === 64))
  assert.equal((await runOutbox(store, later)).pending, 0)
  assert.deepEqual(await rows(), ready)
})

test('A stopped worker loses its lease. Cancellation wins and expired or superseded claims cannot release a token', async (t) => {
  const { store, rows } = await fixture(t, 2)
  const before = await rows()
  const lost = await store.write((sql) => claimDue(sql, skipped()))
  assert.equal(lost.count, 2)
  assert.equal((await runOutbox(store, skipped)).claimed, 0)
  await store.write((sql) =>
    sql.run("UPDATE invitations SET status='cancelled',claim_id=NULL,claim_until=NULL WHERE id=2"),
  )
  assert.equal(await store.write((sql) => releaseClaim(sql, lost.claim, later())), 0)
  const recovered = await store.write((sql) => claimDue(sql, later()))
  assert.equal(recovered.count, 1)
  assert.equal(await store.write((sql) => releaseClaim(sql, lost.claim, skipped())), 0)
  await assert.rejects(
    store.write(async (sql) => {
      assert.equal(await releaseClaim(sql, recovered.claim, later()), 1)
      throw Error('Rollback release')
    }),
    /Rollback release/,
  )
  assert.equal((await rows())[0].token, null)
  assert.equal(await store.write((sql) => releaseClaim(sql, recovered.claim, later())), 1)
  const after = await rows()
  assert.equal(after[0].delivery_key, before[0].delivery_key)
  assert.equal(after[1].token, null)
  assert.equal(after[1].status, 'cancelled')
})

test('Repeated Helsinki minute, expired sessions and uncertain SMTP rows are safe on replay', async (t) => {
  const { store, rows } = await fixture(t, 4, '2026-10-25T03:30')
  await store.write(async (sql) => {
    await sql.run("UPDATE invitations SET mode='smtp' WHERE id>1")
    await sql.run("UPDATE invitations SET status='sending' WHERE id=3")
    await sql.run("UPDATE invitations SET status='failed' WHERE id=4")
    await sql.run("INSERT INTO visit_sessions VALUES('expired',1,1),('current',2,1999999999999)")
  })
  assert.equal((await runOutbox(store, () => new Date('2026-10-25T00:30Z'))).released, 1)
  const first = await rows()
  assert.deepEqual(
    first.map((r) => r.status),
    ['ready', 'scheduled', 'sending', 'failed'],
  )
  assert.equal((await runOutbox(store, () => new Date('2026-10-25T01:30Z'))).released, 0)
  assert.deepEqual(await rows(), first)
  assert.deepEqual(await store.read((sql) => sql.all('SELECT key FROM visit_sessions')), [{ key: 'current' }])
  await runOutbox(store, () => new Date(first[0].expires))
  assert.equal((await rows())[0].token, null)
})

test('Version 3 upgrade assigns delivery keys to existing invitations and retains their status', async (t) => {
  const { store, target, rows } = await fixture(t)
  const [before] = await rows()
  await target.owner.write(async (sql) => {
    await sql.run('DROP INDEX guide.pending_outbox')
    await sql.run('DROP TABLE guide.coupon_uses')
    await sql.run(
      'ALTER TABLE guide.auth DROP COLUMN mfa_secret, DROP COLUMN mfa_step, DROP COLUMN staff_role, ADD COLUMN publish boolean NOT NULL, ADD COLUMN surveys boolean NOT NULL',
    )
    await sql.run(
      'ALTER TABLE guide.invitations DROP COLUMN claim_id, DROP COLUMN claim_until, DROP COLUMN delivery_key',
    )
    await sql.run('UPDATE guide.identity SET schema_version=3')
  })
  await assert.rejects(runOutbox(store), /identity/)
  await migrateGuide({ url: target.url, role: target.name, environment: 'test', upgrade: target.id })
  const [after] = await rows()
  assert.notEqual(after.delivery_key, before.delivery_key)
  assert.deepEqual({ ...after, delivery_key: before.delivery_key }, before)
})

test('Daily runs catch up after a missed morning without releasing future links or rotating ready ones', async (t) => {
  const { store, rows } = await fixture(t, 3, '2026-03-28T09:00')
  await store.write(async (sql) => {
    await sql.run("UPDATE invitations SET due='2026-03-28T09:01' WHERE id=2")
    await sql.run("UPDATE invitations SET due='2026-03-30T10:01' WHERE id=3")
  })
  const morning = (day) => () => new Date('2026-03-' + day + 'T07:00Z')
  assert.equal((await runOutbox(store, morning(28))).released, 1)
  const [first] = await rows()
  assert.equal((await runOutbox(store, morning(30))).released, 1)
  const [ready, late, future] = await rows()
  assert.deepEqual(ready, first)
  assert.equal(late.status, 'ready')
  assert.equal(future.status, 'scheduled')
  assert.equal(future.token, null)
  assert.equal((await runOutbox(store, morning(30))).released, 0)
  assert.equal((await runOutbox(store, morning(31))).released, 1)
})

test('The isolated worker build requires its own secret, respects pauses and returns only aggregate counts', async (t) => {
  const { target, rows } = await fixture(t, 1, '2020-01-01T00:00')
  const root = execFileSync(process.execPath, ['scripts/build-worker.js'], { encoding: 'utf8' }).trim()
  const config = JSON.parse(readFileSync(resolve(root, 'vercel.json')))
  assert.deepEqual(config.crons, [{ path: '/api/cron', schedule: '0 7 * * *' }])
  const backup = execFileSync(process.execPath, ['scripts/build-backup.js'], { encoding: 'utf8' }).trim()
  const backupConfig = JSON.parse(readFileSync(resolve(backup, 'vercel.json')))
  assert.deepEqual(backupConfig.crons, [{ path: '/api/backup', schedule: '0 0 * * *' }])
  const { default: cron } = await import(pathToFileURL(resolve(root, 'api/cron.js')))
  const server = createServer(cron).listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const secret = randomUUID()
  const call = (value = secret, method = 'GET') =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/cron', {
      method,
      headers: { authorization: 'Bearer ' + value },
    })
  for (const key of ['GUIDE_OPERATOR_URL', 'GUIDE_MIGRATION_URL', 'SURVEY_SMTP_HOST', 'CRON_SECRET'])
    delete process.env[key]
  Object.assign(process.env, {
    GUIDE_PG_URL: target.runtime,
    GUIDE_PG_ENV: 'test',
    GUIDE_PG_ID: target.id,
    SURVEY_QUEUE_PAUSED: '1',
  })
  assert.equal((await call()).status, 401)
  process.env.CRON_SECRET = secret
  assert.equal((await call(randomUUID())).status, 401)
  assert.equal((await call(secret, 'POST')).status, 405)
  assert.deepEqual(await (await call()).json(), { paused: true })
  process.env.SURVEY_QUEUE_PAUSED = '0'
  await assert.rejects(scheduled({ ...process.env, SURVEY_SMTP_HOST: 'example.invalid' }))
  process.env.GUIDE_PG_ID = randomUUID()
  assert.equal((await call()).status, 503)
  assert.equal((await rows())[0].status, 'scheduled')
  process.env.GUIDE_PG_ID = target.id
  const response = await call()
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await response.json(), { claimed: 1, released: 1, pending: 0, oldest: null })
  assert.equal((await (await call()).json()).released, 0)
})
