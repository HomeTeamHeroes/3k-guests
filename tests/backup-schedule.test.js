import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { checkHeartbeat, verifyAndReport } from '../scripts/recovery-watchdog.js'
import { previewBackupImages } from '../postgres/previewBackupImages.js'
import {
  backupWindow,
  readPoint,
  checkSchedule,
  scheduledBackup,
  pointKey,
} from '../postgres/backupSchedule.js'

const slot = Date.parse('2026-12-29T00:00:00Z')
const minute = 60000
function fixture() {
  const values = new Map()
  const archive = {
    get: async (k) => values.get(k) ?? null,
    put: async (k, v) => {
      assert.ok(!values.has(k))
      values.set(k, v)
    },
  }
  const opts = {
    archive,
    source: randomUUID(),
    key: randomBytes(32).toString('base64url'),
    release: 'b'.repeat(40),
    start: slot - 1000,
    end: slot + 86400000,
    clock: () => slot + minute,
    store: { read: (fn) => fn({ get: async () => ({ locked: true }) }) },
    capture: async () => {
      const ms = opts.clock()
      const bytes = randomBytes(28)
      const tier = ms % 86400000 < 30 * minute ? 'daily' : 'frequent'
      const set = [tier, randomUUID(), createHash('sha256').update(bytes).digest('hex')].join('/')
      await archive.put(set + '.age', bytes)
      return { set, snapshot: new Date(ms), release: opts.release, tables: 17, images: 1 }
    },
  }
  return { opts, values }
}
test('Only explicit continuous preview backups survive the original seven-day stop', async () => {
  const { opts } = fixture()
  const env = {
    GUIDE_RELEASE: opts.release,
    GUIDE_BACKUP_START: '2026-12-28T08:00:00Z',
    GUIDE_BACKUP_STOP: '2027-01-04T08:00:00Z',
  }
  const stop = Date.parse(env.GUIDE_BACKUP_STOP)
  opts.clock = () => stop
  assert.equal((await scheduledBackup({ ...opts, ...backupWindow(env) })).status, 'stopped')
  for (const bad of [undefined, '', 'forever', 'continuous ', '2027-01-04T08:00:01Z'])
    assert.throws(() => backupWindow({ ...env, GUIDE_BACKUP_STOP: bad }))
  env.GUIDE_BACKUP_STOP = 'continuous'
  assert.throws(() => backupWindow({ ...env, GUIDE_BACKUP_START: undefined }))
  Object.assign(opts, backupWindow(env))
  // During the midnight run the monitor still requires yesterday's daily copy.
  opts.clock = () => stop - 480 * minute - 86400000
  await scheduledBackup(opts)
  for (const ms of [stop - 480 * minute, stop - 30 * minute, stop, stop + 30 * minute]) {
    opts.clock = () => ms
    assert.equal((await scheduledBackup(opts)).status, 'written')
    assert.equal((await checkSchedule(opts)).ageMinutes, 0)
  }
})
test('A release change preserves the midnight receipt and pins each half hour to one build', async () => {
  const { opts, values } = fixture()
  const env = {
    GUIDE_RELEASE: 'c'.repeat(40),
    GUIDE_PREVIOUS_RELEASE: opts.release,
    GUIDE_RELEASE_FROM: '2026-12-29T00:30:00Z',
    GUIDE_BACKUP_START: '2026-12-28T08:00:00Z',
    GUIDE_BACKUP_STOP: 'continuous',
  }
  for (const bad of [
    { GUIDE_PREVIOUS_RELEASE: undefined },
    { GUIDE_PREVIOUS_RELEASE: env.GUIDE_RELEASE },
    { GUIDE_RELEASE: 'typo' },
    { GUIDE_RELEASE_FROM: undefined },
    { GUIDE_RELEASE_FROM: '2026-12-29T00:31:00Z' },
    { GUIDE_RELEASE_FROM: '2026-12-28T08:00:00Z' },
  ])
    assert.throws(() => backupWindow({ ...env, ...bad }))
  const next = backupWindow(env)
  await assert.rejects(scheduledBackup({ ...opts, ...next }))
  assert.equal(values.size, 0)
  await scheduledBackup(opts)
  Object.assign(opts, next)
  assert.equal((await scheduledBackup(opts)).status, 'verified')
  assert.equal(values.size, 2)
  opts.clock = () => slot + 31 * minute
  assert.equal((await checkSchedule(opts)).latest.release, env.GUIDE_PREVIOUS_RELEASE)
  assert.equal((await scheduledBackup(opts)).status, 'written')
  assert.equal((await checkSchedule(opts)).latest.release, env.GUIDE_RELEASE)
  await assert.rejects(checkSchedule({ ...opts, previousRelease: 'a'.repeat(40) }))
  await assert.rejects(checkSchedule({ ...opts, releaseFrom: slot + 60 * minute }))
})
test('Several same-day releases preserve every earlier receipt and the daily pin', async () => {
  const { opts } = fixture()
  const start = '2026-12-28T08:00:00Z'
  const first = { release: 'a'.repeat(40), until: '2026-12-29T00:00:00Z' }
  const midnight = { release: opts.release, until: '2026-12-29T05:00:00Z' }
  const env = {
    GUIDE_RELEASE: 'd'.repeat(40),
    GUIDE_RELEASE_FROM: '2026-12-29T07:00:00Z',
    GUIDE_PREVIOUS_RELEASE: 'c'.repeat(40),
    GUIDE_BACKUP_START: start,
    GUIDE_BACKUP_STOP: 'continuous',
    GUIDE_RELEASE_HISTORY: JSON.stringify([first, midnight]),
  }
  for (const history of [
    [],
    {},
    [null],
    [midnight, first],
    [first, first],
    [{ ...first, until: start }],
    [{ ...first, until: '2026-12-29T01:02:00Z' }],
    [{ ...first, until: env.GUIDE_RELEASE_FROM }],
    [{ ...first, release: 'invalid' }],
    [{ ...first, release: env.GUIDE_PREVIOUS_RELEASE }],
  ])
    assert.throws(() => backupWindow({ ...env, GUIDE_RELEASE_HISTORY: JSON.stringify(history) }))
  assert.throws(() =>
    backupWindow({ ...env, GUIDE_RELEASE_FROM: undefined, GUIDE_PREVIOUS_RELEASE: undefined }),
  )
  const window = backupWindow(env)
  opts.start = Date.parse(start)
  for (const [offset, release] of [
    [-30, first.release],
    [0, midnight.release],
    [270, midnight.release],
    [300, env.GUIDE_PREVIOUS_RELEASE],
    [390, env.GUIDE_PREVIOUS_RELEASE],
  ]) {
    opts.release = release
    opts.clock = () => slot + (offset + 1) * minute
    await assert.rejects(scheduledBackup({ ...opts, ...window }))
    await scheduledBackup(opts)
    assert.equal((await scheduledBackup({ ...opts, ...window })).status, 'verified')
  }
  Object.assign(opts, window)
  opts.clock = () => slot + 421 * minute
  const capture = opts.capture
  opts.capture = async () => ({ ...(await capture()), blobAuth: 'oidc' })
  assert.equal((await scheduledBackup(opts)).point.blobAuth, 'oidc')
  assert.equal((await checkSchedule(opts)).latest.release, env.GUIDE_RELEASE)
  await assert.rejects(checkSchedule({ ...opts, history: window.history.slice(0, 1) }))
  await assert.rejects(readPoint({ ...opts, previousRelease: first.release }, slot + 390 * minute))
  assert.equal((await readPoint(opts, slot - 30 * minute)).release, first.release)
})
test('A preview writer proves OIDC access on empty and cached runs without passing a static token', async () => {
  const storeId = 'store_test'
  const source = randomUUID()
  const prefix = 'guide/' + source + '/images/'
  for (const token of ['standby', undefined]) {
    let checks = 0
    const sdk = {
      async list(options) {
        assert.equal(options.storeId, storeId)
        assert.equal(options.token, undefined)
        assert.equal(options.prefix, prefix)
        assert.equal(options.limit, 1)
        checks++
        return { blobs: [] }
      },
      async get(path, options) {
        assert.equal(path, prefix + '1.webp')
        assert.deepEqual(options, { access: 'private', storeId, useCache: false })
        return 'image'
      },
    }
    const env = { GUIDE_BLOB_STORE_ID: storeId, GUIDE_BLOB_READ_WRITE_TOKEN: token }
    const images = await previewBackupImages(env, source, sdk)
    assert.equal(checks, 1)
    assert.equal(images.auth, 'oidc')
    assert.equal(await images.read('1.webp'), 'image')
    await assert.rejects(previewBackupImages({ ...env, BLOB_READ_WRITE_TOKEN: 'ambiguous' }, source, sdk))
    await assert.rejects(
      previewBackupImages(env, source, { list: async () => ({ blobs: [{ pathname: 'other' }] }) }),
    )
  }
})
test('Fallback is explicit for failed probes and reads, never counted as OIDC', async () => {
  const env = { GUIDE_BLOB_STORE_ID: 'store_test', GUIDE_BLOB_READ_WRITE_TOKEN: 'standby' }
  for (const failProbe of [true, false]) {
    const attempts = []
    const sdk = {
      async list({ storeId }) {
        if (failProbe && storeId) throw Error('unavailable')
        return { blobs: [] }
      },
      async get(path, options) {
        attempts.push(options.storeId || options.token)
        if (options.storeId) throw Error('access denied')
        return 'ok'
      },
    }
    const reader = await previewBackupImages(env, randomUUID(), sdk)
    assert.equal(await reader.read('1.webp'), 'ok')
    assert.equal(await reader.read('2.webp'), 'ok')
    assert.equal(reader.auth, 'fallback')
    assert.deepEqual(attempts, [...(failProbe ? [] : ['store_test']), 'standby', 'standby'])
  }
  const denied = {
    list: async () => {
      throw Error('denied')
    },
  }
  await assert.rejects(previewBackupImages(env, randomUUID(), denied))
  await assert.rejects(previewBackupImages({ GUIDE_BLOB_STORE_ID: 'store_one' }, randomUUID(), denied))
})
test('A repeated slot reuses only a verified receipt and the matching encrypted manifest', async () => {
  const { opts, values } = fixture()
  const first = await scheduledBackup(opts)
  assert.equal(first.status, 'written')
  assert.equal((await scheduledBackup(opts)).status, 'verified')
  assert.equal(values.size, 2)
  const point = await readPoint(opts, slot)
  assert.match(point.set, /^daily\//)
  await assert.rejects(readPoint({ ...opts, key: randomBytes(32).toString('base64url') }, slot))
  values.set(point.set + '.age', Buffer.from('damaged'))
  await assert.rejects(scheduledBackup(opts))
  assert.equal(values.size, 2)
})
test('Concurrent jobs, incomplete uploads, receipt substitution and expiry cannot report success', async () => {
  const { opts, values } = fixture()
  const busy = { read: (fn) => fn({ get: async () => ({ locked: false }) }) }
  await assert.rejects(scheduledBackup({ ...opts, store: busy }))
  await assert.rejects(
    scheduledBackup({
      ...opts,
      capture: async () => {
        throw Error('offline')
      },
    }),
  )
  assert.equal(values.size, 0)
  assert.equal((await scheduledBackup({ ...opts, clock: () => opts.end })).status, 'stopped')
  assert.equal(values.size, 0)
  await scheduledBackup(opts)
  opts.clock = () => slot + 31 * minute
  await scheduledBackup(opts)
  const k = pointKey(opts, slot + 30 * minute)
  values.set(k, values.get(pointKey(opts, slot)))
  await assert.rejects(checkSchedule(opts))
})
test('Monitoring fails on a missing daily point or a snapshot at least an hour old', async () => {
  const { opts, values } = fixture()
  await scheduledBackup(opts)
  opts.clock = () => slot + 31 * minute
  await scheduledBackup(opts)
  opts.clock = () => slot + 90 * minute
  assert.equal((await checkSchedule(opts)).ageMinutes, 59)
  opts.clock = () => slot + 91 * minute
  await assert.rejects(checkSchedule(opts))
  opts.clock = () => slot + 40 * minute
  values.delete(pointKey(opts, slot))
  await assert.rejects(checkSchedule(opts))
  assert.equal((await checkSchedule({ ...opts, start: slot + 30 * minute })).ageMinutes, 9)
})
test('A separate heartbeat probe detects monitor outages, rejected reads, missed midnight and stale copies', async (t) => {
  const dir = await mkdtemp(resolve(tmpdir(), 'guide-watchdog-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const scope = 'pajulahti-production'
  const { opts, values } = fixture()
  await scheduledBackup(opts)
  opts.clock = () => slot + 31 * minute
  await scheduledBackup(opts)
  const check = (now = opts.clock()) => checkHeartbeat(dir, scope, () => now)
  const verify = (config = opts) => verifyAndReport(dir, scope, () => checkSchedule(config), opts.clock)
  await assert.rejects(check())
  await verify()
  await check(opts.clock() + 10 * minute - 1)
  await assert.rejects(check(opts.clock() + 10 * minute))
  await assert.rejects(check(opts.clock() - 1))
  await assert.rejects(checkHeartbeat(dir, 'kisakallio-staging', opts.clock))
  await assert.rejects(checkHeartbeat(dir, 'kisakallio-production', opts.clock))
  await verifyAndReport(dir, 'kisakallio-production', () => checkSchedule(opts), opts.clock)
  await checkHeartbeat(dir, 'kisakallio-production', opts.clock)
  await assert.rejects(checkHeartbeat(dir, 'kisakallio-staging', opts.clock))
  await assert.rejects(
    verify({
      ...opts,
      archive: {
        get: async () => {
          throw Error('denied')
        },
      },
    }),
    /denied/,
  )
  await assert.rejects(check())
  await verify()
  await check()
  const key = pointKey(opts, slot)
  const receipt = values.get(key)
  values.delete(key)
  await assert.rejects(verify())
  await assert.rejects(check())
  values.set(key, receipt)
  await verify()
  await check()
  opts.clock = () => slot + 91 * minute
  await assert.rejects(verify())
  await assert.rejects(check())
})
test('The watchdog CLI reports a failed verifier immediately without copying credentials or logs', async (t) => {
  const dir = await mkdtemp(resolve(tmpdir(), 'guide-watchdog-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const cli = (action, scope, campus) =>
    spawnSync(process.execPath, ['scripts/recovery-watchdog.js', action, scope, dir], {
      env:
        action === 'check'
          ? {}
          : {
              GUIDE_PG_ENV: 'staging',
              GUIDE_PREVIEW_CAMPUS: campus,
              GUIDE_BACKUP_URL: 'forbidden',
            },
      encoding: 'utf8',
    })
  for (const campus of ['pajulahti', 'kisakallio']) {
    const scope = campus + '-staging'
    await verifyAndReport(dir, scope, async () => {})
    assert.equal(cli('check', scope).status, 0)
    const result = cli('verify', scope, campus)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.doesNotMatch(result.stderr, /forbidden/)
    assert.equal(cli('check', scope).status, 1)
    const marker = JSON.parse(readFileSync(resolve(dir, scope + '.json')))
    assert.deepEqual(marker, { scope, ok: false, checked: marker.checked })
  }
})
test('A loopback receiver acknowledges test alerts and recoveries independently for each campus', async (t) => {
  const dir = await mkdtemp(resolve(tmpdir(), 'guide-alerts-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const received = []
  const receiver = createServer(async (req, res) => {
    let message = ''
    for await (const chunk of req) message += chunk
    received.push(JSON.parse(message))
    res.writeHead(204).end()
  }).listen(0, '127.0.0.1')
  await once(receiver, 'listening')
  t.after(() => receiver.close())
  const scopes = ['pajulahti-staging', 'kisakallio-staging']
  const failures = new Set()
  const poll = async () => {
    for (const scope of scopes) {
      const { status } = spawnSync(process.execPath, ['scripts/recovery-watchdog.js', 'check', scope, dir], {
        env: {},
      })
      assert.ok(status === 0 || status === 1)
      if (failures.has(scope) === (status === 1)) continue
      const response = await fetch('http://127.0.0.1:' + receiver.address().port, {
        method: 'POST',
        body: JSON.stringify({ scope, test: status ? 'alarm' : 'recovered' }),
        redirect: 'error',
      })
      assert.equal(response.status, 204)
      if (status) failures.add(scope)
      else failures.delete(scope)
    }
  }
  const healthy = (scope) => verifyAndReport(dir, scope, async () => {})
  for (const scope of scopes) await healthy(scope)
  await poll()
  assert.deepEqual(received, [])
  for (const scope of scopes) {
    for (const failure of ['missed heartbeat', 'denied read']) {
      if (failure === 'missed heartbeat') {
        await verifyAndReport(
          dir,
          scope,
          async () => {},
          () => Date.now() - 10 * minute,
        )
      } else {
        await assert.rejects(
          verifyAndReport(dir, scope, async () => {
            throw Error('denied')
          }),
          /denied/,
        )
      }
      await poll()
      await poll()
      assert.deepEqual(received, [{ scope, test: 'alarm' }])
      await healthy(scope)
      await poll()
      assert.deepEqual(received.splice(0), [
        { scope, test: 'alarm' },
        { scope, test: 'recovered' },
      ])
    }
  }
})
test('staff expiry covers the two set prefixes including receipts and local images, never legacy shared media', () => {
  const { rules } = JSON.parse(readFileSync('ops/staff-archive-expiry.json'))
  assert.equal(rules.length, 2)
  for (const prefix of ['daily/', 'frequent/']) {
    const rule = rules.find((r) => r.conditions.prefix === prefix)
    assert.equal(rule.enabled, true)
    assert.deepEqual(rule.deleteObjectsTransition.condition, { type: 'Age', maxAge: 7 * 86400 })
    for (const suffix of ['receipts/source/slot.json', 'set/docs-0.age', 'set/media/id/image.age']) {
      assert.equal(rules.filter((r) => (prefix + suffix).startsWith(r.conditions.prefix)).length, 1)
    }
  }
  assert.equal(rules.some((r) => 'media/shared.age'.startsWith(r.conditions.prefix)), false)
})

test('A protected backup build omits the application and refuses the wrong project, secrets or method', async (t) => {
  const dir = execFileSync(process.execPath, ['scripts/build-backup.js'], { encoding: 'utf8' }).trim()
  const cfg = JSON.parse(readFileSync(resolve(dir, 'vercel.json')))
  assert.deepEqual(cfg.regions, ['fra1'])
  assert.deepEqual(cfg.crons, [{ path: '/api/backup', schedule: '0 0 * * *' }])
  for (const name of [
    'server.js',
    'src',
    'scripts',
    'postgres/migrate.js',
    'postgres/staff.js',
    '.env',
    'tmp',
  ])
    assert.ok(!existsSync(resolve(dir, name)))
  const { default: cron, run } = await import(pathToFileURL(resolve(dir, 'api/backup.js')))
  const past = {
    VERCEL_PROJECT_ID: 'prj_example',
    GUIDE_BACKUP_PROJECT_ID: 'prj_example',
    VERCEL_ENV: 'production',
    VERCEL_REGION: 'fra1',
    GUIDE_PG_ENV: 'staging',
    GUIDE_PG_ID: randomUUID(),
    GUIDE_BACKUP_URL: 'unused',
    GUIDE_BACKUP_RECIPIENT: 'unused',
    GUIDE_BLOB_STORE_ID: 'store_example',
    GUIDE_BACKUP_SIGNING_KEY: randomBytes(32).toString('base64url'),
    GUIDE_RELEASE: 'a'.repeat(40),
    GUIDE_BACKUP_START: '2025-01-01T00:00:00Z',
    GUIDE_BACKUP_STOP: '2025-01-08T00:00:00Z',
  }
  assert.deepEqual(await run(past), { status: 'stopped' })
  await assert.rejects(
    run(
      { ...past, GUIDE_BACKUP_URL: 'postgres://guide_stage_backup@fictional.eu-central-1.aws.neon.tech/test' },
      () => Date.parse('2025-01-02T00:30:00Z'),
    ),
    /Outside the daily backup window/,
  )
  for (const change of [
    { VERCEL_PROJECT_ID: 'other' },
    { VERCEL_ENV: 'preview' },
    { VERCEL_REGION: 'iad1' },
    { GUIDE_BLOB_STORE_ID: undefined },
    { GUIDE_BACKUP_STOP: '2025-01-09T00:00:00Z' },
    { GUIDE_BACKUP_STOP: 'invalid' },
    { GUIDE_RECOVERY_KEY_FILE: 'key' },
    { GUIDE_PG_URL: 'runtime' },
    { SURVEY_SMTP_HOST: 'mail.example.invalid' },
  ])
    await assert.rejects(run({ ...past, ...change }), /environment/)
  const server = createServer(cron).listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const call = (value, method = 'GET') =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/backup', {
      method,
      headers: { authorization: 'Bearer ' + value },
    })
  const secret = randomUUID()
  process.env.CRON_SECRET = secret
  assert.equal((await call(randomUUID())).status, 401)
  assert.equal((await call(secret, 'POST')).status, 405)
  const rejected = await call(secret)
  assert.equal(rejected.status, 503)
  assert.equal(rejected.headers.get('cache-control'), 'private, no-store')
  assert.equal(await rejected.text(), '')
})
