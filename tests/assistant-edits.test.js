import { guideFixture } from './guide-fixture.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { URI } from 'otpauth'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import axe from 'axe-core'
import { createContentKey } from '../contentKeys.js'

test('Staff can review a private assistant edit, preview, cancel and undo it on desktop and mobile', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'guide-review-'))
  process.env.DATA_DIR = dir
  process.env.HOST = '127.0.0.1'
  process.env.PORT = '0'
  process.env.SECURE_COOKIE = '0'
  delete process.env.SURVEY_SMTP_HOST
  const { server, owner, close, pg, credentials } = await guideFixture({
    mfaKey: process.env.GUIDE_TEST_POSTGRES ? randomBytes(32).toString('base64url') : undefined,
  })
  if (!server.listening) await once(server, 'listening')
  const baseURL = 'http://127.0.0.1:' + server.address().port
  let browser
  t.after(async () => {
    await browser?.close()
    await close()
    rmSync(dir, { recursive: true, force: true })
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
  const page = await browser.newPage({ baseURL, viewport: { width: 1380, height: 980 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const text = (value) => page.getByText(value, { exact: true })
  const staffState = async () => (await page.request.get('/api/docs/pajulahti')).json()
  const guide = async () => (await fetch(baseURL + '/api/guide')).json()
  const checkLayout = async (label) => {
    await page.evaluate(() => document.fonts.ready)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    if (process.env.CAPTURE) {
      mkdirSync('tmp', { recursive: true })
      await page.screenshot({ path: 'tmp/assistant-' + label + '.png', fullPage: true })
    }
  }
  const key = await createContentKey(owner, 'Marketing · Codex', { draftWrite: true })
  const patch = async (version, changes) => {
    const res = await fetch(baseURL + '/api/content/v1/pajulahti/draft', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer ' + key.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ version, changes }),
    })
    assert.equal(res.status, 200)
    return res.json()
  }
  const live = await guide()
  await page.goto('/admin')
  await button('EN · English').click()
  if (pg) await page.getByLabel('Username', { exact: true }).fill(credentials.username)
  await page
    .getByLabel(pg ? 'Setup code for first sign-in' : 'Setup code', { exact: true })
    .fill(credentials.code)
  await page.getByLabel('Password', { exact: true }).fill(randomUUID())
  if (pg)
    await page.getByLabel('Authenticator code', { exact: true }).fill(URI.parse(credentials.uri).generate())
  await button(pg ? 'Sign in' : 'Create account').click()
  await button('Assistant edits').click()
  await text('No assistant edits yet for this guide.').waitFor()
  const original = await staffState()
  await button('Pages and cards').click()
  await button('Welcome to Pajulahti').click()
  const intro = page.getByLabel('Intro EN', { exact: true })
  await intro.fill('Unsaved staff notes')
  const title = (en) => ({ pageId: 'home', field: 'title', value: { en } })
  const newTitle = 'Welcome to Pajulahti Sports Centre'
  const patchResult = await patch(original.version, [
    title(newTitle),
    {
      pageId: 'home',
      sectionId: 'today',
      itemId: 'breakfast',
      field: 'times',
      day: 'daily',
      value: { fi: '8.00–10.30', en: '08:00–10:30' },
    },
  ])
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await button('Reload draft').waitFor()
  if (pg) assert.equal(await button('Publish').count(), 0)
  else assert.ok(await button('Publish').isDisabled())
  page.once('dialog', (dialog) => dialog.dismiss())
  await button('Reload draft').click()
  assert.equal(await intro.inputValue(), 'Unsaved staff notes')
  page.once('dialog', (dialog) => dialog.accept())
  await button('Reload draft').click()
  await button('Review changes').click()
  await text(newTitle).waitFor()
  await text('Marketing · Codex').waitFor()
  await page
    .getByRole('definition')
    .filter({ hasText: /^Welcome to Pajulahti$/ })
    .waitFor()
  await text('08:00–10:30').waitFor()
  assert.ok(await button('Undo changes').isEnabled())
  await checkLayout('desktop')
  await page.evaluate(axe.source)
  const violations = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
    ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  )
  assert.deepEqual(violations, [])
  if (!pg) {
    const confirmation = page.waitForEvent('dialog')
    page.once('dialog', (dialog) => dialog.dismiss())
    await button('Publish').click()
    assert.match((await confirmation).message(), /This draft includes assistant edits/)
  }
  assert.deepEqual(await guide(), live)
  await button('Preview').click()
  await page.frameLocator('iframe').getByRole('heading', { name: newTitle, exact: true }).waitFor()
  await button('Close').click()
  await page.setViewportSize({ width: 320, height: 720 })
  await button('FI · Suomi').click()
  await button('Kumoa muutokset').waitFor()
  await text('Uusin luonnos ladattu').waitFor()
  await text('Ennen · FI').waitFor()
  await checkLayout('mobile')
  page.once('dialog', (dialog) => dialog.dismiss())
  await button('Kumoa muutokset').click()
  assert.equal((await staffState()).version, patchResult.version)
  page.once('dialog', (dialog) => dialog.accept())
  await button('Kumoa muutokset').click()
  await text('Kumottu').waitFor()
  const recovered = await staffState()
  assert.equal(recovered.version, patchResult.version + 1)
  assert.deepEqual(recovered.draft, original.draft)
  assert.deepEqual(await guide(), live)

  const first = await patch(recovered.version, [title('First draft')])
  await patch(first.version, [title('Second draft')])
  await button('EN · English').click()
  await button('Refresh').click()
  await button('Reload draft').click()
  await text('Latest draft loaded').waitFor()
  const batch = page.getByLabel('Edit to review')
  await batch.selectOption({ index: 1 })
  await text('Current draft · EN').waitFor()
  await text('Second draft').waitFor()
  assert.ok(await button('Undo changes').isDisabled())
  await checkLayout('conflict')
  if (pg) {
    assert.equal(await page.getByRole('option', { name: 'Kisakallio' }).count(), 0)
    assert.equal((await page.request.get('/api/docs/kisakallio')).status(), 404)
    assert.deepEqual(Object.keys(await guide()).sort(), ['pajulahti', 'shared'])
  } else {
    await page.getByRole('combobox', { name: 'Editing', exact: true }).selectOption('kisakallio')
    await button('Welcome to Kisakallio').waitFor()
    assert.equal(await button('Assistant edits').count(), 0)
  }
  assert.deepEqual(errors, [])
})
