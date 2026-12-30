import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { postgresStore } from '../postgres/store.js'
import { productionRole } from '../postgres/productionStore.js'
import { recoveryConfig } from '../postgres/productionBackup.js'
import { verifyRestoreImages } from '../postgres/productionRecovery.js'
import { verifyProductionImages } from '../postgres/productionImages.js'

const id = randomUUID()
const imageOrigin = 'https://fictional.private.blob.vercel-storage.com'
const token = () => randomBytes(32).toString('base64url')
const connection = (user, pooled = false) =>
  'postgresql://' +
  user +
  ':example@ep-test' +
  (pooled ? '-pooler' : '') +
  '.c-1.eu-central-1.aws.neon.tech/neondb?sslmode=verify-full'

test('Closed production package has no static shortcut, preview, admin, worker or launch setting', async (t) => {
  const dir = execFileSync(process.execPath, ['scripts/build-staging.js', '--closed-production'], {
    encoding: 'utf8',
  }).trim()
  const config = JSON.parse(readFileSync(resolve(dir, 'vercel.json')))
  assert.deepEqual(config.regions, ['fra1'])
  assert.equal(config.git.deploymentEnabled, false)
  assert.ok(!config.crons)
  assert.equal(config.functions, undefined)
  const files = readdirSync(dir, { recursive: true }).map((s) => s.replaceAll('\\', '/'))
  assert.ok(files.includes('guide-app.js') && files.includes('dist/index.html'))
  assert.ok(files.some((s) => s.startsWith('private-assets/assets/') && s.endsWith('.js')))
  assert.ok(
    files.every(
      (s) =>
        !/(^public|^api\/|\.env|\.sqlite|\.sql$|migrate|staging\.js|recovery|productionAdmin|^ops|^tmp|\.webp$)/i.test(s),
    ),
  )
  const profile = await import(pathToFileURL(resolve(dir, 'deployment.js')))
  const host = 'pajulahti-guide-production.vercel.app'
  const env = {
    VERCEL: '1',
    VERCEL_REGION: 'fra1',
    VERCEL_ENV: 'production',
    VERCEL_PROJECT_ID: 'prj_example',
    VERCEL_PROJECT_PRODUCTION_URL: host,
    GUIDE_PRODUCTION_PROJECT_ID: 'prj_example',
    GUIDE_PG_ID: id,
    GUIDE_PG_ENV: 'production',
    GUIDE_PG_URL: connection(productionRole(id, 'app'), true),
    GUIDE_STAFF_MFA_KEY: token(),
    GUIDE_BLOB_ORIGIN: imageOrigin,
    GUIDE_BLOB_READ_WRITE_TOKEN: token(),
    SURVEY_QUEUE_PAUSED: '1',
  }
  assert.equal(profile.platformOrigin(env), 'https://' + host)
  assert.equal(profile.sessionPrefix, '__Host-guide-production-')
  assert.throws(() => postgresStore({ url: env.GUIDE_PG_URL, id, environment: 'production' }))
  for (const change of [
    { VERCEL_PROJECT_ID: 'prj_wrong' },
    { VERCEL_ENV: 'preview' },
    { VERCEL_REGION: 'iad1' },
    { VERCEL_PROJECT_PRODUCTION_URL: 'opas.kolmekampusta.fi' },
    { GUIDE_PG_ENV: 'staging' },
    { GUIDE_PG_ID: randomUUID() },
    { GUIDE_PG_URL: connection('neondb_owner', true) },
    { GUIDE_PG_URL: connection(productionRole(id, 'backup'), true) },
    { GUIDE_PG_URL: connection(productionRole(id, 'app')) },
    { GUIDE_STAFF_MFA_KEY: '' },
    { GUIDE_BLOB_ORIGIN: '' },
    { GUIDE_OPERATOR_URL: 'no' },
    { GUIDE_BACKUP_URL: 'no' },
    { GUIDE_RECOVERY_KEY_FILE: 'no' },
    { SURVEY_QUEUE_PAUSED: '0' },
    { SURVEY_SMTP_HOST: 'mail.example.invalid' },
    { GUIDE_LAUNCH: '1' },
  ])
    assert.throws(() => profile.platformOrigin({ ...env, ...change }))
  const entry = await import(pathToFileURL(resolve(dir, 'server.js')))
  const server = createServer(entry.default).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  for (const path of [
    '/healthz',
    '/readyz',
    '/',
    '/admin',
    '/api/public/guide',
    '/api/cron',
    '/private-assets/mark.svg',
    '/pajulahti/',
    '/survey',
    '/dist/index.html',
  ]) {
    const r = await fetch('http://127.0.0.1:' + server.address().port + path)
    assert.equal(r.status, path === '/healthz' ? 200 : 503)
    assert.equal(r.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await r.json(), { status: 'closed' })
  }
})

test('Readiness checks the private Blob origin and the marker for this specific database', async () => {
  const env = { GUIDE_PG_ID: id, GUIDE_BLOB_ORIGIN: imageOrigin, GUIDE_BLOB_READ_WRITE_TOKEN: token() }
  const pathname = 'guide/' + id + '/identity'
  const url = imageOrigin + '/' + pathname
  await verifyProductionImages(env, async (path, opts) => {
    assert.equal(path, pathname)
    assert.equal(opts.token, env.GUIDE_BLOB_READ_WRITE_TOKEN)
    return { pathname, url }
  })
  for (const result of [
    { pathname, url: url.replace('fictional', 'another') },
    { pathname, url: url.replace('.private.', '.public.') },
    { pathname: 'guide/other/identity', url },
  ])
    await assert.rejects(verifyProductionImages(env, async () => result))
  await assert.rejects(
    verifyProductionImages(
      { ...env, GUIDE_BLOB_ORIGIN: imageOrigin.replace('.private.', '.public.') },
      async () => ({ pathname, url }),
    ),
  )
})

function recoverySettings() {
  const base = {
    GUIDE_PG_ENV: 'production',
    GUIDE_PG_ID: id,
    GUIDE_SOURCE_PROJECT: 'fictional-project',
    GUIDE_SOURCE_BRANCH: 'br-fictional',
    GUIDE_RELEASE: 'a'.repeat(40),
    GUIDE_BACKUP_START: '2026-12-28T01:00:00Z',
    GUIDE_BACKUP_STOP: 'continuous',
    GUIDE_BACKUP_SIGNING_KEY: token(),
    GUIDE_R2_ACCOUNT: 'a'.repeat(32),
    GUIDE_R2_BUCKET: 'pajulahti-recovery-production',
    GUIDE_R2_KEY: token(),
    GUIDE_R2_SECRET: token(),
    SURVEY_QUEUE_PAUSED: '1',
  }
  const writer = {
    ...base,
    GUIDE_BACKUP_URL: connection(productionRole(id, 'backup')),
    GUIDE_BACKUP_RECIPIENT: 'test',
    GUIDE_BLOB_ORIGIN: imageOrigin,
    GUIDE_BLOB_READ_WRITE_TOKEN: token(),
  }
  const verify = { ...base, GUIDE_RECEIPTS: 'private' }
  const restore = {
    ...verify,
    GUIDE_RESTORE_URL: connection('neondb_owner'),
    GUIDE_RESTORE_PROJECT: 'new-project',
    GUIDE_RESTORE_BRANCH: 'br-target',
    GUIDE_SOURCE_BLOB_ORIGIN: imageOrigin,
    GUIDE_RESTORE_BLOB_ORIGIN: 'https://target.private.blob.vercel-storage.com',
    GUIDE_RESTORE_BLOB_TOKEN: token(),
    GUIDE_RECOVERY_KEY_FILE: 'offline',
  }
  return { writer, verify, restore }
}

test('Kisakallio packages reject Pajulahti hosts, database roles and archive settings', async () => {
  const campus = 'kisakallio'
  const build = (...args) => execFileSync(process.execPath, args, { encoding: 'utf8' }).trim()
  const builder = 'scripts/build-staging.js'
  const roots = [
    build(builder, '--closed-production', campus),
    build(builder, '--production-candidate', campus),
    ...build('scripts/build-production-jobs.js', campus).split(/\r?\n/),
  ]
  assert.equal(roots.length, 4)
  const modules = (root, file) => import(pathToFileURL(resolve(root, 'postgres', file + '.js')))
  for (const [i, root] of roots.entries()) {
    assert.ok(!readdirSync(root, { recursive: true }).some((file) => file.endsWith('productionAdmin.js')))
    const service = ['guide', 'guide', 'outbox', 'backup'][i]
    const { productionOrigin } = await modules(root, 'productionHost')
    const { productionRole: role } = await modules(root, 'productionStore')
    const env = {
      VERCEL: '1',
      VERCEL_ENV: 'production',
      VERCEL_REGION: 'fra1',
      VERCEL_PROJECT_ID: 'prj_example',
      GUIDE_PRODUCTION_PROJECT_ID: 'prj_example',
      VERCEL_PROJECT_PRODUCTION_URL: campus + '-' + service + '-production.vercel.app',
      GUIDE_PG_ENV: 'production',
    }
    assert.equal(productionOrigin(env, service), 'https://' + env.VERCEL_PROJECT_PRODUCTION_URL)
    assert.throws(() =>
      productionOrigin(
        { ...env, VERCEL_PROJECT_PRODUCTION_URL: 'pajulahti-' + service + '-production.vercel.app' },
        service,
      ),
    )
    for (const purpose of ['app', 'worker', 'backup']) {
      assert.equal(role(id, purpose), productionRole(id, purpose, campus))
      assert.notEqual(role(id, purpose), productionRole(id, purpose))
    }
    const config = JSON.parse(readFileSync(resolve(root, 'vercel.json')))
    assert.equal(config.crons, undefined)
    if (i === 1) {
      assert.deepEqual(config.functions, { 'server.js': { includeFiles: 'private-assets/**' } })
      assert.ok(!readdirSync(root).includes('public'))
      const html = readFileSync(resolve(root, 'dist/index.html'), 'utf8')
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1])
      for (const ext of ['.js', '.css']) assert.ok(assets.some((path) => path.endsWith(ext)))
      for (const path of [...assets, '/mark.svg'])
        assert.ok(readFileSync(resolve(root, 'private-assets' + path)).length > 0)
    }
  }
  const { recoveryConfig: pinned } = await modules(roots[3], 'productionBackup')
  for (const [action, base] of Object.entries(recoverySettings())) {
    const settings = { ...base, GUIDE_R2_BUCKET: 'kisakallio-recovery-production' }
    if (action === 'writer') {
      assert.throws(() => pinned(settings, action))
      settings.GUIDE_BACKUP_URL = connection(productionRole(id, 'backup', campus))
    }
    assert.equal(pinned(settings, action).campus, campus)
    assert.throws(() => pinned(base, action))
    assert.throws(() => recoveryConfig(settings, action))
  }
  assert.throws(() => productionRole(id, 'app', 'unrecognised'))
})

test('Production recovery separates the writer, monitor and fresh restore target', () => {
  const { writer, verify, restore } = recoverySettings()
  for (const [purpose, env] of Object.entries({ writer, verify, restore })) {
    assert.equal(recoveryConfig(env, purpose).source, id)
    for (const change of [
      { GUIDE_PG_ENV: 'staging' },
      { GUIDE_R2_BUCKET: 'preview' },
      { SURVEY_QUEUE_PAUSED: '0' },
      { GUIDE_PG_URL: 'runtime' },
      { GUIDE_OPERATOR_URL: 'admin' },
      { SURVEY_SMTP_HOST: 'test' },
      { VERCEL: '1' },
    ])
      assert.throws(() => recoveryConfig({ ...env, ...change }, purpose))
  }
  assert.throws(() => recoveryConfig({ ...writer, GUIDE_BACKUP_URL: connection('neondb_owner') }, 'writer'))
  assert.throws(() => recoveryConfig({ ...writer, GUIDE_RECOVERY_KEY_FILE: 'offline' }, 'writer'))
  assert.throws(() => recoveryConfig({ ...verify, GUIDE_BACKUP_URL: writer.GUIDE_BACKUP_URL }, 'verify'))
  assert.throws(() =>
    recoveryConfig({ ...restore, GUIDE_RESTORE_PROJECT: writer.GUIDE_SOURCE_PROJECT }, 'restore'),
  )
  assert.throws(() =>
    recoveryConfig({ ...restore, GUIDE_RESTORE_URL: connection('neondb_owner', true) }, 'restore'),
  )
})

test('Both production restores require a private marker for the exact campus and new target', async () => {
  for (const campus of ['pajulahti', 'kisakallio']) {
    const env = {
      ...recoverySettings().restore,
      GUIDE_R2_BUCKET: campus + '-recovery-production',
    }
    const origin = env.GUIDE_RESTORE_BLOB_ORIGIN
    const pathname = 'restore/' + campus + '/new-project/br-target/identity'
    const url = origin + '/' + pathname
    const config = recoveryConfig(env, 'restore', campus)
    await verifyRestoreImages(env, config.campus, async (path, { token }) => {
      assert.equal(path, pathname)
      assert.equal(token, env.GUIDE_RESTORE_BLOB_TOKEN)
      return { pathname, url }
    })
    for (const change of [
      { GUIDE_RESTORE_BLOB_ORIGIN: imageOrigin },
      { GUIDE_RESTORE_BLOB_ORIGIN: origin.replace('.private.', '.public.') },
      { GUIDE_SOURCE_BLOB_ORIGIN: '' },
      { GUIDE_RESTORE_PROJECT: '../other' },
      { GUIDE_RESTORE_BRANCH: 'br-target/other' },
    ])
      assert.throws(() => recoveryConfig({ ...env, ...change }, 'restore', campus))
    for (const marker of [
      { pathname, url: imageOrigin + '/' + pathname },
      { pathname: pathname.replace(campus, 'other'), url },
      { pathname, url: url.replace('br-target', 'br-other') },
    ])
      await assert.rejects(verifyRestoreImages(env, campus, async () => marker))
  }
})

test('Production recovery preserves earlier release pins through successive writer updates', () => {
  const pin = { until: '2026-12-28T02:00:00Z', release: 'c'.repeat(40) }
  for (const [action, base] of Object.entries(recoverySettings())) {
    const env = {
      ...base,
      GUIDE_PREVIOUS_RELEASE: 'b'.repeat(40),
      GUIDE_RELEASE_FROM: '2026-12-28T02:30:00Z',
      GUIDE_RELEASE_HISTORY: JSON.stringify([pin]),
    }
    assert.deepEqual(recoveryConfig(env, action).history, [{ ...pin, until: Date.parse(pin.until) }])
    assert.throws(() => recoveryConfig({ ...env, GUIDE_RELEASE_HISTORY: '[]' }, action))
  }
})

test('Production jobs build independently, default to no schedules and reject mixed projects and secrets', async (t) => {
  const roots = execFileSync(process.execPath, ['scripts/build-production-jobs.js'], { encoding: 'utf8' })
    .trim()
    .split(/\r?\n/)
  assert.equal(roots.length, 2)
  const original = process.env
  t.after(() => {
    process.env = original
  })
  for (const [index, service] of ['outbox', 'backup'].entries()) {
    const root = roots[index]
    const files = readdirSync(root, { recursive: true }).map((f) => f.replaceAll('\\', '/'))
    const entry = service === 'backup' ? 'api/backup.js' : 'api/cron.js'
    assert.deepEqual(
      files.filter((f) => f.startsWith('api/')),
      [entry],
    )
    assert.ok(
      files.every(
        (f) =>
          !/(\.env|\.sql$|^public|^dist|^tmp|^scripts|productionRecovery|productionAdmin|\/production\.js|staging|migration)/i.test(
            f,
          ),
      ),
    )
    assert.equal(files.includes('postgres/productionWorker.js'), service === 'outbox')
    assert.equal(files.includes('postgres/productionBackup.js'), service === 'backup')
    const config = JSON.parse(readFileSync(resolve(root, 'vercel.json')))
    assert.deepEqual(config.regions, ['fra1'])
    assert.equal(config.git.deploymentEnabled, false)
    assert.equal(config.crons, undefined)
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json')))
    assert.ok(!pkg.dependencies.nodemailer)
    if (service === 'outbox') assert.deepEqual(Object.keys(pkg.dependencies), ['pg'])
    const handler = await import(pathToFileURL(resolve(root, entry)))
    const server = createServer(handler.default).listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const secret = token()
    const env = {
      VERCEL: '1',
      VERCEL_REGION: 'fra1',
      VERCEL_ENV: 'production',
      VERCEL_PROJECT_ID: 'prj_example',
      VERCEL_PROJECT_PRODUCTION_URL: 'pajulahti-' + service + '-production.vercel.app',
      GUIDE_PRODUCTION_PROJECT_ID: 'prj_example',
      CRON_SECRET: secret,
      ...(service === 'outbox'
        ? { GUIDE_PG_ENV: 'production', SURVEY_QUEUE_PAUSED: '1' }
        : {
            ...recoverySettings().writer,
            GUIDE_BACKUP_START: new Date(Date.now() + 86400000).toISOString(),
          }),
    }
    const call = async (change, status, auth = secret, method = 'GET') => {
      process.env = { ...env, ...change }
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/' + entry, {
        method,
        headers: { authorization: 'Bearer ' + auth },
      })
      assert.equal(response.status, status)
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
      if (status !== 200) assert.equal(await response.text(), '')
      else
        assert.deepEqual(
          await response.json(),
          service === 'outbox' ? { paused: true } : { status: 'stopped' },
        )
    }
    await call({}, 200)
    await call({}, 401, token())
    await call({ CRON_SECRET: 'short' }, 401, 'short')
    await call({}, 405, secret, 'POST')
    for (const bad of [
      { VERCEL_ENV: 'preview' },
      { VERCEL_REGION: 'iad1' },
      { VERCEL_PROJECT_ID: 'prj_other' },
      { VERCEL_PROJECT_PRODUCTION_URL: 'pajulahti-guide-production.vercel.app' },
      { GUIDE_PG_ENV: 'staging' },
      { GUIDE_RECOVERY_KEY_FILE: 'forbidden' },
      { GUIDE_STAFF_MFA_KEY: token() },
      { SURVEY_SMTP_HOST: 'mail.example.invalid' },
    ])
      await call(bad, 503)
    if (service === 'outbox') {
      await call({ GUIDE_BACKUP_URL: 'forbidden' }, 503)
      await call({ GUIDE_PG_ID: id, GUIDE_PG_URL: connection(productionRole(id, 'worker'), true) }, 200)
      await call({ GUIDE_PG_ID: id, GUIDE_PG_URL: connection(productionRole(id, 'app'), true) }, 503)
      await call(
        {
          SURVEY_QUEUE_PAUSED: '0',
          GUIDE_PG_ID: id,
          GUIDE_PG_URL: connection(productionRole(id, 'app'), true),
        },
        503,
      )
    } else await call({ GUIDE_PG_URL: 'forbidden' }, 503)
  }
})
