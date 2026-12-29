import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { randomBytes, randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { URI } from 'otpauth'
import sharp from 'sharp'
import { customerFixture } from './customer-fixture.js'
import { customerHttp } from './customer-http.js'
import { guestDate } from '../src/guestDay.js'

const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)

function build(mode, campus) {
  const dir = execFileSync(process.execPath, ['scripts/build-staging.js', mode, campus], {
    encoding: 'utf8',
  }).trim()
  assert.match(dir, /^tmp[/\\]guide-(candidate|closed)-[\w-]+$/)
  return pathToFileURL(resolve(dir, 'server.js')).href
}

async function checkStay(owner, api, campus) {
  const credentials = { email: 'guest@example.invalid', access: randomBytes(6).toString('hex') }
  const endpoint = 'visit/' + campus
  await owner.query(
    `INSERT INTO guide.programmes(campus,code,title,body,url,visible)
     VALUES ($1,'TEST','Test',$2,'',1)`,
    [campus, JSON.stringify({ fi: 'Harjoitus', en: 'Practice', sv: 'Träning' })],
  )
  await owner.query(
    `INSERT INTO guide.stays(campus,name,email,"checkIn","checkOut",code,access)
     VALUES ($1,'',$2,$3,$4,'TEST',$5)`,
    [campus, credentials.email, guestDate(), guestDate(new Date(Date.now() + 86400000)), credentials.access],
  )
  await api(endpoint, 403, { ...credentials, email: 'another@example.invalid' })
  const login = await api(endpoint, 200, credentials)
  const cookie = login.headers['set-cookie'][0].split(';')[0]
  const programme = async () => (await api(endpoint, 200, undefined, cookie)).json().programme
  assert.equal((await programme()).body.fi, 'Harjoitus')
  await api('docs/' + campus, 401, undefined, cookie)
  await api(endpoint + '/close', 200, {}, cookie)
  assert.equal(await programme(), undefined)
}

for (const campus of ['pajulahti', 'kisakallio']) {
  test(campus + ' isolated customer package, staff publication, private media and rollback', async (t) => {
    const other = campus === 'pajulahti' ? 'kisakallio' : 'pajulahti'
    const candidate = build('--production-candidate', campus)
    const closed = build('--closed-production', campus)
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const { host, id, enroll, blob, owner } = await customerFixture(t, campus)
    const { send, api, phone } = await customerHttp(t, host, (await import(candidate)).default)
    assert.equal(
      (
        await send('/', {
          headers: { host: other + '-guide-production.vercel.app' },
        })
      ).status,
      403,
    )
    assert.equal((await send('/', { headers: { 'x-forwarded-proto': 'http' } })).status, 403)
    assert.equal((await send('/readyz')).status, 200)
    blob.available = false
    for (const path of ['/readyz', '/', '/admin', '/api/public/guide'])
      assert.equal((await send(path)).status, 503)
    blob.available = true
    assert.equal((await send('/readyz')).status, 200)
    const guide = async () => (await api('public/guide', 200)).json()
    const before = await guide()
    await checkStay(owner, api, campus)
    assert.deepEqual(Object.keys(before).sort(), [campus, 'shared'].sort())
    assert.equal(before[campus].map, undefined)
    assert.equal((await send('/' + other + '/')).status, 404)
    assert.equal((await send('/' + campus + '/map')).status, 404)
    const { page, errors } = await phone(browser)
    const arrival = (doc) => doc.pages.find((p) => p.id === 'arrival')
    const visit = async (lang) => {
      const r = await page.goto('/' + campus + '/arrival?lang=' + lang)
      assert.equal(r.status(), 200)
      await page
        .getByRole('heading', {
          name: arrival(before[campus]).title[lang],
          exact: true,
        })
        .waitFor()
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      return page.locator('body').innerText()
    }
    for (const lang of ['fi', 'en', 'sv']) await visit(lang)
    await page.goto('/admin?lang=fi')
    await page.getByLabel('Vahvistussovelluksen koodi', { exact: true }).waitFor()
    const docs = 'docs/' + campus
    await api(docs, 401)
    await api('guide?preview=1', 401)
    async function login(role) {
      const { username, code, uri } = await enroll(role)
      const data = { username, password: randomUUID(), code }
      await api('login', 401, data)
      const res = await api('login', 200, {
        ...data,
        otp: URI.parse(uri).generate(),
      })
      const [cookie] = res.headers['set-cookie']
      for (const attr of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(cookie.includes(attr))
      return cookie.split(';')[0]
    }
    const editor = await login('marketing')
    const publisher = await login('publisher')
    const state = (await api(docs + '?translations=1', 200, undefined, editor)).json()
    assert.equal(state.ai, false)
    await api('docs/' + other, 404, undefined, editor)
    const { draft, version, history } = state
    const text = 'Harjoitusryhmä odottaa aulassa.'
    arrival(draft).body.fi += '\n' + text
    const name = randomUUID() + '.webp'
    const path = '/uploads/' + name
    const bytes = await sharp({
      create: { width: 24, height: 24, channels: 3, background: '#557799' },
    })
      .webp()
      .toBuffer()
    blob.files.set('guide/' + id + '/images/' + name, bytes)
    draft.media[0].src = path
    await api(docs + '/save', 403, { version, draft }, publisher)
    const saved = (await api(docs + '/save', 200, { version, draft }, editor)).json()
    await api(docs + '/save', 409, { version, draft }, editor)
    await api(docs + '/publish', 403, { version: saved.version }, editor)
    await api(docs + '/publish', 409, { version }, publisher)
    assert.deepEqual(await guide(), before)
    assert.equal((await send(path)).status, 404)
    assert.deepEqual((await send(path, { headers: { cookie: editor } })).body, bytes)
    const live = (await api(docs + '/publish', 200, { version: saved.version }, publisher)).json()
    assert.ok((await visit('fi')).includes(text))
    const photo = await send(path)
    assert.equal(photo.headers['cache-control'], 'private, no-store')
    assert.deepEqual(photo.body, bytes)
    const restored = (
      await api(docs + '/restore', 200, { version: live.version, rev: history[0].rev }, editor)
    ).json()
    assert.ok(arrival((await guide())[campus]).body.fi.includes(text))
    await api(docs + '/publish', 200, { version: restored.version }, publisher)
    assert.deepEqual(await guide(), before)
    assert.equal((await send(path)).status, 404)
    assert.ok(!(await visit('fi')).includes(text))
    await api('logout', 200, {}, editor)
    await api(docs, 401, undefined, editor)
    assert.equal((await owner.query('SELECT 1 FROM guide.invitations')).rowCount, 0)
    assert.deepEqual(errors, [])
    const rollback = await customerHttp(t, host, (await import(closed)).default)
    for (const path of ['/', '/admin', '/api/public/guide', '/api/session', '/uploads/' + name]) {
      const result = await rollback.send(path, {
        headers: { cookie: publisher },
      })
      assert.equal(result.status, 503)
      assert.deepEqual(result.json(), { status: 'closed' })
    }
  })
}
