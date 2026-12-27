import test from 'node:test'
import { sqliteStore } from '../guideStore.js'
import assert from 'node:assert/strict'
import { fork, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createInterface } from 'node:readline'
import sharp from 'sharp'
import express from 'express'
import { chromium } from 'playwright'
import { createContentKey } from '../contentKeys.js'
import { installLifecycle } from '../lifecycle.js'
import { createQueue } from '../surveyQueue.js'
import { claimServer, hostedEnvironment, openHostedStorage } from '../storage.js'

const serverPath = join(import.meta.dirname, '../server.js')
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'guest hosting-'))
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }))
  const env = { ...process.env, GUIDE_ENV: 'production', DATA_DIR: dir, HOST: '127.0.0.1', PORT: '0' }
  for (const key of Object.keys(env))
    if (/^(SURVEY_|RAILWAY_|GUIDE_STORAGE_ID|PHOTO_REUSE_CONFIRMED)/.test(key)) delete env[key]
  return env
}

function command(env, ...args) {
  const result = spawnSync(process.execPath, [serverPath, ...args], { env, encoding: 'utf8', timeout: 60000 })
  assert.ifError(result.error)
  return result
}

function initialize(env) {
  const result = command(env, '--init-storage')
  assert.equal(result.status, 0, result.stderr)
  assert.doesNotMatch(result.stdout, /Guest guide http|[a-f0-9]{64}/)
  env.GUIDE_STORAGE_ID = result.stdout.match(/GUIDE_STORAGE_ID=([a-f0-9-]+)/)[1]
}

// Windows terminates a process directly for child.kill(). Deliver the signal to
// the same Node handler over IPC there, and use real OS signals on Unix.
async function start(t, env) {
  const relay = "process.once('message', signal => { process.disconnect(); process.emit(signal) })"
  const child = fork(serverPath, [], {
    silent: true,
    env,
    execArgv:
      process.platform === 'win32' ? ['--import=data:text/javascript,' + encodeURIComponent(relay)] : [],
  })
  const exit = once(child, 'exit')
  let errors = ''
  child.stderr.on('data', (data) => {
    errors += data
  })
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) child.kill()
    await exit
  })
  const lines = createInterface({ input: child.stdout })
  for await (const line of lines) {
    const url = line.match(/Guest guide (http:\/\/127\.0\.0\.1:\d+)/)?.[1]
    if (!url) continue
    return {
      url,
      async stop(signal = 'SIGTERM') {
        if (process.platform === 'win32') child.send(signal)
        else child.kill(signal)
        assert.deepEqual(await exit, [0, null], errors)
      },
    }
  }
  assert.fail('Server did not start. ' + errors)
}

test('Hosted startup requires an absolute storage path and rejects misspelled modes', () => {
  assert.equal(hostedEnvironment({ NODE_ENV: 'production' }), 'production')
  assert.throws(() => hostedEnvironment({ GUIDE_ENV: 'prodution' }))
  const env = { GUIDE_ENV: 'production', GUIDE_STORAGE_ID: randomUUID() }
  for (const DATA_DIR of [undefined, 'data']) assert.throws(() => openHostedStorage({ ...env, DATA_DIR }))
})

test('Hosted mobile guide and signed-in preview open only Pajulahti, even with a previous campus saved', async (t) => {
  const env = fixture(t)
  initialize(env)
  const app = await start(t, env)
  const executablePath =
    process.env.CHROME_PATH ||
    [
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].find(existsSync)
  let browser
  try {
    browser = await chromium.launch({ executablePath })
    const page = await browser.newPage({ baseURL: app.url, viewport: { width: 390, height: 844 } })
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.addInitScript(() => localStorage.setItem('guide.campus', 'kisakallio'))
    await page.goto('/?lang=en')
    await page.locator('.guide[data-campus="pajulahti"] .campus-title').waitFor()
    assert.equal(new URL(page.url()).pathname, '/pajulahti')
    assert.equal(await page.locator('.campus-card, button.campus-title').count(), 0)
    await page.setViewportSize({ width: 1380, height: 980 })
    await page.goto('/admin')
    const button = (name) => page.getByRole('button', { name, exact: true })
    await button('EN · English').click()
    const code = readFileSync(join(env.DATA_DIR, 'admin-setup.txt'), 'utf8').trim()
    await page.getByLabel('Setup code', { exact: true }).fill(code)
    await page.getByLabel('Password', { exact: true }).fill(randomUUID())
    await button('Create account').click()
    await button('Preview').waitFor()
    assert.deepEqual(await page.locator('aside select option').allTextContents(), [
      'Pajulahti',
      'Shared content',
    ])
    await button('Preview').click()
    await page.frameLocator('dialog.preview iframe').locator('.guide[data-campus="pajulahti"]').waitFor()
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    await app.stop()
  }
})

test('Only explicit initialization can create a store, and the marker, database and mount must match', (t) => {
  const env = fixture(t)
  const dir = env.DATA_DIR
  const missing = join(dir, 'absent')
  for (const flag of ['--dev', '--survey-demo']) {
    const result = command(env, flag)
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /disabled when hosted/)
  }
  assert.throws(() => openHostedStorage({ ...env, DATA_DIR: missing }, true))
  assert.throws(() => openHostedStorage({ ...env, RAILWAY_VOLUME_MOUNT_PATH: missing }, true))
  assert.notEqual(command({ ...env, GUIDE_STORAGE_ID: randomUUID() }).status, 0)
  assert.deepEqual(readdirSync(dir), [])
  initialize(env)
  const file = join(dir, 'guide.sqlite')
  const original = readFileSync(file)
  const setup = readFileSync(join(dir, 'admin-setup.txt'))
  assert.throws(() => openHostedStorage({ ...env, GUIDE_STORAGE_ID: undefined }, true))
  for (const changes of [
    { GUIDE_ENV: 'staging' },
    { GUIDE_STORAGE_ID: undefined },
    { GUIDE_STORAGE_ID: randomUUID() },
    { RAILWAY_VOLUME_MOUNT_PATH: missing },
  ])
    assert.throws(() => openHostedStorage({ ...env, ...changes }))
  assert.deepEqual(readFileSync(file), original)
  assert.deepEqual(readFileSync(join(dir, 'admin-setup.txt')), setup)
  const uploads = join(dir, 'uploads')
  renameSync(uploads, missing)
  assert.throws(() => openHostedStorage(env))
  assert.equal(existsSync(uploads), false)
  renameSync(missing, uploads)
  chmodSync(file, 0o400)
  try {
    assert.throws(() => openHostedStorage(env))
  } finally {
    chmodSync(file, 0o600)
  }
  renameSync(file, file + '.old')
  assert.throws(() => openHostedStorage(env))
  assert.equal(existsSync(file), false)
  writeFileSync(file, '')
  assert.throws(() => openHostedStorage(env))
  const other = fixture(t)
  const foreign = openHostedStorage(other, true)
  foreign.finish()
  copyFileSync(join(other.DATA_DIR, 'guide.sqlite'), file)
  assert.throws(() => openHostedStorage(env), /identity/)
  assert.deepEqual(readFileSync(file), readFileSync(join(other.DATA_DIR, 'guide.sqlite')))
  assert.equal(existsSync(file + '-wal'), false)
  writeFileSync(file, original)
  const db = new DatabaseSync(file)
  db.exec("DELETE FROM docs WHERE id='pajulahti'")
  db.close()
  assert.throws(() => openHostedStorage(env), /documents/)
})

test('Shutdown stops accepting work, drains the current request and send, and closes SQLite once', async (t) => {
  const app = express()
  const server = createServer(app)
  const db = new DatabaseSync(':memory:')
  const started = Promise.withResolvers()
  const release = Promise.withResolvers()
  const send = Promise.withResolvers()
  let stops = 0
  const lifecycle = installLifecycle({
    app,
    server,
    db,
    stopQueue: () => {
      stops++
      return send.promise
    },
  })
  app.get('/busy', async (_req, res) => {
    started.resolve()
    await release.promise
    res.json(db.prepare('SELECT 1 AS value').get())
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
    if (db.isOpen) db.close()
  })
  const response = fetch('http://127.0.0.1:' + server.address().port + '/busy')
  await started.promise
  const done = lifecycle.shutdown()
  assert.equal(lifecycle.shutdown(), done)
  assert.equal(stops, 1)
  assert.equal(server.listening, false)
  release.resolve()
  assert.deepEqual(await (await response).json(), { value: 1 })
  assert.equal(db.isOpen, true)
  send.resolve()
  await done
  assert.equal(db.isOpen, false)
})

test('Queue drain finishes only the active delivery and a paused restore leaves pending work untouched', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const deliver = Promise.withResolvers()
  const sent = []
  const queue = createQueue(
    db,
    (fn) => fn(),
    (letter) => {
      sent.push(letter.email)
      return deliver.promise
    },
    { campus: 'pajulahti' },
  )
  db.exec(`INSERT INTO stays(id,campus,name,email,code,checkIn,checkOut) VALUES
    (1,'pajulahti','A','a@example.org','TEST','2026-01-01','2026-01-02'),
    (2,'pajulahti','B','b@example.org','TEST','2026-01-01','2026-01-02')`)
  const settings = {
    code: '*',
    from: '',
    until: '',
    date: '',
    offset: 1,
    time: '10:00',
    lang: 'fi',
    subject: 'Test',
    body: 'Test',
    mode: 'smtp',
  }
  const now = new Date('2026-02-01T10:00Z')
  const preview = await queue.schedule('pajulahti', settings, undefined, now)
  await queue.schedule('pajulahti', settings, preview.fingerprint, now)
  const status = () =>
    db
      .prepare('SELECT status FROM invitations ORDER BY id')
      .all()
      .map((row) => row.status)
  const active = queue.tick(now)
  assert.deepEqual(status(), ['sending', 'scheduled'])
  const draining = queue.stop()
  assert.equal(active, draining)
  deliver.resolve()
  await draining
  await queue.tick(now)
  assert.deepEqual(sent, ['a@example.org'])
  assert.deepEqual(status(), ['sent', 'scheduled'])
  db.exec("UPDATE invitations SET status='sending' WHERE id=1")
  const paused = createQueue(db, null, null, { paused: true })
  await paused.tick(now)
  assert.deepEqual(status(), ['sending', 'scheduled'])
  createQueue(db, null, null)
  assert.deepEqual(status(), ['failed', 'scheduled'])
})

test(
  'Pajulahti persists the exact staff workflow, media and outbox through shutdown and restart',
  { timeout: 180000 },
  async (t) => {
    const env = fixture(t)
    initialize(env)
    const dir = env.DATA_DIR
    const file = join(dir, 'guide.sqlite')
    const store = new DatabaseSync(file)
    const writer = await createContentKey(sqliteStore(store), 'Test', { draftWrite: true })
    store.close()
    const before = await start(t, { ...env, SURVEY_QUEUE_PAUSED: '1', SURVEY_SMTP_HOST: 'unused.invalid' })
    assert.throws(() => claimServer(dir), /exclusive ownership/)
    let origin = before.url
    let cookie = ''
    async function request(path, { status = 200, body, method, headers = {} } = {}) {
      const res = await fetch(origin + path, {
        method: method ?? (body ? 'POST' : 'GET'),
        headers: { 'X-Guide': 'staff', 'Content-Type': 'application/json', cookie, ...headers },
        body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
      })
      assert.equal(res.status, status, path)
      if (path === '/api/login') {
        const session = res.headers.get('set-cookie')
        assert.match(session, /^production_guide=/)
        assert.match(session, /Secure/)
        cookie = session.split(';')[0]
      }
      if (res.headers.get('content-type')?.includes('application/json')) return res.json()
      return Buffer.from(await res.arrayBuffer())
    }
    const health = async (path, status, value) => {
      const response = await fetch(origin + path)
      assert.equal(response.status, status)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.deepEqual(await response.json(), { status: value })
    }
    await health('/healthz', 200, 'ok')
    await health('/readyz', 200, 'ready')
    renameSync(join(dir, 'uploads'), join(dir, 'disconnected'))
    await health('/readyz', 503, 'unavailable')
    await health('/healthz', 200, 'ok')
    renameSync(join(dir, 'disconnected'), join(dir, 'uploads'))
    await health('/readyz', 200, 'ready')
    const auth = { password: randomUUID(), code: readFileSync(join(dir, 'admin-setup.txt'), 'utf8') }
    await request('/api/login', { body: auth })
    const regular = { cookie: cookie.replace('production_guide=', 'guide=') }
    assert.equal((await request('/api/session', { headers: regular })).logged, false)
    assert.equal(existsSync(join(dir, 'admin-setup.txt')), false)
    assert.equal((await request('/api/session')).campus, 'pajulahti')
    for (const path of [
      '/kisakallio',
      '/preview/kisakallio',
      '/images/kisakallio.svg',
      '/images/21.webp',
      '/api/docs/kisakallio',
      '/api/surveys/kisakallio',
      '/api/visit/kisakallio',
      '/api/offers/kisakallio',
      '/demo',
      '/api/demo',
      '/data/guide.sqlite',
      '/.guide-storage.json',
    ])
      await request(path, { status: 404 })
    for (const path of ['/', '/admin', '/preview/pajulahti', '/pajulahti', '/images/pajulahti.svg'])
      await request(path)
    assert.deepEqual(Object.keys(await request('/api/guide')).sort(), ['pajulahti', 'shared'])
    const doc = '/api/docs/pajulahti'
    const page = await request(doc)
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } })
      .png()
      .toBuffer()
    const upload = await request('/api/upload', { body: png, headers: { 'Content-Type': 'image/png' } })
    const bytes = await request(upload.src)
    assert.equal((await fetch(origin + upload.src)).status, 404)
    page.draft.media[0].src = upload.src
    page.draft.pages[0].body.en = 'Published test'
    const saved = await request(doc + '/save', { body: page })
    const published = await request(doc + '/publish', { body: saved })
    const live = await request('/api/guide')
    const body = {
      version: published.version,
      changes: [{ pageId: 'home', field: 'body', value: { en: 'Private edit' } }],
    }
    await request('/api/content/v1/pajulahti/draft', {
      body,
      method: 'PATCH',
      headers: { authorization: 'Bearer ' + writer.token, cookie: '' },
    })
    const review = await request(doc + '/snapshots')
    const draft = await request(doc)
    assert.equal(draft.draft.pages[0].body.en, 'Private edit')
    assert.equal((await request('/api/guide?preview=1')).pajulahti.pages[0].body.en, 'Private edit')
    assert.deepEqual(await request('/api/guide'), live)

    const surveys = '/api/surveys/pajulahti'
    await request(surveys + '/import', {
      body: {
        save: true,
        csv: 'name,email,checkIn,checkOut,eventCode\nA,a@example.org,2025-01-01,2025-01-02,TEST',
      },
    })
    const settings = {
      code: '*',
      from: '',
      until: '',
      date: '',
      offset: 1,
      time: '10:00',
      lang: 'fi',
      subject: 'Test',
      body: 'Test',
      mode: 'local',
    }
    const plan = await request(surveys + '/campaign', { body: { settings } })
    await request(surveys + '/campaign', { body: { settings, confirmation: plan.fingerprint } })
    const pending = await request(surveys)
    assert.equal(pending.smtp, false)
    assert.equal(pending.invitations[0].status, 'scheduled')
    await before.stop()

    function snapshot() {
      const db = new DatabaseSync(file, { readOnly: true })
      try {
        assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
        return ['docs', 'history', 'draft_snapshots'].map((table) =>
          db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').all(),
        )
      } finally {
        db.close()
      }
    }
    const exact = snapshot()
    assert.equal(exact[2].length, 1)
    const after = await start(t, env)
    origin = after.url
    await health('/readyz', 200, 'ready')
    assert.deepEqual(snapshot(), exact)
    assert.deepEqual(await request(doc), draft)
    assert.deepEqual(await request(doc + '/snapshots'), review)
    assert.deepEqual(await request('/api/guide'), live)
    assert.deepEqual(await request(upload.src), bytes)
    const released = await request(surveys)
    assert.equal(released.invitations[0].status, 'ready')
    const invitation = await request(surveys + '/outbox/' + released.invitations[0].id)
    assert.match(invitation.path, /#[a-f0-9]{64}$/)
    await after.stop('SIGINT')
    const final = new DatabaseSync(file, { readOnly: true })
    assert.equal(final.prepare('SELECT token FROM invitations').get().token, invitation.path.split('#')[1])
    final.close()
  },
)
