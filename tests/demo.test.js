import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { chromium } from 'playwright'
import { checkInstituteLogo } from './institute-logo.js'

const base = process.env.DEMO_BASE_PATH || '/3k-guests/'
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
test('The demo artifact contains only read-only guest screens and public assets', () => {
  const files = readdirSync('dist-demo', { recursive: true }).map((file) => file.replaceAll('\\', '/'))
  for (const file of files) {
    assert.doesNotMatch(
      file,
      /admin|preview|\.sqlite|\.env|uploads|\/map|images\/(pajulahti|kisakallio)\.svg/i,
    )
    if (file.endsWith('.js'))
      assert.doesNotMatch(readFileSync('dist-demo/' + file, 'utf8'), /\/api\/|\/admin|\/preview/)
    if (file.endsWith('.html'))
      assert.match(readFileSync('dist-demo/' + file, 'utf8'), /name="robots" content="noindex, nofollow"/)
  }
  for (const id of campuses) {
    const campus = guide[id]
    assert.ok(files.includes(id + '/oma-klubi/index.html'))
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

test('Campus photos agree across entry points and preserve dining and booking images', () => {
  for (const id of campuses) {
    const campus = guide[id]
    const pajulahti = id === 'pajulahti'
    const page = (key) => campus.pages.find((p) => p.id === key)
    const rows = (p, key) => page(p).sections.find((s) => s.id === key).items
    const card = (section, key) => rows('home', section).find((i) => i.id === key)
    const service = (key) => rows('services', 'all').find((i) => i.id === key)
    const media = (key) => campus.media.find((m) => m.id === key)
    for (const p of campus.pages) {
      for (const s of p.sections) {
        for (const item of s.items) {
          if (item.photo || item.backdrop) assert.ok(media(item.photo || item.backdrop), item.id)
        }
      }
    }
    for (const [link, target] of [
      ['wifi', 'wifi'],
      ['arrive', 'arrival'],
    ]) {
      const contact = rows('help', 'guide').find((i) => i.id === link)
      assert.equal(contact.photo, service(link).photo)
      assert.equal(contact.photo, page(target).photo)
    }
    assert.equal(card('tips', 'wifi').photo, 'wifi')
    assert.equal(card('club', 'join').photo, service('club').photo)
    assert.notEqual(service('feedback').photo, service('club').photo)
    const room = media(pajulahti ? '45' : '35')
    const tile = media(service('rooms').photo)
    assert.equal(tile.src, room.src)
    assert.ok(tile.y > room.y)
    assert.equal(room.y, 0.5)
    const food = pajulahti ? 'meal' : 'buffet'
    assert.equal(page('dining').photo, food)
    assert.equal(service('food').photo, food)
    for (const row of rows('home', 'today').filter((i) => i.times)) {
      assert.equal(row.photo, !pajulahti && row.id === 'cafe' ? 'coffee' : food)
    }
    for (const key of [food, 'coffee', 'guests']) {
      const { x, y, zoom } = media(key)
      assert.deepEqual([x, y, zoom], [0.5, 0.5, 1])
    }
  }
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

async function demoSite(t) {
  const app = express()
  app.use(base, express.static('dist-demo'))
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  return 'http://127.0.0.1:' + server.address().port + base
}

async function phone(t) {
  const site = await demoSite(t)
  const browser = await chromium.launch({ executablePath })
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
  return { page, site, errors }
}

test('Guest icons follow the first line of the label even when a status or description wraps', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-12-27T11:28:00Z'))
  const check = async (selector) => {
    await page.evaluate(() => document.fonts.ready)
    const offsets = await page.locator(selector).evaluateAll((rows) => {
      const center = (rect) => rect.top + rect.height / 2
      const firstLine = (element) => {
        const range = new Range()
        range.selectNodeContents(element)
        return center(range.getClientRects()[0])
      }
      return rows.map((row) => {
        const label = row.querySelector('.meal-label, b, .hours-label')
        const line = firstLine(label)
        const icon = row.querySelector(':scope > svg')
        const time = row.querySelector(':scope > b')
        return {
          text: label.textContent,
          icon: Math.abs(center(icon.getBoundingClientRect()) - line),
          time: time ? Math.abs(firstLine(time) - line) : 0,
          overflow: row.scrollWidth - row.clientWidth,
        }
      })
    })
    assert.ok(offsets.length, selector)
    for (const row of offsets) {
      assert.ok(
        row.icon <= 1.5 && row.time <= 1.5 && row.overflow <= 1,
        [page.url(), page.viewportSize().width, JSON.stringify(row)].join(' '),
      )
    }
  }
  const screens = [
    [320, 568],
    [360, 690],
    [390, 844],
    [1024, 768],
  ]
  for (const id of campuses) {
    for (const lang of ['fi', 'en', 'sv']) {
      for (const style of ['glass', 'classic']) {
        const query = '?lang=' + lang + '&ui=' + style
        await page.goto(site + id + '/dining/' + query)
        await page.locator('.dining-line .meal-status').waitFor()
        for (const [width, height] of screens) {
          await page.setViewportSize({ width, height })
          await check('.dining-line')
        }
        await page.setViewportSize({ width: 320, height: 640 })
        await page.addStyleTag({
          content: '.dining-line, .dining-line .meal-status { font-size: 18px !important }',
        })
        await check('.dining-line')
        await page.goto(site + id + '/' + query)
        await page.locator('.day-details summary').tap()
        await check('.day-agenda .dining-line, .day-list a, .activity-time')
      }
    }
  }
  assert.deepEqual(errors, [])
})

test('Campus wordmarks keep accessible names and fall back to text if unavailable', async (t) => {
  const { page, site } = await phone(t)
  await page.goto(site + '?lang=en')
  for (const id of campuses) {
    const name = guide[id].name.en
    const logo = page.getByRole('heading', { name, exact: true }).getByRole('img', { name })
    await logo.evaluate((img) => img.decode())
    assert.match(await logo.getAttribute('src'), new RegExp('/' + id + '-white-'))
  }
  await page.route('**/pajulahti-white-*.png', (route) => route.abort())
  await page.goto(site + 'pajulahti/?lang=en')
  await page.locator('.campus-title span').waitFor()
  assert.equal(await page.locator('.campus-title').textContent(), 'Pajulahti')
  await page.locator('.campus-title').tap()
  await page.locator('.campus-card').first().waitFor()
})

test(`Phone demos support direct links, switching, events, navigation and refresh under ${base}`, async (t) => {
  const { page, site, errors } = await phone(t)
  const weight = (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((el) => getComputedStyle(el).fontWeight)
  for (const id of campuses)
    for (const lang of ['fi', 'en', 'sv']) {
      const home = site + id + '/?lang=' + lang
      await page.goto(home)
      await page.locator('.home-page[data-style="glass"] .welcome').waitFor()
      await checkInstituteLogo(page.locator('.guest-tools .wordmark'), lang)
      const styles = page.getByRole('group', { name: { fi: 'Ulkoasu', en: 'Style', sv: 'Utseende' }[lang] })
      assert.equal(await styles.locator('.sample-badge').textContent(), 'Demo')
      assert.match(await page.title(), /^Demo · /)
      assert.equal(await styles.getByRole('button', { pressed: true }).innerText(), 'Glass')
      const palette = await page.locator('.guide').evaluate((el) => {
        const style = getComputedStyle(el)
        return ['--accent', '--wash', '--bright', '--deep'].map((key) => style.getPropertyValue(key).trim())
      })
      assert.deepEqual(palette, ['#00394d', '#e0f3f7', '#8ce2f7', '#052d42'])
      assert.equal(await page.locator('html').getAttribute('lang'), lang)
      const greeting = page.locator('.greeting')
      assert.equal(
        await greeting.innerText(),
        { fi: 'TERVETULOA!', en: 'WELCOME TO', sv: 'VÄLKOMMEN TILL' }[lang],
      )
      assert.equal(await greeting.evaluate((el) => getComputedStyle(el, '::after').content), 'none')
      assert.equal(await weight('.campus-title'), '700')
      const mark = page.locator('.campus-title .campus-wordmark')
      await mark.evaluate((img) => img.decode())
      assert.equal(await mark.getAttribute('alt'), guide[id].name[lang])
      assert.match(await mark.getAttribute('src'), new RegExp('/' + id + '-white-'))
      assert.equal(await weight('.dining-head h2'), '600')
      assert.equal(await weight('.stories-title h2'), '600')
      assert.equal(await weight('.story h3'), '600')
      const bodyStyle = await page
        .locator('#topic-tips .story p')
        .first()
        .evaluate((el) => {
          const style = getComputedStyle(el)
          return [style.fontWeight, style.color, style.fontSize]
        })
      assert.deepEqual(bodyStyle, ['450', 'rgb(255, 255, 255)', '16px'])
      const photoHeight = async (id) =>
        page
          .locator('#topic-' + id + ' .story > .photo')
          .evaluateAll((photos) => Math.min(...photos.map((photo) => photo.clientHeight)))
      assert.ok((await photoHeight('tips')) < (await photoHeight('activities')))
      assert.equal(
        await page.locator('h1').textContent(),
        guide[id].pages.find((p) => p.id === 'home').title[lang],
      )
      assert.equal(await page.locator('a[href*="/map"],a[href*="/admin"]').count(), 0)
      assert.equal(await page.locator('.languages button').count(), 3)
      assert.equal(await page.locator('a[href*="/oma-klubi/"]').count(), 3)
      assert.equal(
        await page.locator('#topic-club .story-link').getAttribute('href'),
        base + id + '/oma-klubi/?lang=' + lang,
      )
      for (const selector of ['#topic-nearby [data-card="bus"]', '#topic-feedback [data-card="report"]']) {
        const story = page.locator(selector)
        const icon = await story.locator('.story-icon').boundingBox()
        const title = await story.locator('.glass-caption h3').boundingBox()
        assert.ok(icon.y + icon.height <= title.y, 'Icon stays on the photo above the caption')
      }
      await page.locator('.stay-rows a[href*="/wifi/"]').waitFor()
      await page
        .locator('.shortcuts')
        .getByRole('link', { name: { fi: 'Tapahtumat', en: 'Events', sv: 'Evenemang' }[lang] })
        .tap()
      const finnishEvents = id === 'pajulahti' ? 5 : 1
      const expectedBadges = lang === 'fi' ? [] : Array(finnishEvents).fill('FI')
      if (lang === 'sv') expectedBadges.push(...(id === 'pajulahti' ? ['EN'] : ['EN', 'EN']))
      assert.deepEqual(await page.locator('#topic-events .link-language').allTextContents(), expectedBadges)
      const menuURL =
        'https://www.kolmekampusta.fi/' +
        (lang === 'fi' ? 'fi' : 'en') +
        '/meista/tilat/ravintola-' +
        (id === 'pajulahti' ? 'iso-kukkanen/pajulahden' : 'sport/kisakallion') +
        '-ruokalista'
      const dayMenu = page.locator('.dining-actions .book-buttons a')
      assert.equal(await dayMenu.getAttribute('href'), menuURL)
      assert.deepEqual(await dayMenu.locator('.link-language').allTextContents(), lang === 'sv' ? ['EN'] : [])
      if (lang === 'sv') assert.match(await dayMenu.getAttribute('aria-description'), /på engelska/)
      const dates = page.locator('#topic-events .event-date')
      await dates.first().waitFor()
      assert.equal(await dates.count(), id === 'pajulahti' ? 5 : 2)
      const description = page.locator('#topic-events article p').first()
      const accessibleDate = description.locator('.sr-only')
      assert.match(await accessibleDate.textContent(), /202[67]/)
      assert.equal((await accessibleDate.boundingBox()).width, 1)
      assert.equal((await description.textContent()).match(/202[67]/g).length, 1)
      assert.match(await dates.first().innerText(), /202[67]/)
      assert.equal(await dates.first().locator('strong').innerText(), id === 'pajulahti' ? '23–28' : '22–24')
      assert.equal(await weight('#topic-events .event-date strong'), '500')
      await page.locator('#topic-events .show-stories').tap()
      assert.equal(await weight('dialog[open] .event-date strong'), '500')
      await page.keyboard.press('Escape')
      assert.equal(page.url(), home + '#events')
      await page.goBack()
      await page.waitForURL(home)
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
      const bus =
        id === 'pajulahti'
          ? 'https://www.lsl.fi/' + (lang === 'fi' ? '' : 'in-english/')
          : 'https://www.matkahuolto.fi/' + (lang === 'fi' ? '' : lang)
      assert.equal(await rows.last().getAttribute('href'), bus)
      assert.equal(await page.locator('a[href*="/map/"]').count(), 0)
      await page.goBack()
      await page.locator('.welcome').waitFor()
      await open(pageUrl('dining'))
      await page.locator('.week-panel').waitFor()
      assert.equal(page.url(), pageUrl('dining'))
      assert.equal(await weight('.page-banner h1'), '600')
      assert.equal(await weight('.week-panel summary'), '600')
      await page.reload()
      await page.locator('.week-panel').waitFor()
      const menu = page.getByRole('link', {
        name: { fi: 'Katso ruokalista', en: 'View menu', sv: 'Visa menyn' }[lang],
        exact: true,
      })
      const y = await menu.boundingBox()
      assert.equal(await menu.getAttribute('href'), menuURL)
      assert.ok(y.y + y.height < (await page.locator('.tabs').boundingBox()).y)
      assert.equal(
        await page.locator('.meal-status').innerText(),
        { fi: 'Avoinna', en: 'Open now', sv: 'Öppet nu' }[lang],
      )
      const currentMeal = page.locator('.dining-line:has(.meal-status.is-open)')
      assert.deepEqual(
        await currentMeal
          .locator('.meal-status')
          .evaluate((el) => [
            getComputedStyle(el).backgroundColor,
            getComputedStyle(el, '::before').backgroundColor,
            getComputedStyle(el).fontWeight,
          ]),
        ['rgba(0, 0, 0, 0)', 'rgb(104, 239, 199)', '500'],
      )
      await page.getByText(guide.shared.ui.week[lang]).tap()
      await page
        .locator('details.week-panel[open]')
        .getByText({ fi: 'Aamiainen', en: 'Breakfast', sv: 'Frukost' }[lang], { exact: true })
        .waitFor()
      await page.goBack()
      await page.locator('.welcome').waitFor()
      await page.locator('.welcome a[href*="/services/"], .shortcuts a[href*="/services/"]').tap()
      assert.equal(page.url(), pageUrl('services'))
      assert.equal(await weight('.directory .tile-name strong'), '600')
      const wifi = page.locator('.directory [data-result="wifi"] img')
      assert.equal(await wifi.getAttribute('src'), base + 'images/sv-wifi.webp')
      await page.reload()
      await page.getByRole('searchbox').waitFor()
      const search = page.getByRole('searchbox', { name: guide.shared.ui.guideSearch[lang] })
      await page
        .locator('.suggestions')
        .getByRole('button', { name: { fi: 'Pysäköinti', en: 'Parking', sv: 'Parkering' }[lang] })
        .tap()
      await page.locator('.guide-result[data-result="tips/parking"]').waitFor()
      await search.fill('')
      await open(home + '#events')
      const links = page.locator('#topic-events a:is([href*="/fi/tapahtumat/"],[href*="/en/events/"])')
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
  await page.clock.setFixedTime(new Date('2026-12-21T04:00:00Z'))
  await page.reload()
  await page.locator('.dining-line .meal-status').waitFor()
  assert.equal(await page.locator('.meal-status').innerText(), 'Nästa')
  assert.equal(await page.locator('.dining-line .is-open').count(), 0)
  assert.deepEqual(errors, [])
})

test('Glass defaults and explicit style choices survive navigation, language and campus changes', async (t) => {
  const { page, site, errors } = await phone(t)
  async function checkGlassText() {
    const labels = await page
      .locator('.dining-actions summary, .dining-actions a, .activity-time, .show-stories, .story-link, .tab')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const style = getComputedStyle(node)
          return { label: node.className, color: style.color, shadow: style.textShadow }
        }),
      )
    assert.ok(labels.some(({ label }) => label === 'activity-time'))
    for (const { label, color, shadow } of labels) {
      assert.equal(color, 'rgb(255, 255, 255)', label)
      assert.equal(shadow, 'none', label)
    }
  }
  await page.goto(site + '?lang=fi')
  await page.locator('.selector[data-style="glass"] .campus-card').first().tap()
  await page.locator('[data-style="glass"] #topic-nearby .glass-caption').first().waitFor()
  await checkGlassText()
  const choice = (name) => page.locator('.style-banner').getByRole('button', { name })
  await choice('Classic').tap()
  await page.waitForURL(site + 'pajulahti/?lang=fi&ui=classic')
  assert.equal(await choice('Classic').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.glass-caption').count(), 0)
  const story = page.locator('[data-card="bus"]')
  const icon = await story.locator('.story-icon').boundingBox()
  const title = await story.locator('h3').boundingBox()
  assert.ok(
    icon.x + icon.width <= title.x && icon.y < title.y + title.height && title.y < icon.y + icon.height,
  )
  await page.locator('.shortcuts a[href*="/services/"]').tap()
  await page.locator('[data-style="classic"] .directory').waitFor()
  assert.equal(await page.locator('.style-banner').count(), 0)
  await page.locator('.languages [lang="sv"]').tap()
  await page.locator('.campus-switch').tap()
  await page.locator('.campus-card[href*="/kisakallio/"]').tap()
  await page.waitForURL(site + 'kisakallio/?lang=sv&ui=classic')
  await page.reload()
  await page.locator('.home-page[data-style="classic"]').waitFor()
  await choice('Glass').tap()
  await page.waitForURL(site + 'kisakallio/?lang=sv&ui=glass')
  await page.reload()
  await page.locator('[data-style="glass"] #topic-feedback .glass-caption').first().waitFor()
  await checkGlassText()
  await page.goBack()
  await page.locator('[data-style="classic"] .directory').waitFor()
  await page.goto(site + 'kisakallio/?lang=sv')
  await page.locator('[data-style="glass"] .welcome').waitFor()
  assert.deepEqual(errors, [])
})

test('The style bar ignores old dismissals and keeps the selected style across visits and campuses', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.addInitScript(() => localStorage.setItem('guide.styleBannerDismissed', 'true'))
  const banner = page.locator('.style-banner')
  const choice = (name) => banner.getByRole('button', { name, exact: true })
  const checkBar = async (style) => {
    await page.locator('[data-style="' + style + '"] .style-banner').waitFor()
    assert.equal(await banner.getByRole('button').count(), 2)
    assert.equal(
      await banner.locator('[aria-pressed="true"]').innerText(),
      style === 'glass' ? 'Glass' : 'Classic',
    )
    assert.equal(await page.locator('.style-palette, .style-dismiss, .style-restore').count(), 0)
  }
  await page.goto(site + '?lang=sv')
  await checkBar('glass')
  await page.evaluate(() => document.fonts.ready)
  assert.equal((await banner.boundingBox()).height, 44)
  await choice('Classic').press('Enter')
  await checkBar('classic')
  await page.locator('.campus-card').first().tap()
  await page.locator('.languages [lang="fi"]').tap()
  await page.locator('.campus-title').tap()
  await checkBar('classic')
  await page.locator('.campus-card').last().tap()
  await page.waitForURL(site + 'kisakallio/?lang=fi&ui=classic')
  await page.reload()
  await checkBar('classic')

  // Opening a link with an explicit style leaves the guest's choice intact.
  await page.goto(site + 'pajulahti/?lang=sv&ui=glass')
  await checkBar('glass')
  await page.goto(site + 'kisakallio/services/?lang=en')
  await page.locator('[data-style="classic"] .directory').waitFor()
  assert.equal(await banner.count(), 0)
  assert.ok(await page.locator('.page-banner .sample-badge').isVisible())
  await page.locator('.tabs a').first().tap()
  await checkBar('classic')
  await choice('Glass').tap()
  await page.goto(site + '?lang=fi')
  await checkBar('glass')
  assert.deepEqual(errors, [])
})

test('Mobile headers fit the full logo, search and language controls without a palette', async (t) => {
  const { page, site, errors } = await phone(t)
  const checkHeader = async (label) => {
    const header = page.locator('.guest-tools, .select-top')
    await checkInstituteLogo(header.locator('.wordmark'), await page.locator('html').getAttribute('lang'))
    assert.equal(await header.locator('.style-picker, .style-palette, .lucide-palette').count(), 0)
    assert.equal(await header.locator('.languages button').count(), 3)
    for (const width of [430, 390, 375, 360, 320]) {
      await page.setViewportSize({ width, height: 640 })
      const fits = await header.evaluate((header) => {
        const bounds = header.getBoundingClientRect()
        const logo = header.querySelector('.wordmark')
        const image = logo.getBoundingClientRect()
        const naturalRatio = logo.naturalWidth / logo.naturalHeight
        const fullLogo =
          getComputedStyle(logo).objectFit === 'contain' ||
          Math.abs(image.width / image.height - naturalRatio) < 0.05
        if (!fullLogo || image.width < 100 || Math.abs(image.left - bounds.left) > 1) return false
        const buttons = [...header.querySelectorAll('button, a, .select-top > img')]
        let edge = bounds.left
        return buttons.every((button) => {
          const box = button.getBoundingClientRect()
          const fits =
            box.left >= edge - 0.1 &&
            box.right <= bounds.right + 0.1 &&
            box.top >= bounds.top &&
            box.bottom <= bounds.bottom + 0.1 &&
            (button.tagName === 'IMG' || (box.width >= 44 && box.height >= 44))
          edge = box.right
          return fits
        })
      })
      assert.ok(fits, label + ' at ' + width + 'px')
    }
    if (process.env.CAPTURE) {
      mkdirSync('tmp', { recursive: true })
      await page.screenshot({ path: 'tmp/header-' + label + '.png' })
    }
  }
  await page.goto(site + '?lang=fi')
  await checkHeader('picker')
  await page.locator('.campus-card').first().tap()
  await checkHeader('glass')
  await page.locator('.style-banner').getByRole('button', { name: 'Classic' }).tap()
  await page.locator('.home-page[data-style="classic"]').waitFor()
  await page.locator('.languages [lang="sv"]').tap()
  await page.locator('.guest-content').evaluate((el) => (el.scrollTop = 500))
  await page.locator('.guest-head.scrolled').waitFor()
  await checkHeader('classic')
  await page.locator('.contents-link').tap()
  await page.locator('.directory').waitFor()
  await page.locator('.languages [lang="en"]').tap()
  await checkHeader('services')
  assert.equal(await page.locator('.style-banner').count(), 0)
  assert.deepEqual(errors, [])
})

test('When browser storage is blocked, the guide still supports style selection', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage unavailable', 'SecurityError')
      },
    })
  })
  await page.goto(site + 'pajulahti/?lang=en')
  await page.locator('[data-style="glass"] .style-banner').waitFor()
  await page.getByRole('button', { name: 'Classic', exact: true }).tap()
  await page.locator('.campus-title').tap()
  await page.locator('.campus-card').last().tap()
  await page.locator('.home-page[data-style="classic"] .style-banner').waitFor()
  assert.deepEqual(errors, [])
})

test('Compact Glass controls and meal labels fit without clipping in each language', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.clock.setFixedTime(new Date('2026-12-26T12:31:00Z'))
  for (const id of campuses) {
    for (const lang of ['fi', 'en', 'sv']) {
      await page.goto(site + id + '/?lang=' + lang)
      const status = page.locator('.meal-preview .meal-status')
      await status.waitFor()
      await page.evaluate(() => document.fonts.ready)
      const label = await status.evaluate((node) => {
        const style = getComputedStyle(node)
        return [style.color, style.fontWeight, style.fontSize, style.textShadow, style.backgroundColor]
      })
      assert.deepEqual(label, ['rgb(255, 255, 255)', '500', '14px', 'none', 'rgba(0, 0, 0, 0)'])
      const meal = await page.locator('.meal-preview').boundingBox()
      assert.ok(meal.y + meal.height <= (await page.locator('.tabs').boundingBox()).y, id + ' ' + lang)
      const small = await page
        .locator(
          '.style-banner button, .languages button, .shortcuts a, .tabs a, .dining-actions summary, .stories-title button',
        )
        .evaluateAll((buttons) =>
          buttons.filter((el) => el.offsetHeight < 44 || el.offsetWidth < 44).map((el) => el.outerHTML),
        )
      assert.deepEqual(small, [])
      await page.locator('.contents-link').tap()
      await page.locator('.directory .tiles').waitFor()
      const fits = await page.locator('.directory .tiles').evaluate(
        (grid) =>
          [...grid.children].every((tile) => {
            const box = tile.getBoundingClientRect()
            return box.width <= grid.clientWidth && box.left >= 0 && box.right <= innerWidth
          }) && grid.scrollWidth <= grid.clientWidth,
      )
      assert.ok(fits, id + ' ' + lang + ' service grid')
    }
  }
  assert.deepEqual(errors, [])
})

test('Today keeps the next meal above the bottom bar and both controls tappable on compact phones', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const screens = [
    [390, 844],
    [390, 844, 47, 34], // Top and bottom safe areas in a full-screen viewport
    [375, 812, 44, 34],
    [375, 667],
    [360, 640],
    [320, 640],
    [320, 568],
  ]
  for (const [id, time] of [
    ['pajulahti', '2026-12-27T20:45:00Z'], // Tomorrow's breakfast and a multi-line event
    ['kisakallio', '2026-12-27T20:45:00Z'],
    ['pajulahti', '2026-12-23T09:00:00Z'], // Schedule change above the meal
  ]) {
    await page.clock.setFixedTime(new Date(time))
    for (const style of ['glass', 'classic']) {
      for (const lang of ['fi', 'en', 'sv']) {
        await page.goto(site + id + '/?lang=' + lang + '&ui=' + style)
        await page.locator('.meal-preview').waitFor()
        await page.evaluate(() => document.fonts.ready)
        for (const [width, height, top = 0, bottom = 0] of screens) {
          await page.setViewportSize({ width, height })
          const label = [id, time, style, lang, width, height, top, bottom].join(' ')
          const result = await page.evaluate(({ top, bottom }) => {
            const style = document.querySelector('.guide').style
            style.setProperty('--top', top + 'px')
            style.setProperty('--safe', bottom + 'px')
            const bar = document.querySelector('.tabs').getBoundingClientRect()
            const meal = document.querySelector('.meal-preview').getBoundingClientRect()
            const row = document.querySelector('.dining-actions')
            if (innerHeight === 568) row.scrollIntoView({ block: 'nearest', behavior: 'instant' })
            // A regular Playwright tap would auto-scroll, masking a bottom bar interception.
            const hits = [...row.querySelectorAll('summary, .book-buttons a')].map((button) => {
              const { x, width, bottom } = button.getBoundingClientRect()
              return button.contains(document.elementFromPoint(x + width / 2, bottom - 1))
            })
            return { mealVisible: meal.bottom <= bar.top, hits }
          }, { top, bottom })
          assert.deepEqual(result, { mealVisible: true, hits: [true, true] }, label)
        }
        await page.locator('.day-details summary').tap()
        await page.locator('.day-details[open] .day-agenda').waitFor()
      }
    }
  }
  assert.deepEqual(errors, [])
})

test('Carousel dots keep full touch targets and stay on screen on both campuses', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const id of campuses) {
    for (const style of ['glass', 'classic']) {
      await page.goto(site + id + '/?lang=sv&ui=' + style)
      const activities = page.locator('#topic-activities .story-dots')
      await activities.waitFor()
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 640 })
        const fits = await page.locator('.story-dots button').evaluateAll((buttons) =>
          buttons.every((button) => {
            const { width, height, left, right } = button.getBoundingClientRect()
            return width >= 44 && height >= 44 && left >= 0 && right <= innerWidth
          }),
        )
        assert.ok(fits, [id, style, width].join(' '))
      }
      await activities.locator('button').last().tap()
      await activities.locator('button:last-child[aria-current]').waitFor()
    }
  }
  assert.deepEqual(errors, [])
})

test('Bottom bar keeps four readable links and opens the right membership view on both campuses', async (t) => {
  const { page, site, errors } = await phone(t)
  const labels = {
    fi: ['Etusivu', 'Saapuminen', 'Yhteystiedot', 'Klubi'],
    en: ['Home', 'Getting here', 'Contact', 'Club'],
    sv: ['Hem', 'Hitta hit', 'Kontakt', 'Klubb'],
  }
  const barFits = () =>
    page.locator('.tabs > div').evaluate(async (bar) => {
      await document.fonts.ready
      return (
        bar.scrollWidth <= bar.clientWidth &&
        Array.from(bar.children).every((link) => {
          const label = document.createRange()
          label.selectNodeContents(link.lastChild)
          const text = label.getBoundingClientRect()
          const bounds = link.getBoundingClientRect()
          return (
            label.getClientRects().length === 1 &&
            text.left >= bounds.left + 4 &&
            text.right <= bounds.right - 4
          )
        })
      )
    })
  await page.setViewportSize({ width: 320, height: 640 })
  for (const id of campuses) {
    for (const [lang, names] of Object.entries(labels)) {
      const campus = site + id + '/'
      const suffix = '?lang=' + lang
      await page.goto(campus + 'services/' + suffix)
      const tabs = page.locator('.tabs a')
      await tabs.first().waitFor()
      assert.deepEqual(await tabs.allTextContents(), names)
      assert.deepEqual(await tabs.evaluateAll((links) => links.map((link) => link.href)), [
        campus + suffix,
        campus + 'arrival/' + suffix,
        campus + 'help/' + suffix,
        campus + 'oma-klubi/' + suffix,
      ])
      const website =
        'https://www.kolmekampusta.fi/' + (lang === 'fi' ? 'fi/kampukset/' + id : 'en/' + id + '-campus')
      const external = page.locator('a[href="' + website + '"]')
      assert.equal(await external.count(), 1)
      assert.deepEqual(
        await external.locator('.link-language').allTextContents(),
        lang === 'sv' ? ['EN'] : [],
      )
      assert.ok(await external.locator(':scope > svg').isVisible())
      const websiteTitle = await external.innerText()
      assert.match(websiteTitle, /verkkosivut|website|webbplats/i)
      assert.ok(await barFits(), lang + ' bottom bar on services')
      await tabs.nth(1).tap()
      await page.waitForURL(campus + 'arrival/' + suffix)
      assert.ok(await barFits(), lang + ' bottom bar with arrival active')
      await tabs.nth(2).tap()
      await page.waitForURL(campus + 'help/' + suffix)
      assert.equal(await external.innerText(), websiteTitle)
      assert.ok(await barFits(), lang + ' bottom bar with contact active')
      await page.locator('.page-banner .circle').tap()
      await page.waitForURL(campus + 'arrival/' + suffix)
      await page.goBack()
      await page.getByRole('searchbox').waitFor()
      await tabs.last().tap()
      await page.locator('.club-pass').waitFor()
      assert.equal(await page.locator('.club-benefits-heading span').textContent(), guide[id].name[lang])
      assert.equal(page.url(), campus + 'oma-klubi/' + suffix)
      assert.equal(await tabs.last().getAttribute('aria-current'), 'page')
      assert.ok(await barFits(), lang + ' bottom bar with membership active')
      await tabs.first().tap()
      await page.waitForURL(campus + suffix)
      assert.equal(await tabs.first().getAttribute('aria-current'), 'page')
      assert.ok(await barFits(), lang + ' bottom bar with Home active')
      const surface = page.locator('.guest-content')
      for (const button of [tabs.first(), page.locator('.guest-head .logo')]) {
        await surface.evaluate((el) => (el.scrollTop = 500))
        await button.tap()
        await page.locator('.guest-head:not(.scrolled)').waitFor()
        assert.equal(await surface.evaluate((el) => el.scrollTop), 0)
      }
      await page.goBack()
      await page.locator('.club-pass').waitFor()
    }
  }
  assert.deepEqual(errors, [])
})

test('The weekly schedule aligns weekdays, exception dates and hours across meals in both styles', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.clock.setFixedTime(new Date('2026-12-26T08:18:00Z'))
  for (const id of campuses) {
    for (const lang of ['fi', 'en', 'sv']) {
      for (const style of ['glass', 'classic']) {
        await page.goto(site + id + '/dining/?lang=' + lang + '&ui=' + style)
        const panel = page.locator('.week-panel')
        await panel.waitFor()
        assert.equal(await panel.locator('summary .exception-label').count(), 0)
        await panel.locator('summary').tap()
        await page.locator('[data-style="' + style + '"] .week-panel[open]').waitFor()
        const current = panel.locator('.week-period[aria-current="date"]')
        assert.deepEqual(
          await current.locator('.week-flags').allTextContents(),
          Array(4).fill(guide.shared.ui.today[lang]),
        )
        assert.equal(await current.locator('time[datetime="2026-12-26"]').count(), 4)
        assert.deepEqual(
          await current.locator('strong').allTextContents(),
          await page.locator('.dining-list .dining-line > b').allTextContents(),
        )
        const exceptions = panel.locator('.week-exception .exception-label')
        assert.deepEqual(
          await exceptions.allTextContents(),
          Array(id === 'pajulahti' ? 3 : 0).fill({ fi: 'Poikkeus', en: 'Exception', sv: 'Avvikelse' }[lang]),
        )
        await page.evaluate(() => document.fonts.ready)
        for (const width of [320, 375, 390, 768]) {
          await page.setViewportSize({ width, height: 844 })
          const aligned = await page.locator('.week-panel').evaluate((panel) => {
            const rows = [...panel.querySelectorAll('.week-period')]
            const textRects = (element) => {
              const range = new Range()
              range.selectNodeContents(element)
              return Array.from(range.getClientRects())
            }
            const days = rows.map((row) => textRects(row.querySelector('.hours-label')))
            const hours = rows.map((row) => textRects(row.querySelector('strong')))
            const uniform = (xs) => Math.max(...xs) - Math.min(...xs) <= 1
            return (
              rows.length > 1 &&
              [...days, ...hours].every((rects) => rects.every((rect) => rect.top === rects[0].top)) &&
              uniform(days.map(([box]) => box.left)) &&
              uniform(hours.map((rects) => rects.at(-1).right)) &&
              panel.scrollWidth <= panel.clientWidth
            )
          })
          assert.ok(aligned, [id, lang, style, width].join(' '))
        }
      }
    }
  }
  assert.deepEqual(errors, [])
})

test('Dining shows one collapsed warning and marks each meal affected today in Helsinki', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.clock.setFixedTime(new Date('2026-12-22T22:15:00Z'))
  await page.goto(site + 'pajulahti/dining/?lang=fi')
  const panel = page.locator('.week-panel')
  const toggle = panel.locator('summary')
  const alert = toggle.locator('.exception-label')
  assert.equal(await alert.innerText(), 'Poikkeus tänään')
  await toggle.press('Enter')
  assert.equal(await alert.isVisible(), false)
  const changed = panel.locator('.week-exception[aria-current="date"]')
  assert.equal(await changed.locator('time[datetime="2026-12-23"]').count(), 2)
  assert.deepEqual(await changed.locator('strong').allTextContents(), ['Ei aamiaista', 'Fannissa'])
  assert.equal(await panel.locator('.week-exception:not([aria-current])').count(), 1)
  await page.evaluate(() => document.fonts.ready)
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 640 })
    assert.ok(
      await panel
        .locator('.week-period')
        .evaluateAll((rows) => rows.every((row) => row.scrollWidth <= row.clientWidth + 1)),
      'Meal times must fit next to dates at ' + width + 'px',
    )
  }
  await page.locator('.languages [lang="en"]').tap()
  assert.match(await changed.first().innerText(), /Today[\s\S]*Exception[\s\S]*No breakfast/)
  await page.goto(site + 'pajulahti/dining/?lang=en&ui=classic')
  await toggle.press('Enter')
  await page.locator('[data-style="classic"] .week-panel[open]').waitFor()
  await page.locator('.languages [lang="sv"]').tap()
  assert.match(await changed.first().innerText(), /I dag[\s\S]*Avvikelse[\s\S]*Ingen frukost/)
  await toggle.press('Space')
  assert.equal(await alert.innerText(), 'Avvikelse i dag')
  assert.ok(await alert.isVisible())
  assert.deepEqual(errors, [])
})

test('Opening hours share left labels and right times in the agenda, cards, activity list and search', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.clock.setFixedTime(new Date('2026-12-26T08:18:00Z'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const checkRows = async (selector, min) => {
    const edges = await page.locator(selector).evaluateAll((rows) =>
      rows.map((row) => {
        const label = row.querySelector('.hours-label, .meal-label')
        const value = row.querySelector('.hours-value') || row.querySelector('b')
        const range = new Range()
        range.selectNodeContents(value)
        const box = range.getBoundingClientRect()
        return {
          left: label.getBoundingClientRect().left,
          right: box.right,
          fits:
            row.scrollWidth <= row.clientWidth + 1 &&
            box.height <= parseFloat(getComputedStyle(value).lineHeight) + 1,
        }
      }),
    )
    assert.ok(edges.length >= min, selector)
    for (const { left, right, fits } of edges) {
      assert.ok(
        fits && Math.abs(left - edges[0].left) <= 1 && Math.abs(right - edges[0].right) <= 1,
        [page.url(), selector, page.viewportSize().width, JSON.stringify(edges)].join(' '),
      )
    }
  }
  for (const id of campuses) {
    const card = id === 'pajulahti' ? 'swim' : 'winter'
    for (const lang of ['fi', 'en', 'sv']) {
      for (const style of ['glass', 'classic']) {
        const query = '?lang=' + lang + '&ui=' + style
        await page.goto(site + id + '/' + query)
        await page.locator('.day-details summary').tap()
        await page.evaluate(() => document.fonts.ready)
        const gym = page.locator('#topic-activities [data-card="gym"]')
        assert.doesNotMatch(await gym.innerText(), /klo 7–21/)
        if (id === 'pajulahti') {
          assert.equal(await gym.locator('dd:first-of-type .hours-value').count(), 1)
          assert.equal(await gym.locator('dd:last-of-type .hours-value').count(), 0)
        }
        const slide = page.locator('#topic-activities .story-dots [data-slide="' + card + '"]')
        await slide.tap()
        await page.locator('#topic-activities [data-slide="' + card + '"][aria-current]').waitFor()
        const panel = page.locator('[data-card="' + card + '"] .activity-week')
        const toggle = panel.locator('summary')
        assert.equal(await panel.getAttribute('open'), null)
        assert.equal(
          await toggle.locator('b').innerText(),
          { fi: 'Viikon aukioloajat', en: 'Weekly opening hours', sv: 'Veckans öppettider' }[lang],
        )
        assert.match(await toggle.locator('small').innerText(), /21.*27.*2026/)
        await toggle.tap()
        await panel.locator('li[aria-current="date"]').waitFor()
        assert.deepEqual(
          await panel.locator('time').evaluateAll((nodes) => nodes.map((n) => n.dateTime)),
          Array.from({ length: 7 }, (_, i) => '2026-12-' + (21 + i)),
        )
        const today = panel.locator('li[aria-current="date"]')
        assert.equal(await today.locator('time').getAttribute('datetime'), '2026-12-26')
        assert.ok((await today.innerText()).includes(guide.shared.ui.today[lang]))
        if (id === 'pajulahti') {
          const exceptions = panel.locator('.is-exception')
          assert.equal(await exceptions.count(), 2)
          assert.deepEqual(
            await exceptions.locator('time').evaluateAll((nodes) => nodes.map((n) => n.dateTime)),
            ['2026-12-21', '2026-12-22'],
          )
          assert.equal(
            await exceptions.first().locator('.exception-label').innerText(),
            { fi: 'Poikkeus', en: 'Exception', sv: 'Avvikelse' }[lang],
          )
          assert.match(await exceptions.first().innerText(), /vuosihuollon|maintenance|underhåll/)
        } else {
          assert.equal(await panel.locator('.is-exception').count(), 0)
          assert.match(await today.innerText(), /sauna lämmin|heated sauna|varm bastu/i)
          assert.match(
            await panel.locator('li').first().innerText(),
            /pukuhuoneet|changing rooms|omklädningsrum/i,
          )
        }
        for (const width of [320, 390, 768]) {
          await page.setViewportSize({ width, height: 844 })
          await checkRows('.day-agenda .dining-line, .day-list .hours-row', 7)
          await checkRows('[data-card="' + card + '"] .hours-row:has(.hours-value)', 3)
          assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        }
        await toggle.tap()
        await panel.locator('li').first().waitFor({ state: 'hidden' })
        await page.setViewportSize({ width: 320, height: 640 })
        await page.locator('#topic-activities .show-stories').tap()
        await checkRows('.story-list .hours-row:has(.hours-value)', 3)
        await page.goto(site + id + '/services/' + query)
        await page.getByRole('searchbox').fill('gym hours')
        const result = page.locator('[data-result="activities/gym"] .hours-row')
        await result.waitFor()
        assert.ok(await result.locator('.hours-note').isVisible())
        assert.ok(
          await result.evaluate((row) => {
            const value = row.querySelector('.hours-value')
            return Math.abs(value.getBoundingClientRect().right - row.getBoundingClientRect().right) <= 1
          }),
        )
      }
    }
  }
  assert.deepEqual(errors, [])
})

test('An activity exception can be today, including across New Year, language and style switches', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.setViewportSize({ width: 320, height: 620 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // It is already Thursday, 31 December in Helsinki.
  await page.clock.setFixedTime(new Date('2026-12-30T22:30:00Z'))
  await page.goto(site + 'pajulahti/?lang=fi')
  const section = page.locator('#topic-activities')
  const panel = section.locator('[data-card="saunas"] .activity-week')
  const toggle = panel.locator('summary')
  assert.equal(await toggle.locator('.exception-label').innerText(), 'Poikkeus tänään')
  await toggle.press('Enter')
  const current = panel.locator('li[aria-current="date"].is-exception')
  assert.equal(await current.locator('time').getAttribute('datetime'), '2026-12-31')
  assert.equal(await current.locator('.hours-value').innerText(), '19.00–00.00')
  assert.equal(await panel.locator('time').first().getAttribute('datetime'), '2026-12-28')
  assert.equal(await panel.locator('time').last().getAttribute('datetime'), '2027-01-03')
  await page.locator('.languages [lang="en"]').tap()
  assert.equal(await current.locator('.hours-value').innerText(), '19:00–00:00')
  assert.match(await current.innerText(), /Today[\s\S]*Exception/)
  await page.locator('.style-banner').getByRole('button', { name: 'Classic' }).tap()
  await page.locator('[data-style="classic"] .activity-week[open]').waitFor()
  await page.locator('.languages [lang="sv"]').tap()
  assert.match(await current.innerText(), /I dag[\s\S]*Avvikelse/)
  await toggle.press('Space')
  assert.equal(await panel.getAttribute('open'), null)
  assert.equal(await toggle.locator('.exception-label').innerText(), 'Avvikelse i dag')
  await toggle.tap()
  await section.locator('[data-slide="gym"]').tap()
  await section.locator('[data-slide="gym"][aria-current]').waitFor()
  assert.equal(await section.locator('.activity-week[open]').count(), 0)
  const gym = section.locator('[data-card="gym"]')
  await gym.locator('.activity-week summary').tap()
  assert.equal(await gym.locator('dd:first-of-type .activity-days li').count(), 7)
  assert.equal(await gym.locator('dd:last-of-type .activity-week').count(), 0)
  assert.equal(
    await section.locator('[data-card="lake"] .activity-week, [data-card="ice"] .activity-week').count(),
    0,
  )
  assert.deepEqual(errors, [])
})

test('Compact home, arrival, Today and the dated week work in all guest languages', async (t) => {
  const { page, site, errors } = await phone(t)
  const diningLabels = {
    fi: 'Kysy ruokailusta ravintolasta',
    en: 'Ask the restaurant about meals',
    sv: 'Fråga restaurangen om måltider',
  }
  await page.clock.setFixedTime(new Date('2026-12-25T08:00:00Z'))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const id of campuses) {
    for (const lang of ['fi', 'en', 'sv']) {
      const home = site + id + '/?lang=' + lang
      const save = async (name) => {
        if (!process.env.CAPTURE) return
        mkdirSync('tmp', { recursive: true })
        await page.screenshot({ path: 'tmp/' + id + '-' + lang + '-' + name + '.png' })
      }
      await page.setViewportSize({ width: 320, height: 568 })
      await page.goto(home)
      const meal = page.locator('.meal-preview')
      await meal.waitFor()
      await page.evaluate(() => document.fonts.ready)
      const box = await meal.boundingBox()
      await save('compact')
      assert.ok(box.y + box.height <= (await page.locator('.tabs').boundingBox()).y, id + ' ' + lang)
      const highlight = page.locator('.day-highlight')
      const target = id === 'pajulahti' ? '#events/christmas' : '#activities/gym'
      assert.ok((await highlight.getAttribute('href')).endsWith(target))
      await page.setViewportSize({ width: 390, height: 844 })
      await save('today')
      await highlight.tap()
      await page.waitForURL(home + target)
      await page.goBack()
      await meal.tap()
      await page.locator('.week-panel summary').click()
      assert.match(await page.locator('.week-panel summary small').innerText(), /21.*27.*2026/)
      if (id === 'pajulahti') {
        assert.equal(await page.locator('.week-exception time[datetime="2026-12-23"]').count(), 2)
      }
      const diningHelp = page.locator('.dining-help')
      assert.equal(await diningHelp.innerText(), diningLabels[lang])
      assert.equal(
        await diningHelp.getAttribute('href'),
        id === 'pajulahti' ? 'tel:+358447755370' : 'tel:+358505296514',
      )
      await page.locator('.week-panel summary').evaluate((el) => el.scrollIntoView({ block: 'start' }))
      await page.locator('.guest-head.scrolled').waitFor()
      await save('week')
      await page.locator('.contents-link').tap()
      const tile = page.locator('.directory [data-result="arrive"]')
      assert.match(await tile.innerText(), /pysäköinti|parking|parkera/i)
      await page.setViewportSize({ width: 320, height: 568 })
      await save('services')
      await tile.tap()
      await page.locator('.rows .tile').first().waitFor()
      await save('arrival')
    }
  }
  assert.deepEqual(errors, [])
})

test('English and Swedish gym cards keep the time and action with the right venue on compact phones', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.setViewportSize({ width: 320, height: 568 })
  const gym = page.locator('#topic-activities [data-card="gym"]')
  for (const id of campuses) {
    for (const lang of ['en', 'sv']) {
      await page.goto(site + id + '/?lang=' + lang + '#activities/gym')
      await gym.waitFor()
      const time = lang === 'en' ? '07:00–21:00' : '07.00–21.00'
      const action = gym.locator('.story-link')
      assert.equal((await gym.innerText()).split(time).length, 2)
      if (id === 'pajulahti') {
        assert.deepEqual(
          await gym.locator('dt').allTextContents(),
          lang === 'en'
            ? ['Combat Arena gym', 'Main building gym']
            : ['Gymmet i Kamppailuareena', 'Gymmet i huvudbyggnaden'],
        )
        assert.ok((await gym.locator('dd').first().innerText()).includes(time))
        assert.match(await gym.locator('dd').last().innerText(), /separate ticket|Separat biljett/)
        assert.match(await action.getAttribute('href'), /en\/tuote\/main-building-gym-single-visit\//)
        assert.deepEqual(
          await action.locator('.link-language').allTextContents(),
          lang === 'sv' ? ['EN'] : [],
        )
      } else {
        assert.match(await gym.locator('.activity-time').innerText(), /group bookings|gruppbokningar/)
        assert.match(await action.getAttribute('href'), /^tel:/)
      }
      assert.ok(
        await gym.evaluate(async (el) => {
          await document.fonts.ready
          return el.scrollWidth <= el.clientWidth + 1
        }),
      )
    }
  }
  assert.deepEqual(errors, [])
})

test('The daily overview and service search share campus hours and open the correct activity', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const id of campuses) {
    for (const lang of ['fi', 'en', 'sv']) {
      const home = site + id + '/?lang=' + lang
      const p = id === 'pajulahti'
      const card = p ? 'swim' : 'winter'
      const day = p ? '2026-12-22' : '2026-12-26'
      await page.clock.setFixedTime(new Date(day + 'T09:30:00Z'))
      await page.goto(home)
      const details = page.locator('.day-details')
      const toggle = details.locator('summary')
      await toggle.waitFor()
      assert.equal(
        await toggle.innerText(),
        { fi: 'Näytä koko päivä', en: 'Today’s schedule', sv: 'Dagens schema' }[lang],
      )
      assert.equal(await details.locator('.day-list a:visible').count(), 0)
      if (p)
        assert.match(
          await page.locator('.meal-note.is-exception b').innerText(),
          /Ei päivällistä|No dinner|Ingen middag/,
        )
      await toggle.tap()
      assert.equal(
        await toggle.innerText(),
        { fi: 'Näytä vähemmän', en: 'Hide schedule', sv: 'Dölj schemat' }[lang],
      )
      const link = details.locator('a[href$="#activities/' + card + '"]')
      await link.waitFor()
      const text = await link.locator('small').innerText()
      assert.match(text, p ? /vuosihuollon|maintenance|underhåll/ : /14[.:]00–15[.:]30/)
      assert.equal(await details.locator('.day-reception[href^="tel:"]').count(), 1)
      assert.equal(await details.locator('a[href*="#events/"]').count(), 0)
      await link.tap()
      await page.waitForURL(home + '#activities/' + card)
      await page.locator('#topic-activities [aria-current="true"][data-slide="' + card + '"]').waitFor()
      await page.goBack()
      await details.locator('.day-agenda').waitFor()
      await toggle.tap()
      assert.equal(await details.getAttribute('open'), null)
      await page.goto(site + id + '/services/?lang=' + lang)
      await page.getByRole('searchbox').fill(p ? 'uimahalli' : 'avanto')
      const result = page.locator('[data-result="activities/' + card + '"]')
      assert.ok((await result.locator('small').innerText()).includes(text))
    }
  }
  await page.setViewportSize({ width: 320, height: 640 })
  await page.clock.setFixedTime(new Date('2026-12-22T09:30:00Z'))
  for (const lang of ['fi', 'en', 'sv']) {
    await page.goto(site + 'pajulahti/dining/?lang=' + lang)
    const active = page.locator('.dining-line:has(.meal-status.is-open)')
    await active.waitFor()
    await page.evaluate(() => document.fonts.ready)
    const rect = await active.boundingBox()
    assert.ok(rect.y + rect.height <= (await page.locator('.tabs').boundingBox()).y)
  }
  await page.clock.setFixedTime(new Date('2026-12-23T09:30:00Z'))
  await page.goto(site + 'pajulahti/?lang=fi')
  await page.locator('.day-details summary').tap()
  await page.locator('.day-details a[href$="#events/christmas"]').waitFor()
  assert.deepEqual(errors, [])
})

test('Service searches, Back and direct entry work on both campuses in all languages', async (t) => {
  const { page, site, errors } = await phone(t)
  const field = page.getByRole('searchbox')
  const result = (id) => page.locator('[data-result="' + id + '"]')
  const back = page.locator('.page-banner .circle')
  for (const id of campuses)
    for (const lang of ['fi', 'en', 'sv']) {
      const home = site + id + '/?lang=' + lang
      const here = (p) => site + id + '/' + p + '/?lang=' + lang
      await page.goto(home)
      await page.locator('.contents-link').tap()
      await field.waitFor()
      assert.ok(await field.evaluate((e) => document.activeElement === e))
      for (const word of ['wifi', 'Wi-Fi', 'wi fi', 'Wi‑Fi']) {
        await field.fill(word)
        await result('wifi').waitFor()
        assert.equal(await page.locator('.guide-result').count(), 1)
      }
      const breakfast = { fi: 'aamiainen', en: 'breakfast', sv: 'frukost' }[lang]
      await field.fill(breakfast)
      await result('food').waitFor()
      assert.equal((await result('food').locator('.hours-label').innerText()).toLowerCase(), breakfast)
      assert.match(
        await result('food').locator('.hours-value').innerText(),
        { fi: /^7\./, en: /^07:/, sv: /^07\./ }[lang],
      )
      await result('food').tap()
      await page.waitForURL(here('dining'))
      await back.tap()
      await page.waitForURL(here('services'))
      assert.equal(await field.inputValue(), breakfast)
      await page.locator('[data-result="food"]:focus').waitFor()
      await field.fill({ fi: 'jäsen', en: 'membership', sv: 'medlem' }[lang])
      await result('club').waitFor()
      assert.equal(new URL(await result('club').getAttribute('href'), site).href, here('oma-klubi'))
      await field.fill('parkering')
      const parking = result('tips/parking')
      await parking.tap()
      await page.waitForURL(home + '#tips/parking')
      await page.goBack()
      await page.waitForURL(here('services'))
      assert.equal(await field.inputValue(), 'parkering')
      await page.locator('[data-result="tips/parking"]:focus').waitFor()
      if (lang === 'sv') {
        await field.fill('zzzz')
        await page.getByText('Inga träffar').waitFor()
        await page.getByRole('button', { name: 'Rensa sökningen' }).tap()
        assert.equal(await field.inputValue(), '')
        await page.getByRole('button', { name: 'Bastu', exact: true }).tap()
        assert.ok((await page.locator('.guide-result').count()) > 0)
      }
      await page.goto(here('arrival'))
      await back.tap()
      await page.waitForURL(home)
    }
  assert.deepEqual(errors, [])
})

test('Narrow phones show the full Wi-Fi answer and link stay searches to the visible times', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.setViewportSize({ width: 320, height: 568 })
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00Z'))
  const field = page.getByRole('searchbox')
  const first = page.locator('.guide-result').first()
  for (const id of campuses) {
    for (const [lang, checkout, password, club, hours] of [
      ['fi', 'uloskirjautuminen', 'wifi salasana', 'jäsenedut', 'kuntosalin aukioloajat'],
      ['en', 'check-out', 'wifi password', 'member benefits', 'gym hours'],
      ['sv', 'utcheckning', 'wifi-lösenord', 'klubb', 'gymtider'],
    ]) {
      await page.goto(site + id + '/services/?lang=' + lang)
      await field.fill(club)
      assert.equal(await first.getAttribute('data-result'), 'club')
      for (const [word, target] of [
        [password, 'wifi'],
        [hours, 'activities/gym'],
      ]) {
        await field.fill(word)
        assert.equal(await first.getAttribute('data-result'), target)
        assert.ok(
          await first.locator('small').evaluate(async (el) => {
            await document.fonts.ready
            return el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1
          }),
        )
      }
      await field.fill({ fi: 'sisäänkirjautuminen', en: 'check-in', sv: 'incheckning' }[lang])
      assert.equal(await first.getAttribute('data-result'), 'stay/in')
      if (id === 'pajulahti') {
        const change = page.locator('[data-result="tips/change"] small')
        assert.ok(await change.evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
      }
      await field.fill(checkout)
      assert.equal(await first.getAttribute('data-result'), 'stay/out')
      const time = lang === 'en' ? '12:00' : '12.00'
      assert.ok((await first.innerText()).includes(time))
      await first.tap()
      await page.waitForURL(site + id + '/?lang=' + lang + '#stay')
      const row = page.locator('.stay-times').getByText(time, { exact: true })
      await row.waitFor()
      const box = await row.boundingBox()
      const header = await page.locator('.guest-head').boundingBox()
      assert.ok((await page.locator('.campus-title').boundingBox()).y >= header.height - 1)
      assert.ok(box.y >= header.height)
      assert.ok(box.y + box.height <= (await page.locator('.tabs').boundingBox()).y)
      await page.goBack()
      await page.locator('[data-result="stay/out"]:focus').waitFor()
      assert.equal(await field.inputValue(), checkout)
    }
  }
  assert.deepEqual(errors, [])
})

test('Show all lists match the visible carousels, open activities and keep official event links', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const dialog = page.getByRole('dialog')
  const rows = dialog.getByRole('listitem')
  for (const id of campuses) {
    for (const [lang, label] of Object.entries({ fi: 'Näytä kaikki', en: 'Show all', sv: 'Visa alla' })) {
      const home = site + id + '/?lang=' + lang
      await page.setViewportSize(lang === 'sv' ? { width: 320, height: 568 } : { width: 390, height: 844 })
      const capture = async (name) => {
        if (!process.env.CAPTURE) return
        mkdirSync('tmp', { recursive: true })
        await page.screenshot({
          path: 'tmp/' + id + '-' + lang + '-' + name + '.png',
          animations: 'disabled',
        })
      }
      for (const topic of ['activities', 'events']) {
        await page.goto(home + '#' + topic)
        const section = page.locator('#topic-' + topic)
        const show = section.getByRole('button', { name: new RegExp('^' + label) })
        await show.waitFor()
        await page.evaluate(() => document.fonts.ready)
        assert.equal(await page.locator('.show-stories').count(), 2)
        await capture(topic + '-carousel')
        await show.tap()
        await dialog.waitFor()
        assert.deepEqual(
          await rows.locator('b').allTextContents(),
          await section.locator('article h3').allTextContents(),
        )
        assert.ok(
          await dialog.evaluate(
            (el) => el.scrollWidth <= el.clientWidth && el.querySelector('ul').scrollWidth <= el.clientWidth,
          ),
        )
        await capture(topic + '-list')
        if (topic === 'activities') {
          const activities = guide[id].pages.find((p) => p.id === 'home').sections.find((s) => s.id === topic)
          const gym = activities.items.find((i) => i.id === 'gym')
          await section.locator('[data-card="gym"] .story-symbol svg').waitFor({ state: 'attached' })
          const gymRow = rows.filter({ hasText: gym.title[lang] })
          assert.equal(await gymRow.locator('.list-icon').count(), 1)
          assert.equal(await gymRow.locator('img').count(), 0)
          assert.match(
            await rows
              .locator('small')
              .allTextContents()
              .then((a) => a.join(' ')),
            /07[.:]00|7\.00/,
          )
          await rows.last().getByRole('button').tap()
          await dialog.waitFor({ state: 'hidden' })
          const last = section.locator('.story-dots button').last()
          await section.locator('.story-dots button:last-child[aria-current]').waitFor()
          assert.ok((await section.locator('article').last().boundingBox()).x < 36)
          await show.tap()
          await dialog.getByRole('button', { name: guide.shared.ui.close[lang], exact: true }).tap()
          assert.equal(await last.getAttribute('aria-current'), 'true')
          await section.locator('.story-rail').press('ArrowRight')
          await section.locator('.story-dots button:first-child[aria-current]').waitFor()
        } else {
          const urls = (locator) => locator.evaluateAll((links) => links.map((a) => a.href))
          assert.deepEqual(await urls(dialog.locator('a')), await urls(section.locator('article a')))
          assert.deepEqual(
            await dialog.locator('.link-language').allTextContents(),
            await section.locator('article .link-language').allTextContents(),
          )
          assert.deepEqual(
            await rows.locator('small').allTextContents(),
            await section.locator('article p').evaluateAll((ps) => ps.map((p) => p.lastChild.textContent)),
          )
          assert.equal(await dialog.locator('.event-date').count(), (await rows.count()) - 1)
          await page.keyboard.press('Escape')
          await dialog.waitFor({ state: 'hidden' })
          assert.ok(await show.evaluate((el) => document.activeElement === el))
        }
      }
    }
  }
  await page.goto(site + 'kisakallio/?lang=fi')
  await page.locator('a[href$="#events"]').first().tap()
  await page.locator('#topic-events .show-stories').tap()
  await dialog.waitFor()
  await page.goBack()
  await dialog.waitFor({ state: 'hidden' })
  await page.clock.setFixedTime(new Date('2027-01-03T09:00:00Z'))
  await page.goto(site + 'pajulahti/?lang=fi#events')
  await page.locator('#topic-events .show-stories').tap()
  await dialog.waitFor()
  assert.equal(await rows.count(), 4)
  await page.keyboard.press('Escape')
  await page.clock.setFixedTime(new Date('2027-04-04T09:00:00Z'))
  await page.goto(site + 'kisakallio/?lang=en#events')
  await page.locator('#topic-events article').waitFor()
  assert.equal(await page.locator('#topic-events .show-stories').count(), 0)
  assert.deepEqual(errors, [])
})

test('Switching languages retains the selected event and resets the scroll on other pages', async (t) => {
  const { page, site, errors } = await phone(t)
  const switchTo = async (lang) => {
    await page.locator('.languages button[lang="' + lang + '"]').tap()
    await page.locator('html[lang="' + lang + '"]').waitFor()
    await page.evaluate(() => document.fonts.ready)
  }
  for (const [id, width, height] of [
    ['pajulahti', 390, 844],
    ['kisakallio', 320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    const start = site + id + '/?lang=sv'
    await page.goto(start)
    await page.getByRole('link', { name: 'Evenemang', exact: true }).tap()
    const active = id === 'pajulahti' ? 'aqua' : 'conference'
    const dot = page.locator('#topic-events button[data-slide="' + active + '"]')
    await dot.tap()
    await page.locator('#topic-events button[data-slide="' + active + '"][aria-current]').waitFor()
    for (const lang of ['en', 'fi', 'sv', 'fi']) {
      await switchTo(lang)
      const title = await page.locator('#topic-events h2').boundingBox()
      assert.ok(title.y > 45 && title.y < 150, lang + ' events at ' + title.y)
      assert.equal(await dot.getAttribute('aria-current'), 'true')
      const box = await page.locator('#topic-events [data-card="' + active + '"]').boundingBox()
      assert.ok(box.x >= 0 && box.x < 35, lang + ' selected slide at ' + box.x)
    }
    await page.locator('.contents-link').tap()
    await page.locator('[data-result="food"]').tap()
    await page.locator('.week-panel').waitFor()
    await switchTo('sv')
    const button = await page.getByRole('link', { name: 'Visa menyn', exact: true }).boundingBox()
    const header = await page.locator('.guest-head').boundingBox()
    const tabs = await page.locator('.tabs').boundingBox()
    assert.ok(button.y >= header.height && button.y + button.height <= tabs.y, 'Menu at ' + button.y)
    assert.equal(await page.locator('.guest-content').evaluate((el) => el.scrollTop), 0)
  }
  assert.deepEqual(errors, [])
})

test('Klubi demo button returns directly to the member card after signing out', async (t) => {
  const { page, site, errors } = await phone(t)
  const button = (name) => page.getByRole('button', { name, exact: true })
  await page.setViewportSize({ width: 320, height: 640 })
  for (const id of campuses) {
    for (const [lang, signOut, tryDemo] of [
      ['fi', 'Kirjaudu ulos', 'Kokeile demoa'],
      ['en', 'Sign out', 'Try the demo'],
      ['sv', 'Logga ut', 'Prova demon'],
    ]) {
      const url = site + id + '/oma-klubi/?lang=' + lang
      await page.goto(url)
      await button(signOut).tap()
      await button(tryDemo).waitFor()
      await page.reload()
      await button(tryDemo).tap()
      await page.locator('.club-pass-button:focus').getByText('Elin Lind').waitFor()
      assert.equal(page.url(), url)
      assert.equal(await page.getByRole('dialog').count(), 0)
      assert.equal(await button(tryDemo).count(), 0)
      await page.reload()
      await page.locator('.club-pass').waitFor()
    }
  }
  assert.deepEqual(errors, [])
})

test('Oma Klubi works in Finnish and English and keeps coupons when switching languages', async (t) => {
  const { page, site, errors } = await phone(t)
  const dialog = page.getByRole('dialog')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const choose = (lang) => page.locator('.languages button[lang="' + lang + '"]').tap()
  for (const id of campuses) {
    const pajulahti = id === 'pajulahti'
    const url = site + id + '/oma-klubi/?lang='
    await page.goto(url + 'fi')
    await page.locator('[data-design="hybrid"] .club-pass').waitFor()
    await page.getByText('Omat edut').waitFor()
    await page.getByText(pajulahti ? 'Fatbike 3 tunniksi' : 'Padel kahdelle').waitFor()
    const history = page.locator('.coupon-history')
    assert.equal(await history.count(), 0)
    await page.locator('.club-pass-button').tap()
    await dialog.getByText('Oma jäsenkortti').waitFor()
    await button('Sulje').tap()
    await page.locator('.club-pass-button:focus').waitFor()
    await page.locator('.club-progress').tap()
    await dialog.getByText('Hiihtoloma').waitFor()
    await button('Sulje').tap()
    const first = page.locator('.club-list button').first()
    await first.tap()
    await dialog.getByText('15 % alennusta yhdestä ateriasta').waitFor()
    await dialog.getByText('Näytä kuponki myyjälle').waitFor()
    assert.ok(await button('Käytä demokuponki').isDisabled())
    await dialog.getByRole('checkbox', { name: /Olen myyjä/ }).check()
    await button('Peruuta').tap()
    assert.equal(await history.count(), 0)
    await first.tap()
    assert.ok(await button('Käytä demokuponki').isDisabled())
    await dialog.getByRole('checkbox').check()
    await button('Käytä demokuponki').tap()
    await dialog.getByText('Kuponki käytetty').waitFor()
    const recorded = '2026-12-21T09:00:00.000Z'
    assert.equal(await dialog.locator('time').getAttribute('datetime'), recorded)
    assert.match(await dialog.locator('time').innerText(), /21\.12\.2026.*11\.00/)
    await button('Valmis').tap()
    await history.getByRole('heading', { name: 'Käytetyt kupongit' }).waitFor()
    assert.equal(await history.locator('time').getAttribute('datetime'), recorded)
    assert.equal(await page.locator('.club-list button').count(), 1)
    await button('Kirjaudu ulos').tap()
    assert.equal(await history.count(), 0)
    await button('Kokeile demoa').tap()
    await history.getByText('Käytetyt kupongit').waitFor()
    await choose('en')
    await page.waitForURL(url + 'en')
    await page.locator('[data-design="hybrid"] .club-pass').waitFor()
    await history.getByText('Used coupons').waitFor()
    await page.reload()
    await page.getByText('My benefits').waitFor()
    await history.getByRole('button', { name: /15% off one meal/ }).tap()
    await dialog.getByText('Coupon already used').waitFor()
    assert.equal(await dialog.locator('time').getAttribute('datetime'), recorded)
    assert.match(await dialog.locator('time').innerText(), /21\/12\/2026.*11:00/)
    assert.equal(await dialog.getByRole('checkbox').count(), 0)
    assert.equal(await button('Use demo coupon').count(), 0)
    await button('Close').tap()
    await page.locator('.club-list button').last().tap()
    await dialog.getByText(pajulahti ? '3-hour fatbike hire' : 'Padel for two').waitFor()
    await dialog.getByRole('button', { name: 'Use demo coupon' }).waitFor()
    await button('Close').tap()
    await page.locator('.club-booking').tap()
    await dialog.getByText(/fictional booking/).waitFor()
    assert.ok((await dialog.getByRole('link').getAttribute('href')).endsWith('/arrival/?lang=en'))
    await button('Close').tap()
    const images = await page.locator('.club-row img').evaluateAll((els) => els.map((el) => el.src))
    assert.equal(images.length, 2)
    assert.ok(images.every((src) => src.endsWith('.webp')))
    assert.equal(
      await page.locator('.club-official').getAttribute('href'),
      'https://www.kolmekampusta.fi/fi/vapaa-aika/kanta-asiakkuus',
    )
    await button('Sign out').tap()
    await button('Sign in with email').tap()
    await dialog.getByText('Simulated email').waitFor()
    await button('Open demo link').tap()
    await history.getByText('Used coupons').waitFor()
    await choose('sv')
    await page.waitForURL(url + 'sv')
    await history.getByText('Använda kuponger').waitFor()
  }
  await choose('fi')
  await button('Palauta demo').tap()
  await page.locator('.club-list button').first().getByText('−15 %').waitFor()
  await page.locator('.campus-switch').tap()
  await page.locator('.campus-card').first().tap()
  await page.waitForURL(site + 'pajulahti/oma-klubi/?lang=fi')
  await page.getByText('Fatbike 3 tunniksi').waitFor()
  assert.equal(await page.locator('.coupon-history').count(), 0)
  assert.deepEqual(errors, [])
})

test('Oma Klubi preserves old and new receipt times across a browser restart and shares resets', async (t) => {
  const site = await demoSite(t)
  const profile = await mkdtemp(join(tmpdir(), 'oma-klubi-test-'))
  let browser
  t.after(async () => {
    await browser?.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  })
  async function launch() {
    browser = await chromium.launchPersistentContext(profile, {
      executablePath,
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    return browser.pages()[0]
  }
  const link = site + 'pajulahti/oma-klubi/?lang=fi'
  const first = await launch()
  const oldTime = '2026-12-20T08:13:59.000Z'
  const newTime = '2026-12-21T09:00:21.000Z'
  await first.clock.setFixedTime(new Date(newTime))
  await first.goto(site)
  await first.evaluate((time) => {
    sessionStorage.setItem(
      'guestbook.oma-klubi.demo.v1',
      JSON.stringify({ signedIn: true, used: { 'pajulahti/meal': Date.parse(time) } }),
    )
  }, oldTime)
  await first.goto(link)
  const times = (page) => page.locator('.coupon-history time').evaluateAll((els) => els.map((e) => e.dateTime))
  await first.locator('.coupon-history time').waitFor()
  assert.deepEqual(await times(first), [oldTime])
  await first.locator('.club-list button').tap()
  await first.getByRole('checkbox', { name: /Olen myyjä/ }).check()
  await first.getByRole('button', { name: 'Käytä demokuponki' }).tap()
  await first.getByText('Kuponki käytetty', { exact: true }).waitFor()
  await browser.close()

  const reopened = await launch()
  await reopened.goto(link)
  await reopened.locator('.coupon-history time').first().waitFor()
  assert.deepEqual(await times(reopened), [newTime, oldTime])
  assert.equal(await reopened.locator('.club-list button').count(), 0)
  await reopened.locator('.coupon-history button').first().tap()
  await reopened.getByText('Kuponki on jo käytetty').waitFor()
  assert.equal(await reopened.getByRole('dialog').locator('time').getAttribute('datetime'), newTime)
  await reopened.getByRole('button', { name: 'Valmis' }).tap()

  const other = await browser.newPage()
  await other.goto(site + 'kisakallio/oma-klubi/?lang=fi')
  await other.getByText('Padel kahdelle').waitFor()
  assert.deepEqual(await times(other), [])
  await other.getByRole('button', { name: 'Palauta demo' }).tap()
  await reopened.locator('.club-list button').first().waitFor()
  assert.deepEqual(await times(reopened), [])
  await reopened.reload()
  await reopened.getByText('Fatbike 3 tunniksi').waitFor()
  assert.equal(await reopened.locator('.club-list button').count(), 2)
})

test('Oma Klubi warns when persistent storage is blocked and keeps the receipt in this tab', async (t) => {
  const { page, site } = await phone(t)
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage blocked', 'SecurityError')
      },
    })
  })
  await page.goto(site + 'pajulahti/oma-klubi/?lang=fi')
  await page.locator('.club-list button').first().tap()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Käytä demokuponki' }).tap()
  await page.getByRole('button', { name: 'Valmis' }).tap()
  await page.getByRole('alert').filter({ hasText: 'Kuponkihistoriaa ei voitu' }).waitFor()
  await page.reload()
  assert.equal(await page.locator('.coupon-history time').getAttribute('datetime'), '2026-12-21T09:00:00.000Z')
})

test('Oma Klubi keeps earlier coupons spent without assigning a false redemption time', async (t) => {
  const { page, site, errors } = await phone(t)
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'guestbook.oma-klubi.demo.v1',
      JSON.stringify({
        signedIn: true,
        used: ['pajulahti/meal', 'kisakallio/padel'],
      }),
    )
  })
  await page.goto(site + 'pajulahti/oma-klubi/?lang=fi')
  const history = page.locator('.coupon-history')
  await history.getByText('Käyttöaika ei tiedossa', { exact: false }).waitFor()
  assert.equal(await history.locator('li').count(), 1)
  await history.getByRole('button').tap()
  const receipt = page.getByRole('dialog')
  await receipt.getByText('Kuponki on jo käytetty').waitFor()
  assert.equal(await receipt.locator('time, input').count(), 0)
  await receipt.getByRole('button', { name: 'Valmis' }).tap()
  await page.clock.setFixedTime(new Date('2027-06-20T21:34:12Z'))
  await page.locator('.club-list button').tap()
  await receipt.getByRole('checkbox').check()
  await receipt.getByRole('button', { name: 'Käytä demokuponki' }).tap()
  assert.match(await receipt.locator('time').innerText(), /21\.6\.2027.*00\.34/)
  assert.equal(await receipt.locator('time').getAttribute('datetime'), '2027-06-20T21:34:12.000Z')
  await receipt.getByRole('button', { name: 'Valmis' }).tap()
  assert.equal(await history.locator('li').count(), 2)
  await history.locator('li').first().getByText('Fatbike 3 tunniksi').waitFor()
  assert.deepEqual(errors, [])
})

test('Oma Klubi simulates membership within one tab, with separate campus benefits and no remote actions', async (t) => {
  const { page, site, errors } = await phone(t)
  const button = (name) => page.getByRole('button', { name })
  const dialog = page.getByRole('dialog')
  for (const id of campuses) {
    const url = site + id + '/oma-klubi/?lang=sv'
    await page.goto(site + id + '/?lang=sv')
    await page.getByRole('link', { name: 'Oma Klubi', exact: true }).tap()
    await page.waitForURL(url)
    await page.getByText('Demo med fiktiva medlemsuppgifter').waitFor()
    await page.getByText(id === 'pajulahti' ? 'Fatbike i 3 timmar' : 'Padel för två').waitFor()
    await page.locator('.club-pass-button').tap()
    await dialog.getByText('Elin Lind').waitFor()
    const numberSize = async (el) =>
      el.locator('.pass-info b').evaluate((b) => parseFloat(getComputedStyle(b).fontSize))
    assert.ok((await numberSize(dialog)) > (await numberSize(page.locator('.club-pass-button'))))
    await page.keyboard.press('Escape')
    await page.locator('.club-pass-button:focus').waitFor()
    await page.locator('.club-progress').tap()
    await dialog.getByText('720 €').waitFor()
    await button('Stäng').tap()
    await page.locator('.club-progress:focus').waitFor()
    await page.locator('.club-booking').tap()
    await dialog.getByText(/fiktiv bokning/).waitFor()
    await button('Stäng').tap()
    const firstOffer = page.locator('.club-list button').first()
    const history = page.locator('.coupon-history')
    await firstOffer.getByText('−15 %').waitFor()
    await button(/Måltid för en/).tap()
    await dialog.getByText('15 % på en måltid').waitFor()
    await dialog.getByRole('checkbox').check()
    await page.keyboard.press('Escape')
    assert.equal(await history.count(), 0)
    await firstOffer.tap()
    assert.ok(await button('Använd demokupong').isDisabled())
    await dialog.getByRole('checkbox').check()
    await button('Använd demokupong').tap()
    await button('Klar').tap()
    await history.locator('button:focus').waitFor()
    await page.keyboard.press('Shift+Tab')
    assert.ok(await firstOffer.evaluate((e) => e === document.activeElement))
    await page.reload()
    await history.getByRole('button').tap()
    await dialog.getByText('Kupongen är redan använd').waitFor()
    await button('Stäng').tap()
    await button('Logga ut').tap()
    await page.reload()
    await button('Logga in med e-post').tap()
    await dialog.getByText('Simulerat mejl').waitFor()
    assert.equal(await page.locator('input').count(), 0)
    await button('Öppna demolänken').tap()
    await history.getByText('Använda kuponger').waitFor()
    await page.clock.setFixedTime(new Date('2026-12-21T10:27:00Z'))
    await firstOffer.tap()
    await dialog.getByRole('checkbox').check()
    await button('Använd demokupong').tap()
    await button('Klar').tap()
    const dates = await history.locator('time').evaluateAll((times) => times.map((el) => el.dateTime))
    assert.deepEqual(dates, ['2026-12-21T10:27:00.000Z', '2026-12-21T09:00:00.000Z'])
    assert.equal(await page.locator('.club-list button').count(), 0)
    await page.clock.setFixedTime(new Date('2026-12-21T09:00:00Z'))
  }
  await button('Återställ demo').tap()
  assert.equal(await page.locator('.coupon-history').count(), 0)
  await button('FI · Suomi').tap()
  await page.waitForURL(site + 'kisakallio/oma-klubi/?lang=fi')
  await page.locator('.club-pass-button').getByText('Elin Lind').waitFor()
  await page.getByText('Omat edut').waitFor()
  await page.clock.setFixedTime(new Date('2026-12-21T21:15:00Z'))
  for (const [lang, heading, time] of [
    ['fi', 'Aamiainen huomenna', 'Alkaa klo 7.00'],
    ['en', 'Breakfast tomorrow', 'Opens at 07:00'],
    ['sv', 'Frukost i morgon', 'Öppnar kl. 07.00'],
  ]) {
    await page.goto(site + 'kisakallio/?lang=' + lang)
    await page.getByText(heading).waitFor()
    await page.getByText(time).waitFor()
  }
  assert.deepEqual(errors, [])
})
