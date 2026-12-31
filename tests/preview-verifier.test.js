import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { backupWindow, pointKey, scheduledBackup } from '../postgres/backupSchedule.js'
import { verifyPreview, handleVerifier } from '../scripts/preview-verifier.js'

const due = Date.parse('2027-01-10T00:00:00Z')
const day = 86400000
const secret = () => randomBytes(32).toString('base64url')

async function fixture(campus = 'pajulahti', change = {}) {
  const env = {
    GUIDE_PREVIEW_CAMPUS: campus,
    GUIDE_PG_ENV: 'staging',
    GUIDE_PG_ID: randomUUID(),
    VERCEL_ENV: 'production',
    VERCEL_REGION: 'fra1',
    VERCEL_PROJECT_ID: 'test',
    GUIDE_VERIFIER_PROJECT_ID: 'test',
    GUIDE_R2_BUCKET: campus + '-recovery-stg-1228',
    GUIDE_BACKUP_START: new Date(due - 9 * day).toISOString(),
    GUIDE_BACKUP_STOP: 'continuous',
    GUIDE_RELEASE: 'b'.repeat(40),
    GUIDE_BACKUP_SIGNING_KEY: secret(),
    CRON_SECRET: secret(),
  }
  const objects = new Map()
  const get = async (k) => objects.get(k) ?? null
  const source = env.GUIDE_PG_ID
  const key = env.GUIDE_BACKUP_SIGNING_KEY
  for (let ms = due - 6 * day; ms <= due; ms += day) {
    const data = randomBytes(24)
    const set = ['daily', randomUUID(), createHash('sha256').update(data).digest('hex')].join('/')
    objects.set(set + '.age', data)
    await scheduledBackup({
      ...backupWindow(env),
      source,
      key,
      clock: () => ms,
      store: { read: (fn) => fn({ get: async () => ({ locked: true }) }) },
      archive: { get, put: (k, v) => objects.set(k, v) },
      capture: async () => ({
        set,
        snapshot: new Date(ms + 20000),
        release: env.GUIDE_RELEASE,
        tables: 18,
        images: 0,
        blobAuth: 'oidc',
        ...change,
      }),
    })
  }
  const run = (now = due + 300000) => verifyPreview(env, now, () => ({ get, close() {} }))
  return { env, run, objects, path: (ms) => pointKey({ source }, ms) }
}

test('both campuses require seven daily sets, with a five-minute grace at UTC midnight', async () => {
  for (const campus of ['pajulahti', 'kisakallio']) {
    const { run, objects, path } = await fixture(campus)
    const scheduled = due + 10 * 60000
    assert.equal(await run(scheduled), new Date(due).toISOString())
    assert.equal(await run(), new Date(due).toISOString())
    assert.equal(await run(due + day - 1), new Date(due).toISOString())
    objects.delete(path(due))
    await assert.rejects(run(scheduled))
    assert.equal(await run(due + 299999), new Date(due - day).toISOString())
    await assert.rejects(run())
    for (const slot of [due - day, due - 6 * day]) {
      const x = await fixture(campus)
      x.objects.delete(x.path(slot))
      await assert.rejects(x.run())
    }
  }
})

test('the first week checks only due midnights and enforces the pinned transition', async () => {
  const { env, run, objects, path } = await fixture()
  env.GUIDE_BACKUP_START = new Date(due - day - 1000).toISOString()
  objects.delete(path(due - 2 * day))
  assert.equal(await run(), new Date(due).toISOString())
  env.GUIDE_PREVIOUS_RELEASE = 'a'.repeat(40)
  env.GUIDE_RELEASE_FROM = new Date(due).toISOString()
  await assert.rejects(run())
})

test('reject invalid signatures, manifest changes, fallback credentials and scope drift', async () => {
  const { run, objects, path } = await fixture()
  const receipt = JSON.parse(objects.get(path(due)))
  const set = JSON.parse(receipt.body).set
  objects.set(set + '.age', randomBytes(12))
  await assert.rejects(run())
  for (const patch of [
    { GUIDE_BACKUP_SIGNING_KEY: secret() },
    { GUIDE_RELEASE: 'a'.repeat(40) },
    { GUIDE_PG_ENV: 'production' },
    { VERCEL_REGION: 'iad1' },
    { VERCEL_PROJECT_ID: 'other' },
    { GUIDE_R2_BUCKET: 'kisakallio-recovery-stg-1228' },
    { GUIDE_PG_ID: randomUUID() },
    { GUIDE_BACKUP_URL: 'forbidden' },
    { GUIDE_RECOVERY_KEY_FILE: 'forbidden' },
  ]) {
    const x = await fixture()
    Object.assign(x.env, patch)
    await assert.rejects(x.run())
  }
  for (const patch of [{ tables: 17 }, { blobAuth: 'fallback' }])
    await assert.rejects((await fixture('kisakallio', patch)).run())
})

test('only authenticated cron can verify and failures reveal no details', async (t) => {
  const { env } = await fixture()
  const log = t.mock.method(console, 'error', () => {})
  t.mock.method(console, 'log', () => {})
  const invoke = async (method, authorization, verify) => {
    const res = {
      setHeader() {},
      writeHead(status) {
        this.status = status
        return this
      },
      end(body) {
        assert.equal(body, undefined)
      },
    }
    await handleVerifier({ method, headers: { authorization } }, res, env, verify)
    return res.status
  }
  const auth = 'Bearer ' + env.CRON_SECRET
  let calls = 0
  const success = async () => {
    calls++
    return new Date(due).toISOString()
  }
  assert.equal(await invoke('POST', auth, success), 405)
  assert.equal(await invoke('GET', undefined, success), 401)
  assert.equal(await invoke('GET', 'Bearer ' + secret(), success), 401)
  assert.equal(await invoke('GET', auth, success), 204)
  assert.equal(calls, 1)
  assert.equal(
    await invoke('GET', auth, async () => {
      throw Error('private')
    }),
    503,
  )
  assert.deepEqual(log.mock.calls[0].arguments, ['Preview backup verification failed'])
})

test('standalone verifier build excludes guide, database and backup writer entry points', async (t) => {
  const dir = execFileSync(process.execPath, ['scripts/build-preview-verifier.js'], {
    encoding: 'utf8',
  }).trim()
  assert.match(dir, /^tmp[\\/]preview-verifier-[a-zA-Z0-9]+$/)
  t.after(() => rm(dir, { recursive: true, force: true }))
  const read = async (f) => JSON.parse(await readFile(join(dir, f), 'utf8'))
  assert.deepEqual(await readdir(join(dir, 'api')), ['verify.js'])
  assert.deepEqual((await readdir(join(dir, 'postgres'))).sort(), ['archive.js', 'backupSchedule.js'])
  assert.deepEqual(Object.keys((await read('package.json')).dependencies), ['@aws-sdk/client-s3'])
  const v = await read('vercel.json')
  assert.deepEqual(v.crons, [{ path: '/api/verify', schedule: '10 0 * * *' }])
  assert.deepEqual(v.regions, ['fra1'])
})
