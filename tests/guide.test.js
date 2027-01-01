import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { checkInstituteLogo } from './institute-logo.js'
import axe from 'axe-core'
import jsQR from 'jsqr'
import sharp from 'sharp'
import { validate, published, ready, validEventLinks } from '../model.js'
import { seed } from '../seed.js'
import { upgradeArrivalDirections, upgradeGuestbook } from '../guestbook.js'
import { storyPhotos } from '../src/storyPhotos.js'
import { guestDate, onDate, timeOnDay, weekFrom } from '../src/guestDay.js'
const dir = mkdtempSync(join(tmpdir(), 'guest-check-'))
process.env.DATA_DIR = dir
process.env.PORT = '0'
process.env.SECURE_COOKIE = '0'
delete process.env.PHOTO_REUSE_CONFIRMED
process.env.HOST = '127.0.0.1'
const { server, db } = await import('../server.js')
if (!server.listening) await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const chrome =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
let browser, captures
const errors = []
before(async (t) => {
  if (process.env.CAPTURE) {
    mkdirSync('tmp', { recursive: true })
    captures = mkdtempSync('tmp/guide-views-')
    t.diagnostic(captures)
  }
  browser = await chromium.launch({ executablePath: chrome })
})
after(async () => {
  await browser?.close()
  server.close()
  server.closeAllConnections()
  db.close()
  rmSync(dir, { recursive: true, force: true })
  assert.deepEqual(errors, [])
})
const screen = async (page, name) => {
  if (captures) await page.screenshot({ path: join(captures, name + '.png'), animations: 'disabled' })
}
async function session(width = 1280, height = 850, timezoneId) {
  const page = await browser.newPage({
    viewport: { width, height },
    baseURL: host,
    hasTouch: width < 550,
    timezoneId,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  return page
}
const btn = (page, name) => page.getByRole('button', { name, exact: true })
const link = (page, name) => page.getByRole('link', { name, exact: true })
const guide = async () => await (await fetch(host + '/api/guide')).json()
async function checkWidth(page) {
  const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(width <= 1, 'Horizontal overflow ' + width + 'px at ' + page.url())
}
async function audit(page) {
  await page.evaluate(axe.source)
  const issues = await page.evaluate(async () => {
    const r = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    })
    return r.violations.map((v) => [v.id, v.nodes.slice(0, 4).map((n) => n.target)])
  })
  assert.deepEqual(issues, [], page.url() + ' ' + JSON.stringify(issues))
}
test('Both documents validate, published targets resolve and hidden records stay private', () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const d = validate(id, seed(id))
    assert.ok(ready(d))
    const live = published(d)
    assert.equal(live.places.length, d.places.length)
    for (const p of d.places) {
      assert.ok(p.title.en && p.title.fi)
      assert.ok(!p.photo || d.media.some((m) => m.id === p.photo))
    }
    for (const i of d.media) assert.ok(existsSync('public' + i.src))
    assert.ok(existsSync('public' + d.map.src))
    d.places[0].hidden = true
    assert.ok(!JSON.stringify(published(d)).includes('place:reception'))
    d.menu[0].target = 'javascript:alert(1)'
    assert.throws(() => validate(id, d))
  }
})
test('Both generations of starter menus gain Home without duplicating links or replacing staff edits', () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const doc = seed(id)
    const [home, arrival, help, club] = doc.menu
    const directory = doc.pages.find((p) => p.id === 'services').sections[0].items
    const web = directory.pop()
    const website = {
      id: 'website',
      title: { fi: 'Verkkosivu', en: 'Website' },
      icon: 'Globe',
      target: web.target,
    }
    arrival.icon = 'MapPin'
    help.title.fi = 'Ota yhteyttä'
    doc.menu = [arrival, help, club, website]
    const migrated = upgradeGuestbook(structuredClone(doc))
    assert.deepEqual(migrated, seed(id))
    assert.deepEqual(upgradeGuestbook(migrated), seed(id))
    for (const change of [
      (c) => c.menu.reverse(),
      (c) => (c.menu[3].target = 'page:services'),
      (c) => (c.menu[3].hidden = true),
      (c) => (c.menu[3].title.fi = 'Asiakaspalvelu'),
      (c) => c.pages.find((p) => p.id === 'services').sections[0].items.push({ ...web, hidden: true }),
    ]) {
      const custom = structuredClone(doc)
      change(custom)
      assert.deepEqual(upgradeGuestbook(structuredClone(custom)), custom)
    }
    const weather = {
      id: 'weather',
      title: { fi: 'Sää', en: 'Weather' },
      icon: 'CloudSun',
      target: 'https://www.ilmatieteenlaitos.fi/saa/' + (id === 'pajulahti' ? 'lahti/nastola' : 'lohja'),
    }
    doc.menu = [arrival, weather, help, website]
    website.title.fi = 'Verkkosivut'
    help.title.fi = 'Vastaanotto'
    const custom = structuredClone(doc)
    custom.menu[1].target = 'page:services'
    assert.deepEqual(upgradeGuestbook(structuredClone(custom)), custom)
    upgradeGuestbook(doc)
    upgradeGuestbook(doc)
    assert.deepEqual(doc.menu, [home, arrival, help, club])
    assert.equal(doc.menu[2].title.fi, 'Vastaanotto')
    assert.deepEqual(
      directory.filter((i) => i.target === website.target),
      [web],
    )
    doc.pages.find((p) => p.id === 'home').sections.find((s) => s.id === 'club').hidden = true
    assert.ok(!published(doc).menu.some((i) => i.target === 'topic:club'))
  }
})
test('Arrival promotes the existing Google Maps directions row without replacing staff changes', async () => {
  const live = await guide()
  for (const id of ['pajulahti', 'kisakallio']) {
    const doc = live[id]
    const arrival = doc.pages.find((p) => p.id === 'arrival')
    const rows = arrival.sections[0].items
    assert.deepEqual(
      rows.map((r) => r.id),
      ['route', 'parking', 'map', 'bus'],
    )
    assert.equal(new URL(rows[0].target).searchParams.get('destination'), arrival.body.fi.split('\n')[0])
    assert.equal(rows[1].target, 'place:parking')
    const route = rows.shift()
    rows.splice(2, 0, route)
    route.title = { fi: 'Oma otsikko', en: 'My title' }
    const custom = structuredClone(doc)
    assert.deepEqual(upgradeArrivalDirections(doc), custom)
    route.title = { fi: 'Avaa reittiohjeet', en: 'Get directions' }
    upgradeArrivalDirections(doc)
    upgradeArrivalDirections(doc)
    assert.equal(rows[0], route)
    assert.match(route.title.fi, /Google Maps/)
    assert.equal(rows[1].id, 'parking')
  }
})
test('Public requests omit unconfirmed starter photos and retain the map', async () => {
  const headers = { 'X-Forwarded-Host': 'guests.example.org' }
  const result = await (await fetch(host + '/api/guide', { headers })).json()
  assert.equal(result.pajulahti.hero, '')
  assert.equal(result.pajulahti.media.length, 0)
  assert.equal((await fetch(host + '/images/22.webp', { headers })).status, 404)
  assert.equal((await fetch(host + result.pajulahti.map.src, { headers })).status, 200)
})
test('Unauthenticated reads and edits are refused', async () => {
  for (const [url, method] of [
    ['docs/pajulahti', 'GET'],
    ['docs/pajulahti/publish', 'POST'],
    ['upload', 'POST'],
    ['guide?preview=1', 'GET'],
  ]) {
    const result = await fetch(host + '/api/' + url, { method, headers: { 'X-Guide': 'staff' } })
    assert.equal(result.status, 401)
  }
  assert.equal((await fetch(host + '/api/docs/pajulahti/save', { method: 'POST' })).status, 403)
  assert.equal((await fetch(host + '/data/admin-setup.txt')).status, 404)
})
test('QR link, search and language change preserve a selected place and prior map state', async () => {
  const p = await session(390, 844)
  await p.goto('/pajulahti')
  await link(p, 'Avaa kartta').tap()
  await p.getByRole('searchbox').fill('Pajulahti-halli')
  await p.locator('.directory-list button').first().tap()
  const modal = p.getByRole('dialog')
  await modal.getByRole('heading', { name: 'Pajulahti-halli' }).waitFor()
  const box = await p.locator('.chosen').boundingBox()
  assert.ok(box.y > 0 && box.y + 44 < (await modal.boundingBox()).y)
  await btn(modal, 'EN · English').tap()
  await modal.getByRole('heading', { name: 'Pajulahti Hall' }).waitFor()
  assert.equal(new URL(p.url()).pathname, '/pajulahti/map/hall')
  await screen(p, 'modal')
  await audit(p)
  await p.keyboard.press('Escape')
  await modal.waitFor({ state: 'hidden' })
  assert.equal(await p.getByRole('searchbox').inputValue(), 'Pajulahti-halli')
  await p.goto('/')
  await link(p, 'Open map').waitFor()
  await p.close()
})
test('Activity and event lists pass accessibility checks on both campuses', async () => {
  const p = await session(390, 844)
  await p.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
  for (const id of ['pajulahti', 'kisakallio']) {
    await p.goto('/' + id + '?lang=fi')
    for (const topic of ['activities', 'events']) {
      await p.locator('#topic-' + topic + ' .show-stories').click()
      await p.getByRole('dialog').waitFor()
      await audit(p)
      await p.keyboard.press('Escape')
    }
  }
  await p.close()
})
test('Event cards link to individual event pages in Finnish and English', async () => {
  const p = await session(390, 844)
  await p.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
  for (const id of ['pajulahti', 'kisakallio']) {
    await p.goto('/' + id + '?lang=fi#events')
    for (const lang of ['fi', 'en']) {
      if (lang === 'en') await btn(p, 'EN · English').click()
      const label = lang === 'fi' ? 'Katso tapahtuma' : 'Event details'
      const section = p.locator('#topic-events')
      await section.getByRole('link', { name: label }).first().waitFor()
      const urls = await section
        .getByRole('link', { name: label })
        .evaluateAll((links) => links.map((a) => a.href))
      assert.equal(new Set(urls).size, id === 'pajulahti' ? 5 : 2)
      for (const url of urls)
        assert.match(url, /^https:\/\/www\.kolmekampusta\.fi\/(?:fi\/tapahtumat|en\/events)\/[a-z\d-]+$/)
      if (id === 'kisakallio' && lang === 'en')
        assert.ok(
          urls.includes('https://www.kolmekampusta.fi/en/events/motor-skills-acquisition-conference-2027'),
        )
      if (id === 'pajulahti')
        assert.ok(urls.includes('https://www.kolmekampusta.fi/fi/tapahtumat/pajulahden-joulu'))
      assert.equal(
        await section.locator('[data-card="calendar"] a').getAttribute('href'),
        'https://www.kolmekampusta.fi/' + (lang === 'fi' ? 'fi/tulevat-tapahtumat' : 'en/upcoming-events'),
      )
    }
  }
  await p.close()
})
test('Event links are required for visible events and PDF checks are scoped to events', () => {
  const doc = seed('pajulahti')
  const event = doc.pages[0].sections.find((s) => s.id === 'events').items[0]
  assert.ok(validEventLinks(doc))
  for (const target of [
    '',
    'page:dining',
    'https://example.org/programme.PDF?dl=1#p1',
    'https://example.org/file%2Epdf',
  ]) {
    event.target = target
    assert.equal(validEventLinks(doc), false)
  }
  event.hidden = true
  assert.ok(validEventLinks(doc))
})
test('Check-in, temporary notices and hours follow the Helsinki calendar', () => {
  const home = seed('pajulahti').pages.find((p) => p.id === 'home')
  const stay = home.sections.find((s) => s.layout === 'stay')
  const meals = home.sections.find((s) => s.layout === 'today')
  const checkIn = (instant) =>
    onDate(stay.items, guestDate(new Date(instant)))
      .filter((i) => i.title.en === 'Check-in')
      .map((i) => i.body.en)
  assert.deepEqual(checkIn('2026-12-31T21:59:59Z'), ['15:00'])
  assert.deepEqual(checkIn('2026-12-31T22:00:00Z'), ['16:00'])
  const dinner = meals.items.find((i) => i.id === 'dinner')
  assert.equal(timeOnDay(dinner, '2026-12-22').en, 'No dinner')
  assert.equal(timeOnDay(dinner, '2026-12-29').en, '16:30–19:00')
  assert.equal(weekFrom('2027-01-01', 'en')[0].date, '2026-12-28')
  assert.deepEqual(
    onDate(meals.items, '2026-12-22')
      .filter((i) => i.from)
      .map((i) => i.id),
    ['notice-2026-12-22'],
  )
  assert.ok(!onDate(meals.items, '2026-12-24').some((i) => i.from))
})
test('Both open guides follow Helsinki midnight and breakfast closing on a device abroad', async () => {
  for (const id of ['pajulahti', 'kisakallio']) {
    const p = await session(390, 844, 'America/New_York')
    await p.clock.install({ time: new Date('2026-12-21T21:00:00Z') })
    await p.clock.pauseAt(new Date('2026-12-21T21:59:00Z'))
    await p.goto('/' + id + '?lang=en')
    const meal = p.locator('.meal-caption')
    const notice = p.locator('.meal-note').getByText(/No dinner/)
    await meal.getByText('Breakfast tomorrow').waitFor()
    assert.equal(await notice.count(), 0)
    await p.clock.fastForward(60_000)
    await meal.getByText('Next').waitFor()
    assert.match(await meal.textContent(), /Breakfast/)
    assert.equal(await notice.count(), id === 'pajulahti' ? 1 : 0)
    await p.clock.fastForward('09:29:00')
    await meal.getByText('Open now').waitFor()
    assert.match(await meal.textContent(), /Breakfast/)
    await p.clock.fastForward(60_000)
    await meal.getByText('Next').waitFor()
    assert.match(await meal.textContent(), /Lunch/)
    await p.close()
  }
})
test('Mobile guestbook shows stay details, dining, swipeable activities and campus-specific services', async () => {
  const p = await session(390, 844)
  await p.clock.setFixedTime(new Date('2026-12-22T09:00:00Z'))
  await p.goto('/pajulahti')
  await p.locator('.stay-times').getByText('15.00').waitFor()
  await p
    .locator('.meal-note')
    .getByText(/Ei päivällistä/)
    .waitFor()
  assert.equal(
    await p
      .locator('.tabs a')
      .allTextContents()
      .then((a) => a.join('|')),
    'Etusivu|Saapuminen|Yhteystiedot|Klubi',
  )
  assert.match(await p.locator('.stay-rows a').first().getAttribute('href'), /^tel:/)
  await link(p, 'Ruokailu').tap()
  await p.locator('details.week-panel summary').tap()
  await p.locator('.week-panel').getByText('Ei päivällistä').waitFor()
  await btn(p, 'EN · English').tap()
  await p.locator('.week-panel').getByText('No dinner').waitFor()
  await checkWidth(p)
  await p.goto('/pajulahti')
  await link(p, 'Search the guest guide').tap()
  await p.getByRole('searchbox').fill('public swimming')
  await p.locator('[href="/pajulahti#activities/swim"]').tap()
  await p.locator('#topic-activities [aria-current="true"][aria-label="Public swimming"]').waitFor()
  await link(p, 'Search the guest guide').tap()
  await p.locator('[href="/pajulahti#activities"]').tap()
  const section = p.locator('#topic-activities')
  const track = section.locator('.story-rail')
  await track.waitFor()
  const box = await track.boundingBox()
  assert.ok(box.y > 65 && box.y < 330)
  const touch = await p.context().newCDPSession(p)
  const point = (x) => [{ x, y: Math.round(box.y + 85) }]
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(300) })
  for (let x = 280; x >= 50; x -= 20)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(x) })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  const selected = (name) =>
    section.locator('button[aria-current="true"][aria-label="' + name + '"]').waitFor()
  await selected('Lake Pool Pajulahti')
  await btn(p, 'FI · Suomi').tap()
  await selected('Lake Pool Pajulahti')
  await btn(section, 'Seikkailupuisto').tap()
  await selected('Seikkailupuisto')
  await btn(section, 'Seuraava kortti · Aktiviteetit ja lisäpalvelut').tap()
  await selected('Rantasaunat')
  await track.press('ArrowRight')
  await selected('Lake Pool Pajulahti')
  assert.equal(new URL(p.url()).pathname, '/pajulahti')
  await p.goto('/kisakallio')
  await p.locator('.stay-times').getByText('16.00').waitFor()
  await p.locator('.stay-rows').getByRole('link', { name: 'Wi-Fi' }).tap()
  await p
    .locator('.lead')
    .getByText(/Et tarvitse salasanaa/)
    .waitFor()
  assert.equal(new URL(p.url()).pathname, '/kisakallio/wifi')
  const currentTab = p.locator('.tabs [aria-current]')
  await p.locator('.tabs a[href$="#club"]').tap()
  await p.locator('.tabs [aria-current="location"]').waitFor()
  assert.equal(await currentTab.innerText(), 'Klubi')
  await p.locator('.tabs a').first().tap()
  await p.locator('.tabs [aria-current="page"]').waitFor()
  assert.equal(await currentTab.innerText(), 'Etusivu')
  assert.equal(await p.locator('.guest-content').evaluate((el) => el.scrollTop), 0)
  await p.close()
})
test('Language control keeps the shared design on both campuses, including map and details', async () => {
  const p = await session(390, 844)
  await p.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
  for (const id of ['pajulahti', 'kisakallio']) {
    await p.goto('/' + id + '?lang=fi')
    for (const lang of ['fi', 'en']) {
      if (lang === 'en') await btn(p, 'EN · English').tap()
      await p.locator('html[lang="' + lang + '"] [data-design="hybrid"] .welcome').waitFor()
      await p
        .locator('.meal-caption')
        .getByText(lang === 'fi' ? 'Lounas' : 'Lunch')
        .waitFor()
      await p.evaluate(() => document.fonts.ready)
      await p
        .locator('.guest-head img,.welcome > .photo img,.meal-preview img')
        .evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())))
      await checkWidth(p)
      await screen(p, id + '-' + lang)
      const row = await p.locator('.meal-preview').boundingBox()
      assert.ok(row.y + row.height <= (await p.locator('.tabs').boundingBox()).y)
      await p.locator('.stay-rows [href$="/wifi"]').waitFor()
      if (id === 'pajulahti') await audit(p)
    }
    await link(p, 'Open map').tap()
    await p.locator('.map-art').waitFor()
    await p.locator('.filters button').nth(1).tap()
    await screen(p, id + '-map-en')
    await btn(p, 'FI · Suomi').tap()
    await p.locator('html[lang="fi"] [data-design="hybrid"] .map-board').waitFor()
    assert.equal(await p.locator('.filters button').nth(1).getAttribute('aria-pressed'), 'true')
    await p.locator('.filters button').first().tap()
    await checkWidth(p)
    await screen(p, id + '-map-fi')
    const controls = await p.locator('.map-controls').boundingBox()
    const bottomPin = await p
      .locator('.pin')
      .evaluateAll((pins) => Math.max(...pins.map((pin) => pin.getBoundingClientRect().bottom)))
    assert.ok(bottomPin <= controls.y, 'Fitted map controls cover a pin')
    if (id === 'pajulahti') await audit(p)
    await p.locator('.view-mode').tap()
    await p.locator('.directory-list button').first().tap()
    await p.getByRole('dialog').waitFor()
    await screen(p, id + '-detail-fi')
    await btn(p.getByRole('dialog'), 'EN · English').tap()
    await p.locator('html[lang="en"] [data-design="hybrid"] dialog[open]').waitFor()
    await p.keyboard.press('Escape')
  }
  await p.close()
})
test('The server guest selector supports Swedish, without exposing sample member accounts', async () => {
  const p = await session(320, 640)
  for (const campus of ['pajulahti', 'kisakallio']) {
    await p.goto('/' + campus + '?lang=fi')
    await btn(p, 'SV · Svenska').tap()
    await p.locator('html[lang="sv"] [data-design="hybrid"] .welcome').waitFor()
    await p.getByText('Incheckning', { exact: true }).waitFor()
    await checkWidth(p)
    assert.equal(await p.locator('a[href*="oma-klubi"]').count(), 0)
    await p.locator('.contents-link').tap()
    await p.getByRole('searchbox').fill('frukost')
    await p.locator('[data-result="food"]').tap()
    await p.locator('.week-panel').waitFor()
    await btn(p, 'Tillbaka').tap()
    assert.equal(await p.getByRole('searchbox').inputValue(), 'frukost')
    await btn(p, 'EN · English').tap()
    await p.locator('html[lang="en"] [data-design="hybrid"]').waitFor()
  }
  await p.close()
})
test('Compact phones keep the daily meal above navigation and the landscape map beside the list', async () => {
  const p = await session(320, 640)
  await p.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
  for (const lang of ['fi', 'en']) {
    await p.setViewportSize({ width: 320, height: 640 })
    await p.goto('/pajulahti?lang=' + lang)
    await p.locator('.meal-preview').waitFor()
    await p.evaluate(() => document.fonts.ready)
    const row = await p.locator('.meal-preview').boundingBox()
    assert.ok(row.y + row.height <= (await p.locator('.tabs').boundingBox()).y)
    await checkWidth(p)
    await link(p, lang === 'fi' ? 'Avaa kartta' : 'Open map').tap()
    await p.locator('.pin').first().waitFor()
    for (const [width, height] of [
      [568, 320],
      [667, 375],
      [844, 390],
    ]) {
      await p.setViewportSize({ width, height })
      await p.locator('.directory-list').waitFor()
      const map = await p.locator('.map-board').boundingBox()
      const list = await p.locator('.directory-list').boundingBox()
      const tabs = await p.locator('.tabs').boundingBox()
      assert.ok(map.x + map.width <= list.x && map.y + map.height <= tabs.y)
      if (lang === 'en') {
        const campus = await p.locator('.campus-switch').boundingBox()
        const search = await p.locator('.contents-link').boundingBox()
        assert.ok(campus.x + campus.width <= search.x)
        assert.equal(await p.locator('.style-banner, .style-palette').count(), 0)
        const controls = await p.locator('.map-controls').boundingBox()
        assert.ok(controls.y + controls.height <= tabs.y)
      }
      await checkWidth(p)
    }
    await screen(p, 'landscape-map-' + lang)
  }
  await p.close()
})
test('Classic slider photos respect visibility, dates, staff choices and text-only groups', () => {
  for (const scope of ['pajulahti', 'kisakallio']) {
    const campus = seed(scope)
    for (const day of ['2026-12-21', '2027-01-03']) {
      const home = campus.pages.find((page) => page.id === 'home')
      for (const section of home.sections.filter((s) => s.layout === 'carousel')) {
        const cards = onDate(section.items, day)
        const images = storyPhotos(scope, campus, section, cards, 'classic')
        for (const card of cards) {
          const image = images.get(card.id)
          assert.equal(
            !!image,
            cards.some((i) => !!i.photo),
          )
          if (card.photo) assert.equal(image.id, card.photo)
          if (card.id === 'change' || card.id === 'departure') assert.equal(image.id, '45')
        }
      }
    }
  }
  const doc = seed('pajulahti')
  const tips = doc.pages[0].sections.find((s) => s.id === 'tips')
  const notice = tips.items.find((i) => i.id === 'change')
  const named = tips.items.find((i) => i.photo)
  const photos = (items) => storyPhotos('pajulahti', doc, tips, items, 'classic').get(notice.id)
  assert.equal(photos([notice]), undefined)
  assert.equal(photos([{ ...notice, photo: '31' }, named]).id, '31')
  doc.media.find((m) => m.id === '45').hidden = true
  assert.notEqual(photos([notice, named]).id, '45')
  doc.hero = ''
  assert.equal(photos([notice, named]).id, named.photo)
  assert.equal(
    storyPhotos('pajulahti', doc, { ...tips, layout: 'features' }, [notice, named], 'classic').get(notice.id),
    undefined,
  )
  assert.ok(!notice.photo)
})

test('Glass sliders show a photo on every visible card in all guest languages', async () => {
  const page = await session(390, 844)
  await page.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
  for (const id of ['pajulahti', 'kisakallio']) {
    for (const lang of ['fi', 'en', 'sv']) {
      await page.goto('/' + id + '?lang=' + lang + '#tips')
      await page.locator('#topic-tips .story-rail').waitFor()
      await page.evaluate(() => document.fonts.ready)
      for (const group of ['tips', 'rooms', 'activities', 'events', 'nearby']) {
        const cards = page.locator('#topic-' + group + ' .story')
        const count = await cards.count()
        assert.ok(count > 1)
        assert.equal(await cards.locator('img').count(), count)
      }
      if (id === 'pajulahti') {
        const card = page.locator('[data-card="change"]')
        const space = await card.evaluate(
          (el) => el.getBoundingClientRect().bottom - el.querySelector('p').getBoundingClientRect().bottom,
        )
        assert.ok(space < 28, 'Unused space under check-in copy: ' + space)
      }
    }
  }
  await page.close()
})

// Run via CAPTURE=1 against the isolated guest server, before any staff edit tests.
test('Capture paired mobile guest pages', { skip: !process.env.CAPTURE }, async () => {
  const page = await session(390, 844)
  await page.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
  const routes = {
    home: '',
    tips: '#tips',
    map: '/map',
    reception: '/map/reception',
    sauna: '/map/sauna',
    dining: '/dining',
    services: '/services',
    help: '/help',
    arrival: '/arrival',
    wifi: '/wifi',
  }
  for (const id of ['pajulahti', 'kisakallio']) {
    for (const [view, route] of Object.entries(routes)) {
      for (const lang of ['fi', 'en']) {
        const [path, fragment] = route.split('#')
        await page.goto('/' + id + path + '?lang=' + lang + (fragment ? '#' + fragment : ''))
        await page.locator('#main').waitFor()
        if (path.startsWith('/map')) await page.locator('.pin').first().waitFor()
        if (path.startsWith('/map/')) await page.locator('.detail[open] .detail-content').waitFor()
        if (fragment) await page.locator('#topic-' + fragment).waitFor()
        await page.evaluate(async () => {
          await document.fonts.ready
          const nextPaint = () => new Promise((resolve) => requestAnimationFrame(resolve))
          await nextPaint()
          await nextPaint()
          await Promise.all(
            [...document.images]
              .filter((el) => {
                const r = el.getBoundingClientRect()
                return (
                  r.width &&
                  r.height &&
                  r.right > 0 &&
                  r.left < innerWidth &&
                  r.top < innerHeight &&
                  r.bottom > 0
                )
              })
              .map((el) => el.decode()),
          )
          await Promise.all(document.getAnimations().map((anim) => anim.finished))
          await nextPaint()
        })
        await checkWidth(page)
        if (fragment) assert.ok((await page.locator('#topic-' + fragment).boundingBox()).y < 160)
        await screen(page, 'mobile/' + id + '-' + view + '-' + lang)
      }
    }
  }
  await page.close()
})
const staffPassword = randomUUID()
async function staffSession() {
  const p = await session(1440, 940)
  p.on('dialog', (d) => d.accept())
  await p.goto('/admin')
  await checkInstituteLogo(p.locator('.staff header img'), 'fi')
  await btn(p, 'EN · English').click()
  await checkInstituteLogo(p.locator('.staff header img'), 'en', true)
  const tokenPath = join(dir, 'admin-setup.txt')
  const setup = existsSync(tokenPath)
  if (setup) await p.getByLabel('Setup code', { exact: true }).fill(readFileSync(tokenPath, 'utf8').trim())
  await p.getByLabel('Password', { exact: true }).fill(staffPassword)
  await btn(p, setup ? 'Create account' : 'Sign in').click()
  await btn(p, 'Map points').waitFor()
  assert.equal(existsSync(tokenPath), false)
  return p
}
async function qrTarget(p) {
  const download = link(p, 'Download QR code')
  await download.waitFor()
  const bytes = Buffer.from((await download.getAttribute('href')).split(',')[1], 'base64')
  const { data: raw, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const qr = jsQR(new Uint8ClampedArray(raw), info.width, info.height)
  assert.ok(qr)
  return qr.data
}
test('Both map QR codes open the right detail and support keyboard exit, zoom and pan', async () => {
  const staff = await staffSession()
  for (const id of ['pajulahti', 'kisakallio']) {
    const title = seed(id).places.find((place) => place.id === 'sauna').title
    await staff.getByRole('combobox', { name: 'Editing', exact: true }).selectOption(id)
    await btn(staff, 'QR codes').click()
    await staff.getByLabel('Destination').selectOption({ label: title.en })
    const target = await qrTarget(staff)
    assert.equal(target, host + '/' + id + '/map/sauna')
    const p = await session()
    await p.goto(target)
    await p.getByRole('dialog', { name: title.fi, exact: true }).waitFor()
    await p.locator('[data-pin="sauna"][aria-pressed="true"]').waitFor()
    await p.locator('dialog:focus-within').waitFor()
    await p.keyboard.press('Tab')
    await p.keyboard.press('Enter')
    const modal = p.getByRole('dialog', { name: title.en, exact: true })
    await modal.waitFor()
    assert.ok(await btn(modal, 'EN · English').evaluate((el) => el === document.activeElement))
    await audit(p)
    await p.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
    await p.locator('#main:focus').waitFor()
    assert.equal(new URL(p.url()).pathname, '/' + id + '/map')
    const board = p.getByRole('group', { name: 'Map', exact: true })
    const art = board.locator('.map-art')
    await board.locator('.pin').first().waitFor()
    const fit = await art.boundingBox()
    await board.press('=')
    const zoom = await art.boundingBox()
    assert.ok(zoom.width > fit.width)
    await p.keyboard.press('ArrowRight')
    assert.ok((await art.boundingBox()).x < zoom.x)
    await btn(board, 'Fit map').press('Enter')
    assert.equal((await art.boundingBox()).width, fit.width)
    await p.close()
  }
  await staff.close()
})
test('Visual admin edits, private media, draft preview, publish, separate guest, history and isolation', async () => {
  const old = await guide()
  const p = await staffSession()
  await screen(p, 'staff')
  await btn(p, 'QR codes').click()
  const target = await qrTarget(p)
  assert.equal(target, host + '/pajulahti')
  const visitor = await session(390, 844)
  await visitor.goto(target)
  await link(visitor, 'Avaa kartta').click()
  await visitor.getByRole('searchbox').fill('Pajulahti-halli')
  await visitor.locator('.directory-list button').first().click()
  await btn(visitor.getByRole('dialog'), 'EN · English').click()
  await visitor.getByRole('dialog', { name: 'Pajulahti Hall' }).waitFor()
  await visitor.close()
  await btn(p, 'Media').click()
  const upload = p.waitForResponse((r) => r.url().endsWith('/api/upload'))
  await p.locator('input[type=file]').first().setInputFiles('public/images/58.webp')
  assert.ok((await upload).ok())
  const img = p.locator('.photo-edit img[src^="/uploads/"]')
  await img.waitFor()
  const src = await img.getAttribute('src')
  assert.ok(src)
  assert.equal((await fetch(host + src)).status, 404)
  await p.getByLabel('Alt text EN', { exact: true }).fill('Test hall photo')
  await p.getByLabel('Alt text FI', { exact: true }).fill('Testihalli')
  await btn(p, 'Pages and cards').click()
  await btn(p, 'Welcome to Pajulahti').click()
  await btn(p, 'Courses and events').click()
  await btn(p, 'Christmas at Pajulahti').click()
  assert.equal(await p.getByLabel('Event starts (Today)', { exact: true }).inputValue(), '2026-12-23')
  const eventPage = p.getByLabel('Event page URL', { exact: true })
  const christmas = 'https://www.kolmekampusta.fi/fi/tapahtumat/pajulahden-joulu'
  assert.equal(await eventPage.inputValue(), christmas)
  await eventPage.fill('https://example.org/holiday.pdf')
  await btn(p, 'Publish').click()
  await p.getByText(/Direct PDF links/).waitFor()
  assert.deepEqual(await guide(), old)
  await eventPage.fill(christmas)
  await btn(p, 'Courses and events').click()
  await btn(p, 'Activities and services').click()
  await btn(p, 'Lakeside saunas').click()
  const activitySchedule = p.getByRole('combobox', { name: 'Today and search results', exact: true })
  assert.equal(await activitySchedule.inputValue(), '7')
  await p.getByLabel('Button label EN', { exact: true }).fill('See the lakeside saunas')
  await p.getByLabel('Show from', { exact: true }).fill('2026-01-01')
  await btn(p, 'Restaurant and café').click()
  await btn(p, 'Breakfast').click()
  await p.getByLabel('Date', { exact: true }).fill('2027-02-01')
  await btn(p, 'Add override').click()
  await p.getByLabel('2027-02-01 EN', { exact: true }).fill('08:00–09:00')
  await p.getByLabel('2027-02-01 FI', { exact: true }).fill('8.00–9.00')
  await btn(p, 'Map points').click()
  await p.getByLabel('Selected place', { exact: false }).selectOption('hall')
  await p.getByLabel('Description EN', { exact: true }).fill('Updated hall description')
  await p.getByLabel('Place photo', { exact: false }).selectOption({ label: 'Test hall photo' })
  await screen(p, 'adminmap')
  await btn(p, 'Map legend').click()
  await btn(p, 'Sports').click()
  await p.getByLabel('Legend label EN', { exact: true }).fill('Training venues')
  await btn(p, 'Save draft').click()
  await p.getByText('Draft saved', { exact: true }).waitFor()
  assert.deepEqual(await guide(), old)
  const state = await (await p.request.get('/api/guide?preview=1')).json()
  assert.equal(state.pajulahti.places.find((i) => i.id === 'hall').body.en, 'Updated hall description')
  await btn(p, 'Preview').click()
  const draftFrame = p.frameLocator('iframe')
  await draftFrame.getByText('Welcome to Pajulahti').waitFor()
  await link(draftFrame, 'Open map').click()
  await draftFrame.locator('html[lang="en"] [data-design="hybrid"] .map-board').waitFor()
  await btn(draftFrame, 'FI · Suomi').click()
  await draftFrame.locator('html[lang="fi"] [data-design="hybrid"] .map-board').waitFor()
  await btn(p, 'Desktop').click()
  await draftFrame.locator('[data-design="hybrid"] .directory-list').waitFor()
  await btn(p.getByRole('dialog'), 'Close').click()
  await btn(p, 'Publish').click()
  await p.getByText('Published', { exact: true }).waitFor()
  const live = await guide()
  assert.deepEqual(live.kisakallio, old.kisakallio)
  const home = live.pajulahti.pages.find((p) => p.id === 'home')
  assert.equal(home.sections.find((s) => s.id === 'activities').items[0].cta.en, 'See the lakeside saunas')
  assert.equal(
    home.sections.find((s) => s.id === 'today').items[0].exceptions['2027-02-01'].en,
    '08:00–09:00',
  )
  assert.equal((await fetch(host + src)).status, 200)
  const g = await session()
  await g.goto('/pajulahti/map/hall?lang=en')
  await g.getByText('Updated hall description', { exact: true }).waitFor()
  assert.equal(await g.locator('dialog img').getAttribute('src'), src)
  await btn(g.getByRole('dialog'), 'Close').click()
  await btn(g, 'Map legend').click()
  await g.locator('.legend').getByText('Training venues').waitFor()
  await g.close()
  await btn(p, 'History').click()
  await btn(p, 'Restore to draft').last().click()
  await p.getByText('Version restored to draft', { exact: true }).waitFor()
  assert.deepEqual(await guide(), live)
  await btn(p, 'Publish').click()
  await p.getByText('Published', { exact: true }).waitFor()
  assert.deepEqual(await guide(), old)
  const stale = await p.request.post('/api/docs/pajulahti/save', {
    headers: { 'X-Guide': 'staff' },
    data: { version: 1, draft: old.pajulahti },
  })
  assert.equal(stale.status(), 409)
  await btn(p, 'Map points').click()
  await btn(p, 'Add point').click()
  const art = await p.locator('.map-art').boundingBox()
  await p.mouse.click(art.x + art.width * 0.3, art.y + art.height * 0.17)
  await p.getByLabel('Place name FI', { exact: true }).fill('Koepiste')
  await p.getByLabel('Place name EN', { exact: true }).fill('Test point')
  const pin = await p.locator('.chosen').boundingBox()
  await p.mouse.move(pin.x + 12, pin.y + 12)
  await p.mouse.down()
  await p.mouse.move(pin.x + 36, pin.y + 25, { steps: 5 })
  await p.mouse.up()
  await btn(p, 'Save draft').click()
  await p.getByText('Draft saved', { exact: true }).waitFor()
  const draft = await (await p.request.get('/api/docs/pajulahti')).json()
  const last = draft.draft.places.at(-1)
  assert.equal(last.title.en, 'Test point')
  assert.ok(last.hidden && last.x > 0.31)
  await btn(p, 'Pages and cards').click()
  const editor = p.locator('.editor-body')
  await btn(editor, 'Add').first().click()
  await p.getByLabel('Page title FI', { exact: true }).fill('Vierasjoukkueiden ilmoittautumisohjeet')
  await p.getByLabel('Page title EN', { exact: true }).fill('Team registration')
  await btn(editor, 'Add').last().click()
  await p.getByLabel('Section heading FI', { exact: true }).fill('Saapuminen')
  await p.getByLabel('Section heading EN', { exact: true }).fill('Arrival')
  await btn(editor, 'Add').last().click()
  await p.getByLabel('Title FI', { exact: true }).fill('Avaa kartta')
  await p.getByLabel('Title EN', { exact: true }).fill('Go to reception')
  await p.getByLabel('Link type', { exact: false }).selectOption('place')
  await p.setViewportSize({ width: 320, height: 680 })
  await checkWidth(p)
  await p.setViewportSize({ width: 1440, height: 940 })
  await btn(p, 'Campus and menu').click()
  await p.getByLabel('Reception phone').fill('+358 44 775 5313')
  await btn(editor, 'Add').last().click()
  await p.getByLabel('Title FI', { exact: true }).fill('Joukkueet')
  await p.getByLabel('Title EN', { exact: true }).fill('Teams')
  await p.getByLabel('Link type', { exact: false }).selectOption('page')
  await p.getByLabel('Destination', { exact: false }).selectOption({ label: 'Team registration' })
  await btn(p, 'Publish').click()
  await p.getByText('Published', { exact: true }).waitFor()
  const teamGuest = await session(320, 680)
  await teamGuest.goto('/pajulahti')
  await link(teamGuest, 'Joukkueet').click()
  await teamGuest.getByRole('heading', { name: 'Vierasjoukkueiden ilmoittautumisohjeet' }).waitFor()
  await checkWidth(teamGuest)
  await btn(teamGuest, 'EN · English').click()
  await link(teamGuest, 'Go to reception').click()
  await teamGuest.getByRole('dialog', { name: 'Reception' }).waitFor()
  await teamGuest.close()
  await btn(p, 'Sign out').click()
  await btn(p, 'Sign in').waitFor()
  assert.equal((await p.request.get('/api/docs/pajulahti')).status(), 401)
  await p.close()
})
test('Existing shared guides show the style bar by default and accept only boolean visibility', () => {
  const old = seed('shared')
  delete old.showStyleBar
  assert.equal(validate('shared', old).showStyleBar, true)
  assert.throws(() => validate('shared', { ...old, showStyleBar: 'false' }), { name: 'ZodError' })
})
test('Staff preview and publish the style bar for the campus picker and both campuses', async () => {
  const p = await staffSession()
  const guest = await session(320, 640)
  await guest.goto('/?lang=en')
  await btn(guest, 'Classic').tap()
  await guest.locator('.selector[data-style="classic"]').waitFor()
  await p.getByRole('combobox', { name: 'Editing', exact: true }).selectOption('shared')
  await checkInstituteLogo(p.locator('.logo-edit img'), 'en')
  const toggle = p.getByRole('switch', { name: 'Show style bar' })
  assert.equal(await toggle.getAttribute('aria-checked'), 'true')
  await screen(p, 'staff-style-bar')
  await audit(p)
  await toggle.press('Space')
  assert.equal(await toggle.getAttribute('aria-checked'), 'false')
  await btn(p, 'Preview').click()
  const preview = p.frameLocator('iframe')
  await preview.locator('.campus-card').first().waitFor()
  assert.equal(await preview.locator('.style-banner').count(), 0)
  assert.equal((await guide()).shared.showStyleBar, true)
  await btn(p.getByRole('dialog'), 'Close').click()
  await btn(p, 'Publish').click()
  await p.getByText('Published', { exact: true }).waitFor()
  assert.equal((await guide()).shared.showStyleBar, false)
  for (const route of ['/', '/pajulahti', '/kisakallio']) {
    await guest.goto(route)
    await guest.locator('[data-style="classic"] .wordmark').waitFor()
    assert.equal(await guest.locator('.style-banner, .style-restore, .style-palette').count(), 0)
    await checkWidth(guest)
    if (route === '/pajulahti') await screen(guest, 'header-bar-hidden')
  }
  await p.reload()
  await p.getByRole('combobox', { name: 'Editing', exact: true }).selectOption('shared')
  assert.equal(await toggle.getAttribute('aria-checked'), 'false')
  await btn(p, 'FI · Suomi').click()
  await p.getByRole('switch', { name: 'Näytä ulkoasupalkki' }).click()
  await btn(p, 'Julkaise').click()
  await p.getByText('Julkaistu', { exact: true }).waitFor()
  await guest.reload()
  await guest.locator('.style-banner').waitFor()
  assert.equal(await btn(guest, 'Classic').getAttribute('aria-pressed'), 'true')
  await p.getByRole('combobox', { name: 'Muokattava sisältö', exact: true }).selectOption('kisakallio')
  await btn(p, 'Tervetuloa Kisakallioon').waitFor()
  await guest.close()
  await p.close()
})
test('Review Finnish changes, accept AI suggestions privately and preview Swedish on a phone', async (t) => {
  const before = await guide()
  const p = await staffSession()
  t.after(() => p.close())
  // Use the real staff state and a deterministic provider. No network credentials.
  await p.route(/\/api\/docs\/pajulahti\?translations=1$/, async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, json: { ...(await response.json()), ai: true } })
  })
  const requests = []
  await p.route('**/api/docs/pajulahti/translate', async (route) => {
    requests.push(route.request().postDataJSON())
    await route.fulfill({ json: { suggestions: [{ en: 'Our new welcome', sv: 'Vårt nya välkomnande' }] } })
  })
  await p.reload()
  await btn(p, 'Welcome to Pajulahti').click()
  const field = (code) => p.getByLabel('Page title ' + code, { exact: true })
  assert.equal(await field('SV').inputValue(), before.pajulahti.pages[0].title.sv)
  await field('FI').fill('Uusi tervetulotoivotus')
  await btn(p, 'Confirm EN').waitFor()
  await btn(p, 'Confirm SV').waitFor()
  await field('SV').fill('')
  await btn(p, 'Save draft').click()
  await p.getByText('Draft saved', { exact: true }).waitFor()
  await p.reload()
  await btn(p, 'Welcome to Pajulahti').waitFor()
  await btn(p, 'Translations').click()
  await p.getByText('Translation settings', { exact: true }).click()
  await p.getByLabel('Campus and facilities').fill('Fictional hostel for visiting teams')
  await p.getByRole('button', { name: /Add term/ }).click()
  for (const [lang, value] of [
    ['FI', 'tervetulotoivotus'],
    ['EN', 'welcome'],
    ['SV', 'välkomnande'],
  ])
    await p.getByLabel('Terminology 1 ' + lang).fill(value)
  await checkWidth(p)
  await p.getByText('Translation settings', { exact: true }).click()
  await p.getByLabel('Search copy', { exact: true }).fill('Uusi tervetulotoivotus')
  await screen(p, 'translations-before')
  const batch = btn(p, 'Draft with AI · 1')
  await batch.waitFor()
  await checkWidth(p)
  await batch.click()
  await btn(p, 'Use EN').waitFor()
  assert.equal(requests.length, 1)
  assert.deepEqual(requests[0].texts, ['Uusi tervetulotoivotus'])
  assert.deepEqual(requests[0].placements, [{ area: 'pages', field: 'title', headings: [] }])
  assert.equal(requests[0].profile.campus, 'Fictional hostel for visiting teams')
  assert.equal(requests[0].profile.terms[0].sv, 'välkomnande')
  const sv = p.locator('.translation-list [lang=sv]').first()
  assert.equal(await sv.inputValue(), '')
  await screen(p, 'translations-desktop')
  await p.setViewportSize({ width: 320, height: 760 })
  await checkWidth(p)
  await screen(p, 'translations-phone')
  await audit(p)
  await btn(p, 'Use EN').click()
  await btn(p, 'Use SV').click()
  assert.equal(await sv.inputValue(), 'Vårt nya välkomnande')
  await sv.fill('Hej från Pajulahti')
  const first = p.locator('.translation-list .tr-field').first()
  await first.getByText('Check · terminology').waitFor()
  assert.equal(await first.getByRole('button', { name: 'Approve for reuse' }).count(), 0)
  await sv.fill('Ett varmt välkomnande från Pajulahti')
  await first.getByRole('button', { name: 'Approve for reuse' }).click()
  await first.getByText('In translation memory').waitFor()
  await sv.fill('')
  await first.getByRole('button', { name: 'Use SV' }).click()
  assert.equal(await sv.inputValue(), 'Ett varmt välkomnande från Pajulahti')
  assert.equal(requests.length, 1)
  await btn(p, 'Preview').click()
  await btn(p.getByRole('dialog'), 'SV · Svenska').click()
  await p
    .frameLocator('iframe')
    .getByRole('heading', { name: 'Ett varmt välkomnande från Pajulahti', exact: true })
    .waitFor()
  await btn(p.getByRole('dialog'), 'Close').click()
  assert.deepEqual(await guide(), before)
  await btn(p, 'Publish').click()
  await p.getByText('Published', { exact: true }).waitFor()
  const live = await guide()
  assert.equal(live.pajulahti.translationProfile, undefined)
  assert.equal(live.pajulahti.translationMemory, undefined)
  assert.deepEqual(live.pajulahti.pages[0].title, {
    fi: 'Uusi tervetulotoivotus',
    en: 'Our new welcome',
    sv: 'Ett varmt välkomnande från Pajulahti',
  })
  assert.deepEqual(live.kisakallio, before.kisakallio)
  await btn(p, 'History').click()
  await btn(p, 'Restore to draft').nth(1).click()
  await p.getByText('Version restored to draft', { exact: true }).waitFor()
  await btn(p, 'Publish').click()
  await p.getByText('Published', { exact: true }).waitFor()
  assert.deepEqual(await guide(), before)
})
test('Keyboard and accessibility, both languages, narrow phones and desktop layouts', async () => {
  for (const w of [320, 390, 1366]) {
    const p = await session(w, w === 320 ? 640 : 844)
    await p.goto('/')
    await p.locator('.campus-card').first().waitFor()
    await p.evaluate(() => document.fonts.ready)
    await checkWidth(p)
    await screen(p, 'select' + w)
    if (w === 390) await audit(p)
    await p.keyboard.press('Tab')
    assert.ok(await p.locator('.skip').evaluate((i) => i === document.activeElement))
    await p.locator('.campus-card').first().focus()
    await p.keyboard.press('Enter')
    await link(p, 'Avaa kartta').waitFor()
    await checkWidth(p)
    await screen(p, 'home' + w)
    if (w === 390) await audit(p)
    await btn(p, 'Vaihda kampusta · Pajulahti').click()
    await p.locator('.campus-card').last().click()
    await p.getByText('Tervetuloa Kisakallioon').waitFor()
    for (const path of ['map', 'services', 'help', 'dining', 'arrival', 'wifi']) {
      await p.goto('/kisakallio/' + path + '?lang=en')
      await p.locator('#main').waitFor()
      await checkWidth(p)
      if (path === 'map') {
        await p.locator('.map-art').waitFor()
        await screen(p, 'map' + w)
        if (w === 1366) await audit(p)
        const previous = (await p.locator('.map-art').boundingBox()).width
        await btn(p, 'Zoom in').click()
        assert.ok((await p.locator('.map-art').boundingBox()).width > previous)
        await btn(p, 'Fit map').click()
        await btn(p, 'Map legend').click()
        await p.locator('.legend').waitFor()
      }
    }
    await p.close()
  }
})
