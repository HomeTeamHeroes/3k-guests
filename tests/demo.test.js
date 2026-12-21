import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { once } from 'node:events'
import express from 'express'
import { chromium } from 'playwright'

const base = '/3k-guests/'
const campuses = ['pajulahti', 'kisakallio']
const guide = JSON.parse(readFileSync('dist-demo/guide.json', 'utf8'))
test('Every bilingual demo field includes Swedish, including image descriptions and schedule exceptions', () => {
  function check(node) {
    if (!node || typeof node !== 'object') return
    if (typeof node.en === 'string' && typeof node.fi === 'string') {
      assert.equal(typeof node.sv, 'string', node.en)
      if (node.en) assert.ok(node.sv.trim(), node.en)
    } else Object.values(node).forEach(check)
  }
  check(guide)
})
test('The Pages artifact contains only read-only guest screens and public assets', () => {
  const files = readdirSync('dist-demo', { recursive: true }).map((file) => file.replaceAll('\\', '/'))
  for (const file of files) {
    assert.doesNotMatch(
      file,
      /admin|preview|\.sqlite|\.env|uploads|\/map|images\/(pajulahti|kisakallio)\.svg/i,
    )
    if (file.endsWith('.js'))
      assert.doesNotMatch(readFileSync('dist-demo/' + file, 'utf8'), /\/api\/|\/admin|\/preview/)
  }
  for (const id of campuses) {
    const campus = guide[id]
    assert.ok(!campus.places && !campus.map && !campus.categories)
    for (const page of campus.pages) {
      const dir = id + (page.id === 'home' ? '' : '/' + page.id)
      assert.ok(files.includes(dir + '/index.html'), dir)
      const content = JSON.stringify(page)
      assert.doesNotMatch(content, /page:map|place:|category:|Show on map|Näytä kartalla/)
      assert.equal(content.match(/google\.com\/maps\//g)?.length || 0, page.id === 'arrival' ? 1 : 0)
    }
    for (const image of campus.media) assert.ok(files.includes(image.src.slice(1)), image.src)
  }
})

test('Phone demos support direct links, switching, events, navigation and refresh under the Pages prefix', async (t) => {
  const app = express()
  app.use(base, express.static('dist-demo'))
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const site = 'http://127.0.0.1:' + server.address().port + base
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ||
      [
        'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      ].find(existsSync),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  page.setDefaultTimeout(6000)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push([r.status(), r.url()])
  })
  page.on('request', (req) => {
    if (!req.url().startsWith(site) || req.method() !== 'GET') errors.push(req.url())
  })
  await page.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
  for (const id of campuses)
    for (const lang of ['fi', 'en', 'sv']) {
      const home = site + id + '/?lang=' + lang
      const design = { fi: 'glass', en: 'paper', sv: 'hybrid' }[lang]
      await page.goto(home)
      await page.locator('.home-page[data-design="' + design + '"] .welcome').waitFor()
      assert.equal(await page.locator('html').getAttribute('lang'), lang)
      assert.equal(
        await page.locator('h1').textContent(),
        guide[id].pages.find((p) => p.id === 'home').title[lang],
      )
      assert.equal(await page.locator('a[href*="/map"],a[href*="/admin"]').count(), 0)
      assert.equal(await page.locator('.languages button').count(), 3)
      for (const selector of ['#topic-nearby [data-card="bus"]', '#topic-feedback [data-card="report"]']) {
        const story = page.locator(selector)
        const icon = await story.locator('.story-icon').boundingBox()
        const title = await story.locator('h3').boundingBox()
        assert.ok(icon.x + icon.width <= title.x, 'Icon precedes the title')
        assert.ok(icon.y < title.y + title.height && title.y < icon.y + icon.height, 'Shared heading row')
      }
      if (lang === 'sv') {
        await page.locator('.stay-rows a[href*="/wifi/"]').waitFor()
        await page.locator('.shortcuts').getByRole('link', { name: 'Evenemang' }).tap()
        const dates = page.locator('#topic-events .event-date')
        await dates.first().waitFor()
        assert.equal(await dates.count(), id === 'pajulahti' ? 5 : 2)
        assert.equal(
          await dates.first().locator('strong').innerText(),
          id === 'pajulahti' ? '23–28' : '22–24',
        )
        assert.equal(page.url(), home + '#events')
        await page.goBack()
        await page.waitForURL(home)
      }
      await page.locator('.welcome > .photo img').evaluate((el) => el.decode())
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      const pageUrl = (key) => site + id + '/' + key + '/?lang=' + lang
      const open = (href) =>
        page
          .locator('a[href="' + href.slice(new URL(site).origin.length) + '"]')
          .first()
          .tap()
      await open(pageUrl('arrival'))
      const rows = page.locator('.rows .tile')
      await rows.first().waitFor()
      const labels = guide[id].pages.find((p) => p.id === 'arrival').sections[0].items
      assert.deepEqual(
        labels.map((item) => item.id),
        ['route', 'parking', 'bus'],
      )
      assert.deepEqual(
        await rows.locator('strong').allTextContents(),
        labels.map((item) => item.title[lang]),
      )
      const url = new URL(await rows.first().getAttribute('href'))
      assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/dir/')
      assert.equal(url.searchParams.get('api'), '1')
      assert.equal(
        url.searchParams.get('destination'),
        id === 'pajulahti' ? 'Pajulahdentie 167, 15560 Nastola' : 'Kaarina Karin tie 4, 08360 Lohja',
      )
      assert.ok(await rows.last().getAttribute('href'))
      assert.equal(await page.locator('a[href*="/map/"]').count(), 0)
      await page.goBack()
      await page.locator('.welcome').waitFor()
      await open(pageUrl('dining'))
      await page.locator('.week-panel').waitFor()
      assert.equal(page.url(), pageUrl('dining'))
      await page.reload()
      await page.locator('.week-panel').waitFor()
      if (lang === 'sv') {
        const menu = page.getByRole('link', { name: 'Visa menyn', exact: true })
        const y = await menu.boundingBox()
        assert.ok(y.y + y.height < (await page.locator('.tabs').boundingBox()).y)
        assert.equal(await page.locator('.meal-status').innerText(), 'Öppet nu')
        await page.getByText('Veckans måltidstider').tap()
        await page.locator('details.week-panel[open]').getByText('Frukost', { exact: true }).waitFor()
      } else {
        assert.equal(await page.locator('details.week-panel,.event-date,.meal-status').count(), 0)
      }
      await page.goBack()
      await page.locator('.welcome').waitFor()
      await page.locator('.welcome a[href*="/services/"], .shortcuts a[href*="/services/"]').tap()
      assert.equal(page.url(), pageUrl('services'))
      await page.reload()
      await page.getByRole('searchbox').waitFor()
      if (lang === 'sv') {
        const search = page.getByRole('searchbox', { name: 'Sök i gästguiden' })
        await search.fill('parkering')
        await page.getByRole('link', { name: /Gratis parkering/ }).waitFor()
        await search.fill('')
      }
      await open(home + '#events')
      const links = page.locator('#topic-events a[href*="/fi/tapahtumat/"]')
      await links.first().waitFor()
      assert.equal(await links.count(), id === 'pajulahti' ? 5 : 2)
      assert.equal(page.url(), home + '#events')
      await page.getByRole('button', { name: lang === 'fi' ? 'EN · English' : 'FI · Suomi' }).tap()
      const other = lang === 'fi' ? 'en' : 'fi'
      await page.waitForURL(site + id + '/?lang=' + other + '#events')
      await page.reload()
      await links.first().waitFor()
      assert.equal(await page.locator('html').getAttribute('lang'), other)
      assert.ok((await page.locator('#topic-events').boundingBox()).y < 150)
      await page.getByRole('button', { name: 'SV · Svenska' }).tap()
      await page.waitForURL(home.replace('?lang=' + lang, '?lang=sv') + '#events')
      await page.getByRole('heading', { name: 'Kurser och evenemang' }).waitFor()
    }
  await page.goto(site + '?lang=en')
  await page.locator('.campus-card').first().tap()
  await page.locator('.campus-title').tap()
  await page.locator('.campus-card').last().tap()
  await page.waitForURL(site + 'kisakallio/?lang=en')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(site + '?lang=sv')
  await page.getByRole('heading', { name: 'Välj campus' }).waitFor()
  await page.locator('.campus-card').first().tap()
  await page.waitForURL(site + 'pajulahti/?lang=sv')
  await page.locator('.campus-title').tap()
  await page.locator('.campus-card').last().tap()
  await page.waitForURL(site + 'kisakallio/?lang=sv')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByRole('link', { name: 'Måltider', exact: true }).tap()
  await page.getByRole('link', { name: 'Visa menyn', exact: true }).waitFor()
  const menu = await page.getByRole('link', { name: 'Visa menyn', exact: true }).boundingBox()
  assert.ok(menu.y + menu.height < (await page.locator('.tabs').boundingBox()).y)
  assert.deepEqual(errors, [])
})
