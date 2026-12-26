import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, mkdirSync } from 'node:fs'
import express from 'express'
import { chromium } from 'playwright'

test('Static Vercel demo shares a fictional outbox and responses only within the same browser', async (t) => {
  const app = express()
  app.use(express.static('dist-demo'))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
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
  const browser = await chromium.launch({ executablePath })
  t.after(() => browser.close())
  const baseURL = 'http://127.0.0.1:' + server.address().port
  const options = { baseURL, viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true }
  const page = await browser.newPage(options)
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL + '/') || r.url().includes('/api/') || r.method() !== 'GET')
      errors.push(r.url())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
  })
  const appFrame = page.frameLocator('iframe')
  const visit = (view) => page.locator('[data-view="' + view + '"]:visible').tap()
  const button = (name) => appFrame.getByRole('button', { name, exact: true })
  const check = async (label) => {
    assert.ok(
      await appFrame.locator('body').evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      label,
    )
    assert.deepEqual(errors, [])
    if (process.env.CAPTURE) {
      mkdirSync('tmp', { recursive: true })
      await page.screenshot({ path: 'tmp/demo-phone-' + label + '.png' })
    }
  }
  await page.goto('/demo/?lang=fi')
  await page.getByText('75%').waitFor()
  await visit('guest')
  const heading = appFrame.getByRole('heading', { level: 1, name: 'Joulu Pajulahdessa' })
  await heading.waitFor()
  assert.ok((await heading.boundingBox()).y < 350)
  await appFrame.getByText(/piparipaja/).waitFor()
  const launcher = appFrame.locator('.planner-launch')
  await launcher.waitFor()
  await check('guest')
  await launcher.tap()
  const picker = appFrame.getByRole('dialog')
  await picker.getByText('Talvikävely', { exact: true }).waitFor()
  await check('activities')
  await button('Lisää · Talvikävely').tap()
  await button('Muokkaa · Talvikävely').waitFor()
  await picker.getByText('Oma uintihetki', { exact: true }).tap()
  const time = picker.getByLabel('Aloitusaika')
  await time.fill('10:00')
  await picker.getByText(/päällekkäinen/).waitFor()
  assert.ok(await button('Lisää suunnitelmaan').isDisabled())
  await time.fill('10:30')
  await check('activity-details')
  await button('Lisää suunnitelmaan').tap()
  await button('Katso suunnitelma · 2').tap()
  await check('my-plan')
  const download = page.waitForEvent('download')
  await button('Vie kalenteriin (.ics)').tap()
  assert.match((await download).suggestedFilename(), /\.ics$/)
  await page.reload()
  await launcher.getByText(/Omassa suunnitelmassa · 2/).waitFor()
  await launcher.tap()
  await button('Muokkaa · Talvikävely').tap()
  await button('Poista suunnitelmasta').tap()
  await button('Katso suunnitelma · 1').waitFor()
  await picker.getByRole('button', { name: 'Sulje' }).tap()
  await visit('home')
  await page.getByRole('link', { name: 'EN', exact: true }).tap()
  await page.getByText('75%').waitFor()
  await visit('survey')
  await appFrame.locator('[name=overall][value="5"]').check()
  await appFrame.locator('[name=recommend][value="9"]').check()
  await appFrame.locator('textarea').fill('Feedback from my phone')
  await button('Submit feedback').tap()
  await appFrame.getByText('Thank you for your feedback!').waitFor()
  await visit('admin')
  await appFrame.getByText('Feedback from my phone').waitFor()
  assert.equal(await appFrame.locator('.survey-metrics b').nth(1).textContent(), '16')
  assert.equal(await appFrame.locator('.survey-metrics b').nth(2).textContent(), '80%')
  assert.ok((await appFrame.locator('.survey-metrics b').nth(2).boundingBox()).y < 760)
  await check('admin')
  const other = await browser.newPage(options)
  await other.goto('/demo/')
  await other.getByText('75%').waitFor()
  await other.close()
  await button('Programmes').tap()
  await appFrame.getByRole('button', { name: /Joulu Pajulahdessa/ }).tap()
  await appFrame.getByLabel('Event name').fill('Christmas camp')
  const toggle = appFrame.getByRole('switch', { name: 'Activity selector' })
  assert.ok(await toggle.isChecked())
  await toggle.scrollIntoViewIfNeeded()
  await check('activity-admin')
  await button('Add activity').tap()
  await appFrame.getByLabel('Activity EN', { exact: true }).fill('Evening stroll')
  await appFrame.getByLabel('Start time', { exact: true }).fill('20:00')
  await check('activity-edit')
  await button('Save programme').tap()
  await appFrame.getByText('Programme saved.').waitFor()
  await visit('guest')
  await launcher.tap()
  await button('Add · Evening stroll').waitFor()
  await visit('admin')
  await button('Programmes').tap()
  await appFrame.getByRole('button', { name: /Christmas camp/ }).tap()
  await toggle.tap()
  await button('Save programme').tap()
  await appFrame.getByText('Programme saved.').waitFor()
  await visit('guest')
  await appFrame.getByRole('heading', { level: 1, name: 'Christmas camp' }).waitFor()
  assert.equal(await launcher.count(), 0)
  await visit('admin')
  await button('New invitation').tap()
  await appFrame.getByRole('combobox', { name: 'Timing', exact: true }).selectOption('fixed')
  await appFrame.getByLabel('Send date').fill('2020-12-26')
  await button('Preview invitation').tap()
  await button('Schedule test').tap()
  await button('Open invitation').first().tap()
  const path = await appFrame.locator('.survey-letter a').getAttribute('href')
  assert.match(path, /^\/demo\/app\/survey\/\?lang=en#/)
  await check('outbox')
  await visit('home')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Reset sample data' }).tap()
  await page.getByText('75%').waitFor()
  await visit('guest')
  await heading.waitFor()
  assert.deepEqual(errors, [])
})
