import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import sharp from 'sharp'
import { chromium } from 'playwright'
import { getPayloadFromClientToken } from '@vercel/blob/client'
import { guideFixture, staffCookie } from './guide-fixture.js'
import { importMedia } from '../postgres/media.js'
import { privateImages } from '../imageStorage.js'

const token = 'vercel_blob_rw_fictional_' + randomUUID()
const max = 16 * 1024 * 1024
const original = await sharp({ create: { width: 4300, height: 43, channels: 3, background: 'blue' } })
  .png()
  .toBuffer()

test('Direct uploads validate the stream, declared size, type and staff namespace before conversion', async () => {
  let source,
    removed = 0,
    writes = 0
  const uploads = privateImages(token, 'test', {
    async get(path, options) {
      assert.equal(options.access, 'private')
      if (path !== ticket.pathname) return null
      return { statusCode: 200, stream: new Response(source.bytes).body, blob: source }
    },
    async put() {
      writes++
    },
    async del() {
      removed++
    },
  })
  for (const size of [0, -1, max + 1, 1.5])
    assert.equal(await uploads.begin('tester', { type: 'image/png', size }), null)
  assert.equal(await uploads.begin('tester', { type: 'image/svg+xml', size: 1 }), null)
  assert.equal(await uploads.finish('tester', '../other'), null)
  const ticket = await uploads.begin('tester', { type: 'image/png', size: max })
  assert.equal(await uploads.finish('another.user', ticket.id), null)
  const claims = getPayloadFromClientToken(ticket.token)
  assert.equal(claims.maximumSizeInBytes, max)
  assert.equal(claims.pathname, ticket.pathname)
  assert.deepEqual(claims.allowedContentTypes, ['image/png'])
  assert.equal(claims.allowOverwrite, false)
  assert.equal(claims.ttlDays, 1)
  assert.ok(claims.validUntil > Date.now() && claims.validUntil <= Date.now() + 600000)
  for (source of [
    { size: 4, contentType: 'image/png', bytes: 'fake' },
    { size: original.length, contentType: 'image/jpeg', bytes: original },
    { size: original.length - 1, contentType: 'image/png', bytes: original },
    { size: original.length + 1, contentType: 'image/png', bytes: original },
    { size: max + 1, contentType: 'image/png', bytes: original },
  ])
    await assert.rejects(uploads.finish('tester', ticket.id))
  assert.equal(removed, 5)
  assert.equal(writes, 0)
})

test('Staff upload directly through the SDK. Publication controls guest reads and withdrawal keeps the historical image', async (t) => {
  if (!process.env.GUIDE_TEST_POSTGRES) throw new Error('Provide disposable PostgreSQL')
  const dir = mkdtempSync(join(tmpdir(), 'private-upload-'))
  Object.assign(process.env, { HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir, SECURE_COOKIE: '0' })
  delete process.env.SURVEY_SMTP_HOST
  const { server, credentials, close, owner, pg } = await guideFixture({ blobToken: token })
  if (!server.listening) await once(server, 'listening')
  const baseURL = 'http://127.0.0.1:' + server.address().port
  let browser
  t.after(async () => {
    await browser?.close()
    await close()
    rmSync(dir, { recursive: true, force: true })
  })
  const objects = new Map()
  const origin = 'https://fictional.private.blob.vercel-storage.com'
  const network = globalThis.fetch
  // Only the storage service is simulated. SDK requests cannot contact a remote endpoint.
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input)
    if (url.origin === baseURL) return network(input, init)
    const req = new Request(input, init)
    assert.equal(req.headers.get('authorization'), 'Bearer ' + token)
    if (url.origin === origin) {
      const path = url.pathname.slice(1)
      const image = objects.get(path)
      if (!image) return new Response(null, { status: 404 })
      return new Response(image.bytes, {
        headers: { 'content-type': image.type, 'content-length': String(image.bytes.length) },
      })
    }
    assert.equal(url.origin, 'https://vercel.com')
    if (url.pathname.endsWith('/delete')) {
      for (const path of (await req.json()).urls) objects.delete(path)
      return Response.json({})
    }
    assert.equal(req.method, 'PUT')
    assert.equal(req.headers.get('x-vercel-blob-access'), 'private')
    const pathname = url.searchParams.get('pathname')
    assert.match(pathname, /\/images\/[a-f0-9-]+\.webp$/)
    assert.equal(objects.has(pathname), false)
    objects.set(pathname, { type: 'image/webp', bytes: Buffer.from(await req.arrayBuffer()) })
    return Response.json({ pathname, url: origin + '/' + pathname, contentType: 'image/webp' })
  })
  const executablePath =
    process.env.CHROME_PATH ||
    [
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ].find(existsSync)
  browser = await chromium.launch({ executablePath })
  const page = await browser.newPage({ baseURL })
  page.setDefaultTimeout(20000)
  const headers = { 'X-Guide': 'staff' }
  const post = (path, data) => page.request.post('/api/' + path, { headers, data })
  const info = { size: original.length, type: 'image/png' }
  assert.equal((await post('upload/start', info)).status(), 401)
  assert.equal((await post('login', { ...credentials, password: randomUUID() })).status(), 200)
  assert.equal((await post('upload/start', { ...info, size: max + 1 })).status(), 400)
  assert.equal((await post('upload/finish', { id: 'https://other.invalid' })).status(), 404)
  assert.equal((await post('upload', info)).status(), 404)
  let uploaded
  await page.route('https://vercel.com/**', async (route) => {
    const req = route.request()
    const pathname = new URL(req.url()).searchParams.get('pathname')
    const headers = req.headers()
    const claims = getPayloadFromClientToken(headers.authorization.slice(7))
    uploaded = { pathname, claims, access: headers['x-vercel-blob-access'] }
    objects.set(pathname, { bytes: req.postDataBuffer(), type: info.type })
    await route.fulfill({
      status: 200,
      json: { pathname, url: origin + '/' + pathname, contentType: info.type },
      headers: { 'access-control-allow-origin': baseURL },
    })
  })
  await page.goto('/admin')
  await page.getByRole('button', { name: 'EN · English', exact: true }).click()
  await page.getByRole('button', { name: 'Media', exact: true }).click()
  const done = page.waitForResponse((r) => r.url().endsWith('/api/upload/finish'))
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: 'fictional.png', mimeType: info.type, buffer: original })
  const response = await done
  assert.equal(response.status(), 200)
  assert.equal(uploaded.access, 'private')
  assert.equal(uploaded.pathname, uploaded.claims.pathname)
  assert.equal(uploaded.claims.maximumSizeInBytes, info.size)
  assert.equal(objects.has(uploaded.pathname), false)
  const { src } = await response.json()
  assert.match(src, /^\/uploads\/[a-f0-9-]+\.webp$/)
  const bytes = await (await page.request.get(src)).body()
  const meta = await sharp(bytes).metadata()
  assert.equal(meta.format, 'webp')
  assert.equal(meta.width, 4096)
  const guest = () => fetch(baseURL + src)
  assert.equal((await guest()).status, 404)
  const state = await (await page.request.get('/api/docs/pajulahti')).json()
  const before = structuredClone(state.draft)
  state.draft.media[0].src = src
  const publisher = await staffCookie(server, owner, 'publisher')
  async function publish(state) {
    const saved = await post('docs/pajulahti/save', state)
    assert.equal(saved.status(), 200)
    const result = await fetch(baseURL + '/api/docs/pajulahti/publish', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json', cookie: publisher },
      body: JSON.stringify(await saved.json()),
    })
    assert.equal(result.status, 200)
    return result.json()
  }
  const live = await publish(state)
  const publicRead = await guest()
  assert.equal(publicRead.status, 200)
  assert.equal(publicRead.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(Buffer.from(await publicRead.arrayBuffer()), bytes)
  await publish({ version: live.version, draft: before })
  assert.equal((await guest()).status, 404)
  assert.equal((await page.request.get(src)).status(), 200)
  assert.equal(objects.size, 1)
  const images = privateImages(token, pg.id)
  const name = src.split('/').at(-1)
  objects.clear()
  await assert.rejects(importMedia(owner, images, dir), { code: 'ENOENT' })
  writeFileSync(join(dir, name), bytes)
  const manifest = await importMedia(owner, images, dir)
  assert.deepEqual(
    manifest.map((item) => item.name),
    [name],
  )
  assert.deepEqual(await importMedia(owner, images, dir), manifest)
  const wrong = await sharp(original).resize(10).webp().toBuffer()
  writeFileSync(join(dir, name), wrong)
  await assert.rejects(importMedia(owner, images, dir), /differs/)
  assert.equal((await guest()).status, 404)
  assert.deepEqual(await (await page.request.get(src)).body(), bytes)
})
