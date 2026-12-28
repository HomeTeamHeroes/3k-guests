import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import axe from 'axe-core'

process.argv.push('--survey-demo')
process.env.SURVEY_DEMO_PORT = '0'
// These settings must be ignored, even when inherited from a regular server.
process.env.HOST = '0.0.0.0'
process.env.SECURE_COOKIE = '1'
process.env.SURVEY_SMTP_HOST = 'mail.example.com'
delete process.env.SURVEY_ORIGIN
const { server, db } = await import('../server.js')
if (!server.listening) await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
after(() => {
  server.close()
  server.closeAllConnections()
  db.close()
})
const chrome =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)

test('The local survey demo is isolated, has realistic data, and cannot deliver mail', async () => {
  assert.equal(server.address().address, '127.0.0.1')
  assert.equal(db.prepare('PRAGMA database_list').get().file, '')
  assert.equal(
    (await fetch(host + '/demo', { headers: { 'X-Forwarded-Host': 'other.example.com' } })).status,
    403,
  )
  assert.equal((await fetch(host + '/api/demo/admin', { method: 'POST' })).status, 403)
  const { active, invited, responses } = await (await fetch(host + '/api/demo')).json()
  assert.equal(active.length, 24)
  assert.equal(invited, 20)
  assert.equal(responses, 15)
  assert.equal(active.filter((p) => p.survey).length, 5)
  assert.equal((await fetch(host + '/api/surveys/pajulahti')).status, 401)
  const session = await fetch(host + '/api/demo/admin', { method: 'POST', headers: { 'X-Guide': 'staff' } })
  const cookie = session.headers.get('set-cookie').split(';')[0]
  assert.match(cookie, /^demo_guide=/)
  assert.equal((await fetch(host + '/api/content/v1/scopes', { headers: { cookie } })).status, 404)
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='content_keys'").get(), undefined)
  assert.equal((await fetch(host + '/api/docs/pajulahti/snapshots', { headers: { cookie } })).status, 404)
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='draft_snapshots'").get(), undefined)
  const snapshot = await (await fetch(host + '/api/surveys/pajulahti', { headers: { cookie } })).json()
  assert.equal(snapshot.smtp, false)
  assert.equal(snapshot.programmes[0].title, 'Joulu Pajulahdessa')
  assert.equal(snapshot.invitations.filter((i) => i.status === 'scheduled').length, 2)
  assert.equal(new Set(snapshot.invitations.map((i) => i.stay)).size, 22)
})

test('Guest and staff can try the same local survey, compare totals and reset', async (t) => {
  const browser = await chromium.launch({ executablePath: chrome })
  t.after(() => browser.close())
  const page = await browser.newPage({ baseURL: host, viewport: { width: 1280, height: 840 } })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const frame = page.frameLocator('iframe')
  const visit = async (view) => page.locator('[data-view="' + view + '"]:visible').click()
  async function check(name) {
    await page.evaluate(() => document.fonts.ready)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    if (process.env.CAPTURE) {
      mkdirSync('tmp', { recursive: true })
      await page.screenshot({ path: 'tmp/demo-' + name + '.png', fullPage: true })
    }
  }
  await page.goto('/demo')
  await page.getByText('75%').waitFor()
  await check('start')
  await page.evaluate(axe.source)
  const issues = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
    ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  )
  assert.deepEqual(issues, [])
  await visit('guest')
  await frame.getByText(/Family gingerbread workshop/).waitFor()
  const heading = frame.getByRole('heading', { level: 1, name: 'Joulu Pajulahdessa' })
  assert.ok((await heading.boundingBox()).y < 450)
  assert.equal(await frame.locator('.guest-content').evaluate((el) => el.scrollTop), 0)
  await check('guest')
  assert.ok((await page.context().cookies()).some((c) => c.name === 'demo_visit'))
  await visit('survey')
  await frame.locator('[name=overall][value="5"]').check()
  await frame.locator('[name=recommend][value="9"]').check()
  assert.equal(await frame.locator('textarea').count(), 0)
  await frame.getByRole('button', { name: 'Submit feedback' }).click()
  await frame.getByText('Thank you for your feedback!').waitFor()
  await visit('admin')
  await frame.locator('.survey-metrics b').nth(1).filter({ hasText: '16' }).waitFor()
  assert.equal(await frame.locator('.survey-metrics b').nth(1).textContent(), '16')
  assert.equal(await frame.locator('.survey-metrics b').nth(2).textContent(), '80%')
  await check('results')
  await visit('home')
  await page.getByText('80%').waitFor()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Reset sample data' }).click()
  await page.getByText('75%').waitFor()
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole('link', { name: 'FI', exact: true }).click()
  await page.getByText('Osallistujia').waitFor()
  await check('fi-home')
  await visit('login')
  await frame.getByLabel('Sähköposti', { exact: true }).fill('aino@example.com')
  await frame.getByLabel('Henkilökohtainen koodi').fill('241224122412')
  await frame.getByRole('button', { name: 'Näytä ohjelmani' }).click()
  await frame.getByText(/piparipaja/).waitFor()
  await heading.waitFor()
  assert.equal(await frame.locator('.guest-content').evaluate((el) => el.scrollTop), 0)
  await check('fi-guest')
  const wallet = frame.locator('.coupon-wallet')
  const coupon = wallet.getByRole('dialog')
  const history = wallet.locator('.coupon-history')
  await wallet.getByText('Kahvi ja korvapuusti').click()
  await coupon.getByText('KAHVI15').waitFor()
  const use = coupon.getByRole('button', { name: 'Käytä demokuponki' })
  assert.ok(await use.isDisabled())
  await coupon.getByRole('checkbox').check()
  await use.click()
  await coupon.getByText('Kuponki käytetty').waitFor()
  const recorded = await coupon.locator('time').getAttribute('datetime')
  await coupon.getByRole('button', { name: 'Valmis' }).click()
  await history.getByText('Kahvi ja korvapuusti').waitFor()
  await wallet.getByText('Jouluglögi').click()
  // Another device uses the same stay's offer while this screen is still open.
  const api = page.context().request
  const offers = await (await api.get('/api/offers/pajulahti')).json()
  const { id, version } = offers.offers.find((item) => item.code === 'JOULU50')
  const earlier = await api.post('/api/offers/pajulahti/use', {
    headers: { 'X-Guide': 'staff' },
    data: { id, version, cashier: true },
  })
  assert.ok(earlier.ok())
  await coupon.getByRole('checkbox').check()
  await use.click()
  await coupon.getByText('Kuponki on jo käytetty').waitFor()
  assert.equal(
    await coupon.locator('time').getAttribute('datetime'),
    new Date((await earlier.json()).usedAt).toISOString(),
  )
  await coupon.getByRole('button', { name: 'Valmis' }).click()
  assert.equal(await history.locator('li').count(), 2)
  await visit('home')
  await visit('public')
  await history.getByText('Kahvi ja korvapuusti').waitFor()
  assert.equal(await history.locator('li').count(), 1)
  assert.equal(await history.locator('time').getAttribute('datetime'), recorded)
  assert.equal(await wallet.locator('.coupon-ticket').count(), 0)
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /KAHVI15|Jouluglögi|JOULU50/)
  await visit('home')
  await visit('people')
  await frame.getByText('Aino Aalto', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
})
