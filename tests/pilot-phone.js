// Run with the pilot assets and a disposable GUIDE_TEST_POSTGRES. Each campus
// gets a fresh database and each role gets its own mobile browser context.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { URI } from 'otpauth'
import { freshPostgres } from './guide-fixture.js'
import { pilotPublish } from './pilot-publish.js'
import { provisionStaff } from '../postgres/staff.js'
import { staffFactor } from '../postgres/mfa.js'
import { runOutbox } from '../postgres/outbox.js'
import { readStays } from '../surveyModel.js'

const executablePath =
  process.env.CHROME_PATH ||
  [
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync)
const button = (page, name) => page.getByRole('button', { name, exact: true })
const field = (page, name) => page.getByLabel(name, { exact: true })
const select = (page, name, value) => page.getByRole('combobox', { name, exact: true }).selectOption(value)
const ready = (page) =>
  page.locator('.survey-admin[aria-busy="false"] .survey-section:not([inert])').first().waitFor()
const fit = async (page, step) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), step)
}

for (const campus of ['pajulahti', 'kisakallio']) {
  test(campus + ' reception, marketing and two guests on emulated phones', async (t) => {
    const target = await freshPostgres(null, false, undefined, 'test', campus)
    const dir = await mkdtemp(join(tmpdir(), 'phone-rehearsal-'))
    const env = process.env
    let app, browser
    t.after(async () => {
      process.env = env
      await browser?.close()
      app?.server.close()
      app?.server.closeAllConnections()
      await app?.guideStore.close()
      await target.close()
      await rm(dir, { recursive: true, force: true })
    })
    process.env = {
      ...Object.fromEntries(
        Object.entries(env).filter(([key]) => !/^(?:GUIDE_|SURVEY_|VERCEL|PHOTO_REUSE)/.test(key)),
      ),
      HOST: '127.0.0.1',
      PORT: '0',
      DATA_DIR: dir,
      SECURE_COOKIE: '0',
      GUIDE_PG_ENV: 'test',
      GUIDE_PG_ID: target.id,
      GUIDE_PG_URL: target.runtime,
      GUIDE_PREVIEW_CAMPUS: campus,
      GUIDE_STAFF_MFA_KEY: randomBytes(32).toString('base64url'),
      SURVEY_QUEUE_PAUSED: '1',
    }
    app = await import('../server.js?campus=' + campus)
    if (!app.server.listening) await once(app.server, 'listening')
    const baseURL = 'http://127.0.0.1:' + app.server.address().port
    const endpoint = baseURL + '/api/surveys/' + campus
    const other = campus === 'pajulahti' ? 'kisakallio' : 'pajulahti'
    const errors = []
    browser = await chromium.launch({ executablePath })
    async function phone(width) {
      const page = await browser.newPage({
        baseURL,
        viewport: { width, height: 844 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
        timezoneId: 'Europe/Helsinki',
        locale: 'fi-FI',
      })
      page.setDefaultTimeout(25000)
      page.on('pageerror', (e) => errors.push(e.name))
      await page.route('**/*', (route) => {
        const url = route.request().url()
        if (url.startsWith(baseURL + '/')) return route.continue()
        errors.push('Off-site request')
        return route.abort()
      })
      return page
    }
    async function staff(role, width) {
      const account = await provisionStaff(
        target.owner,
        'add',
        'test.' + role,
        role,
        staffFactor(process.env),
      )
      const page = await phone(width)
      await page.goto('/admin/surveys')
      await field(page, 'Käyttäjätunnus').fill(account.username)
      await field(page, 'Asennuskoodi ensimmäisellä kirjautumiskerralla').fill(account.code)
      await field(page, 'Salasana').fill(randomUUID())
      await field(page, 'Vahvistussovelluksen koodi').fill(URI.parse(account.uri).generate())
      await button(page, 'Kirjaudu').tap()
      await page.locator('.studio').waitFor()
      if (role !== 'publisher') await ready(page)
      await fit(page, role)
      return page
    }
    async function tab(page, name) {
      const loaded = page.waitForResponse(endpoint)
      await button(page.locator('.survey-nav'), name).tap()
      assert.equal((await loaded).status(), 200)
      await ready(page)
    }
    const post = (page, url, data) => page.request.post(url, { data, headers: { 'X-Guide': 'staff' } })
    const marketing = await staff('marketing', 390)
    const publisher = await staff('publisher', 390)
    await pilotPublish({ campus, baseURL, marketing, publisher, phone })
    t.diagnostic(
      'Marketing saved, previewed and restored the arrival instructions. A separate publisher verified both releases.',
    )
    await publisher.goto('/admin')

    // Generate the same roster the trainer uses, scoped to this temporary directory.
    const roster = execFileSync(process.execPath, [resolve('scripts/pilot-roster.js'), campus], {
      cwd: dir,
      encoding: 'utf8',
    }).trim()
    const buffer = await readFile(join(dir, roster))
    const { rows } = readStays(buffer.toString('utf8'))
    assert.equal(rows.length, 2)
    const [a, b] = rows
    const day = a.checkIn
    assert.match(a.code, /^HARJ-[0-9A-F]{8}-A$/)
    assert.equal(b.code, a.code.replace(/-A$/, '-B'))
    assert.ok(
      rows.every((g) => g.checkIn === day && g.checkOut === day && g.email.endsWith('@example.invalid')),
    )
    Object.assign(a, { title: 'Aulan ryhmä', text: 'Tapaamme aulassa.' })
    Object.assign(b, { title: 'Rannan ryhmä', text: 'Tapaamme rannassa.' })
    const reception = await staff('reception', 360)
    assert.equal(await button(reception, 'Tulokset').count(), 0)
    await field(reception, 'Vieraslista').setInputFiles({
      name: campus + '.csv',
      mimeType: 'text/csv',
      buffer,
    })
    await button(reception, 'Tarkista lista').tap()
    const preview = await reception.locator('.survey-note').innerText()
    for (const text of ['2 uutta vierailua', a.code, b.code]) assert.ok(preview.includes(text))
    await button(reception, 'Tuo vieraat').tap()
    await reception.getByRole('status').filter({ hasText: '2 uutta vierailua' }).waitFor()
    async function lookup(guest) {
      await field(reception, 'Koko sähköpostiosoite').fill(guest.email)
      await button(reception, 'Hae').tap()
      await reception.locator('.survey-row').filter({ hasText: guest.code }).waitFor()
      assert.equal(await reception.locator('.survey-row').count(), 1)
    }
    for (const guest of [a, b]) {
      await lookup(guest)
      await button(reception, 'Näytä koodi').tap()
      guest.access = await reception.locator('.survey-row code').innerText()
    }
    assert.ok(a.access && b.access && a.access !== b.access)
    await tab(reception, 'Klubi')
    await reception.getByText('Jäsenyys ja tunnisteet koskevat vain tätä kampusta.').waitFor()
    await field(reception, 'Sähköposti').fill(a.email)
    await button(reception, 'Lisää jäsen').tap()
    const code = await reception.locator('.survey-note code').innerText()
    async function memberRow(page) {
      await field(page, 'Sähköposti tai jäsennumero').fill(a.email)
      await button(page, 'Hae').tap()
      const row = page.locator('.survey-row').filter({ hasText: a.email })
      await button(row, 'Uusi koodi').waitFor()
      return row
    }
    const localRow = await memberRow(reception)
    const confirmation = reception.waitForEvent('dialog').then(async (dialog) => {
      await dialog.dismiss()
      return dialog.message()
    })
    await button(localRow, 'Poista jäsen · ' + a.email).tap()
    assert.equal(await confirmation, 'Poistetaanko jäsen tältä kampukselta? ' + a.email)

    // Simulate only the shared dashboard flag here. shared-postgres.js exercises the real paired API.
    const shared = await phone(360)
    await shared.context().addCookies(await reception.context().cookies(baseURL))
    await shared.route(endpoint, async (route) => {
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...(await response.json()), sharedKlubi: true } })
    })
    await shared.route(endpoint, (route) => route.fulfill({ status: 503, json: { error: 'unavailable' } }), {
      times: 1,
    })
    await shared.goto('/admin/surveys')
    await shared.locator('.survey-admin [role=alert]').waitFor()
    assert.equal(await shared.locator('.survey-section').count(), 0)
    await tab(shared, 'Klubi')
    const sharedRow = await memberRow(shared)
    await shared.getByText('Yhteistä jäsenyyttä ei voi poistaa täällä.').waitFor()
    await button(sharedRow, 'Muokkaa').waitFor()
    assert.equal(await button(sharedRow, 'Poista jäsen · ' + a.email).count(), 0)
    await fit(shared, 'shared member FI')
    await button(shared, 'EN · English').tap()
    await shared.getByText('Shared memberships cannot be removed here.').waitFor()
    await button(sharedRow, 'Edit').waitFor()
    await button(sharedRow, 'Replace code').waitFor()
    assert.equal(await button(sharedRow, 'Remove member · ' + a.email).count(), 0)
    await fit(shared, 'shared member EN')
    await shared.close()

    await button(reception, 'Luo API-testiaineisto').tap()
    const importedEmail = await reception.locator('.klubi-staff strong').first().innerText()
    await button(reception, 'Tarkista tuonti').tap()
    await button(reception, 'Tuo jäsenet').tap()
    await reception.getByText('Tuotu', { exact: true }).waitFor()
    await field(reception, 'Sähköposti tai jäsennumero').fill(importedEmail)
    await button(reception, 'Hae').tap()
    await reception.getByText('Vaihda sähköpostiosoite', { exact: true }).tap()
    await button(reception, 'Luo testiosoite').tap()
    const changedEmail = await field(reception, 'Uusi testiosoite').inputValue()
    await field(reception, 'Olen tarkistanut henkilöllisyyden').check()
    await button(reception, 'Lähetä testikoodi').tap()
    await button(reception, 'Täytä koodi testipostista').tap()
    await reception.waitForFunction(
      () => document.querySelector('.klubi-staff input[inputmode="numeric"]')?.value.length === 6,
    )
    await button(reception, 'Vahvista vaihto').tap()
    await reception.locator('.klubi-staff').getByText(changedEmail, { exact: true }).waitFor()
    await fit(reception, 'Klubi reception')
    await button(reception, 'Tyhjennä tuonti').tap()
    await marketing.goto('/admin/surveys')
    await ready(marketing)
    assert.equal(await button(marketing, 'Vieraat').count(), 0)
    assert.equal((await post(marketing, endpoint + '/lookup', { email: a.email })).status(), 403)
    assert.equal((await reception.request.get('/api/surveys/' + other)).status(), 404)
    for (const guest of [a, b]) {
      await button(marketing, '+ ' + guest.code).tap()
      await field(marketing, 'Tapahtuman nimi').fill(guest.title)
      await field(marketing, 'Ohjelma FI').fill(guest.text)
      await button(marketing, 'Tallenna ohjelma').tap()
      await marketing.locator('.survey-row').filter({ hasText: guest.title }).waitFor()
    }
    // The benefit fixtures are hidden drafts until a separate publisher releases them.
    const eventTitle = 'Ryhmän testietu'
    const clubTitle = 'Klubin testietu'
    await tab(marketing, 'Kupongit')
    for (const [title, audience] of [
      [eventTitle, 'event'],
      [clubTitle, 'member'],
    ]) {
      await field(marketing, 'Otsikko FI').fill(title)
      await field(marketing, 'Etu').fill('−10 %')
      await select(marketing, 'Näytä kuponki', audience)
      if (audience === 'event') await select(marketing, 'Tapahtuma', a.code)
      await button(marketing, 'Tallenna kuponki').tap()
      await marketing.locator('.coupon-admin-row').filter({ hasText: title }).waitFor()
    }
    await button(publisher, 'Ohjelmat ja kupongit').tap()
    async function release(title, publish = true) {
      const item = publisher.locator('details').filter({ hasText: title })
      await item.locator('summary').tap()
      publisher.once('dialog', (dialog) => dialog.accept())
      const result = publisher.waitForResponse(endpoint + '/release')
      await button(item, publish ? 'Julkaise' : 'Piilota').tap()
      assert.equal((await result).status(), 200)
      await item
        .locator('summary')
        .filter({ hasText: publish ? 'Julkaistu' : 'Luonnos' })
        .waitFor()
    }
    const { items } = await (await publisher.request.get(endpoint + '/releases')).json()
    assert.equal(items.length, 4)
    for (const staff of [reception, marketing])
      assert.equal(
        (await post(staff, endpoint + '/release', { version: items[0].version, enabled: true })).status(),
        403,
      )
    for (const title of [a.title, b.title, eventTitle, clubTitle]) await release(title)
    t.diagnostic(
      'Reception imported two stays and retrieved individual codes. Marketing drafted two programmes and two offers. Publisher approved all four.',
    )

    const first = await phone(390),
      second = await phone(360)
    const home = '/' + campus + '?lang=fi'
    for (const guest of [first, second]) {
      assert.equal((await guest.request.get('/' + campus + '/map')).status(), 404)
      assert.equal((await guest.request.get('/api/visit/' + other)).status(), 404)
      assert.equal((await guest.request.get('/api/offers/' + other)).status(), 404)
      for (const lang of ['fi', 'en', 'sv']) {
        await guest.goto('/' + campus + '/arrival?lang=' + lang)
        await guest.locator('.page-banner').waitFor()
        assert.equal(await guest.locator('html').getAttribute('lang'), lang)
        await fit(guest, 'Arrival ' + lang)
      }
      await guest.goto(home + '#programme')
      await guest.locator('.my-programme summary').waitFor()
      assert.equal(await guest.locator('a[href^="/' + campus + '/map"]').count(), 0)
      assert.doesNotMatch(await guest.locator('body').innerText(), /Tapaamme (rannassa|aulassa)/)
    }
    async function signIn(page, guest, other) {
      const form = page.locator('.my-programme')
      if (!(await form.locator('input[name=email]').isVisible())) await form.locator('summary').tap()
      await field(form, 'Sähköposti').fill(guest.email)
      await field(form, 'Henkilökohtainen koodi').fill(guest.access)
      await button(form, 'Näytä ohjelmani').tap()
      await form.getByText(guest.text).waitFor()
      assert.equal(await page.getByText(other.text).count(), 0)
    }
    async function signOut(page) {
      await button(page.locator('.my-programme'), 'Kirjaudu ulos').tap()
      await page.locator('.my-programme summary').waitFor()
      await page.reload()
      await page.locator('.my-programme summary').waitFor()
      assert.equal(await page.locator('.programme-title,.planner-launch,.coupon-history').count(), 0)
    }
    await signIn(first, a, b)
    await signIn(second, b, a)
    await first.locator('.coupon-ticket').filter({ hasText: eventTitle }).waitFor()
    await second.locator('.coupon-wallet').waitFor()
    assert.equal(await second.getByText(eventTitle).count(), 0)
    for (const page of [first, second]) await signOut(page)
    // Hand the first phone to the other guest, then back. A reload after
    // logout must not restore the previous guest's programme or wallet.
    await signIn(first, b, a)
    assert.equal(await first.getByText(eventTitle).count(), 0)
    await signOut(first)
    t.diagnostic('One shared phone switched between programmes without retaining the prior guest offer.')
    await signIn(first, a, b)
    await signIn(second, b, a)
    await release(a.title, false)
    await tab(marketing, 'Ohjelmat')
    await marketing.locator('.survey-row').filter({ hasText: a.title }).tap()
    await marketing.getByRole('switch', { name: 'Aktiviteettivalitsin' }).check()
    await button(marketing, 'Lisää aktiviteetti').tap()
    await field(marketing, 'Aktiviteetti FI').fill('Testikävely')
    await button(marketing, 'Tallenna ohjelma').tap()
    await marketing.getByText('Ohjelma tallennettu.').waitFor()
    await button(publisher, 'Päivitä').tap()
    await publisher.locator('details').filter({ hasText: 'Testikävely' }).waitFor()
    await release(a.title)
    await first.reload()
    await first.locator('.planner-launch').tap()
    await button(first, 'Lisää · Testikävely').tap()
    await first.locator('.plan-card[data-selected=true]').waitFor()
    await first.reload()
    await first.locator('.planner-launch').tap()
    await first.locator('.plan-card[data-selected=true]').filter({ hasText: 'Testikävely' }).waitFor()
    await button(first.locator('.activity-planner'), 'Sulje').tap()
    await second.reload()
    await second.getByText(b.text).waitFor()
    assert.equal(await second.locator('.planner-launch').count(), 0)
    const offers = '/api/offers/' + campus
    const [offer] = (await (await first.request.get(offers)).json()).offers
    const confirm = { id: offer.id, version: offer.version, cashier: true }
    assert.equal((await post(second, offers + '/use', confirm)).status(), 409)
    await first.locator('.coupon-ticket').filter({ hasText: eventTitle }).tap()
    const dialog = first.locator('.coupon-sheet')
    assert.ok(await button(dialog, 'Käytä kuponki').isDisabled())
    await dialog.getByRole('checkbox').check()
    await button(dialog, 'Käytä kuponki').tap()
    const usedAt = await dialog.locator('time').getAttribute('datetime')
    assert.ok(Number.isFinite(Date.parse(usedAt)))
    await button(dialog, 'Valmis').tap()
    const repeat = await (await post(first, offers + '/use', confirm)).json()
    assert.ok(repeat.alreadyUsed)
    assert.equal(repeat.usedAt, Date.parse(usedAt))
    await first.reload()
    assert.equal(await first.locator('.coupon-history time').getAttribute('datetime'), usedAt)
    assert.equal(await first.locator('.coupon-history time').count(), 1)
    for (const page of [first, second]) await signOut(page)

    await first.reload()
    const wallet = first.locator('.coupon-wallet')
    await button(wallet, 'Kirjaudu tai liity Klubiin').tap()
    await button(wallet, 'Käytä vastaanoton koodia').tap()
    assert.equal(await wallet.getByText(clubTitle).count(), 0)
    await field(wallet, 'Jäsenen sähköposti').fill(a.email)
    await field(wallet, 'Klubi-koodi').fill(code)
    await button(wallet, 'Kirjaudu Klubiin').tap()
    await wallet.getByText(clubTitle).waitFor()
    await button(wallet, 'Klubi').tap()
    await button(wallet, 'Kirjaudu ulos Klubista').tap()
    await button(wallet, 'Kirjaudu tai liity Klubiin').waitFor()
    assert.equal(await wallet.getByText(clubTitle).count(), 0)
    t.diagnostic(
      'Both guest contexts kept programmes separate. Activity selection and one dated receipt survived reload. Klubi benefits disappeared on sign-out.',
    )

    const joiner = await phone(360)
    await joiner.goto('/' + campus + '?lang=fi#coupons')
    const card = joiner.locator('.klubi-access')
    await button(card, 'Kirjaudu tai liity Klubiin').tap()
    await button(card, 'Luo testiosoite').tap()
    const address = await field(card, 'Jäsenen sähköposti').inputValue()
    assert.match(address, /^test-[a-f0-9]{24}@klubi\.example\.invalid$/)
    await button(card, 'Lähetä koodi').tap()
    await button(card, 'Testiposti').tap()
    await button(card, 'Täytä koodi').tap()
    const remember = card.getByRole('checkbox')
    assert.equal(await remember.isChecked(), false)
    await remember.check()
    await fit(joiner, 'Klubi verification')
    await button(card, 'Vahvista ja jatka').tap()
    assert.equal(await field(card, 'Etunimi').inputValue(), '')
    assert.equal(await field(card, 'Sukunimi').inputValue(), '')
    await field(card, 'Etunimi').fill('Testi')
    await field(card, 'Sukunimi').fill('Jäsen')
    await field(card, 'Hyväksyn testijäsenyyden ehdot').check()
    assert.equal(await card.locator('[name=marketing]').isChecked(), false)
    await fit(joiner, 'Registration')
    await button(card, 'Liity Klubiin').tap()
    await button(card, 'Klubi').tap()
    await card.getByText(address, { exact: true }).waitFor()
    await fit(joiner, 'Klubi account')
    await joiner.reload()
    await button(card, 'Klubi').tap()
    const [benefit] = (await (await joiner.request.get(offers)).json()).offers
    const claim = { id: benefit.id, version: benefit.version, cashier: true }
    const receipt = await (await post(joiner, offers + '/use', claim)).json()
    assert.ok(receipt.usedAt)
    await button(wallet, 'Kirjaudu tai liity Klubiin').tap()
    await button(wallet, 'Palauta tilin käyttö').tap()
    await field(wallet, 'Jäsenen sähköposti').fill(address)
    await button(wallet, 'Lähetä koodi').tap()
    await button(wallet, 'Testiposti').tap()
    await button(wallet, 'Täytä koodi').tap()
    await button(wallet, 'Vahvista ja jatka').tap()
    await button(wallet, 'Klubi').tap()
    const restored = await (await post(first, offers + '/use', claim)).json()
    assert.ok(restored.alreadyUsed)
    assert.equal(restored.usedAt, receipt.usedAt)
    await button(wallet, 'Kirjaudu ulos kaikilta laitteilta').tap()
    await button(wallet, 'Kirjaudu tai liity Klubiin').waitFor()
    await joiner.reload()
    await button(card, 'Kirjaudu tai liity Klubiin').waitFor()
    await joiner.close()

    await tab(marketing, 'Uusi kutsu')
    await select(marketing, 'Tapahtuma', a.code)
    await select(marketing, 'Ajankohta', 'fixed')
    await field(marketing, 'Lähetyspäivä').fill(day)
    await field(marketing, 'Klo (Helsinki)').fill('00:00')
    const mode = marketing.getByRole('combobox', { name: 'Lähetystapa' })
    assert.equal(await mode.inputValue(), 'local')
    assert.equal(await mode.locator('option').count(), 1)
    await button(marketing, 'Esikatsele kutsua').tap()
    await marketing.getByText('1 vastaanottaja · 0 jo kutsuttu').waitFor()
    assert.equal(await marketing.locator('.survey-letter').count(), 0)
    const scheduled = marketing.waitForResponse(endpoint + '/campaign')
    await button(marketing, 'Ajasta testi').tap()
    const { id: campaign } = await (await scheduled).json()
    await marketing.getByText('Ajastettu', { exact: true }).waitFor()
    assert.equal((await runOutbox(app.guideStore)).released, 1)
    assert.equal((await runOutbox(app.guideStore)).released, 0)
    await button(marketing, 'Päivitä').tap()
    await marketing.getByText('Testi valmis', { exact: true }).waitFor()
    await tab(reception, 'Vieraat')
    await lookup(b)
    const missing = reception.waitForResponse(endpoint + '/invitation/*')
    await button(reception, 'Hae testikutsu').tap()
    assert.equal((await missing).status(), 404)
    await reception.getByRole('alert').waitFor()
    assert.equal(await reception.getByRole('link', { name: 'Avaa kutsu' }).count(), 0)
    await lookup(a)
    await button(reception, 'Hae testikutsu').tap()
    const link = await reception.getByRole('link', { name: 'Avaa kutsu' }).getAttribute('href')
    assert.ok(/^\/survey\?lang=fi#[a-f0-9]{64}$/.test(link))
    await first.goto(link)
    await button(first, 'Lähetä vastaus').waitFor()
    assert.equal(await first.locator('textarea').count(), 0)
    await first.locator('[name=overall][value="5"]').check()
    await first.locator('[name=recommend][value="9"]').check()
    await button(first, 'Lähetä vastaus').tap()
    await first.getByText('Kiitos palautteestasi!').waitFor()
    await first.reload()
    await first.getByText('Olet jo vastannut kyselyyn.').waitFor()
    await tab(marketing, 'Tulokset')
    assert.deepEqual(await marketing.locator('.survey-metrics b').allTextContents(), [
      '1',
      '1',
      '100%',
      '100',
      '100%',
    ])
    await marketing.getByText('Kokonaiskokemus · 5.00 / 5 · n = 1').waitFor()
    for (const staff of [reception, marketing]) {
      assert.equal(await button(staff, 'Vie vastaukset (CSV)').count(), 0)
      assert.equal((await post(staff, endpoint + '/export', { campaign })).status(), 403)
    }
    const lead = await staff('export-lead', 360)
    const download = lead.waitForEvent('download')
    await button(lead, 'Vie vastaukset (CSV)').tap()
    const csv = await readFile(await (await download).path(), 'utf8')
    assert.equal(csv.trim(), 'overall,service,dining,facilities,recommend\r\n5,,,,9')
    for (const role of ['reception', 'marketing', 'publisher', 'export-lead']) {
      await provisionStaff(target.owner, 'disable', 'test.' + role)
    }
    for (const page of [reception, marketing, publisher, lead])
      assert.equal((await (await page.request.get('/api/session')).json()).logged, false)
    assert.deepEqual(errors, [])
    t.diagnostic('One local invitation and one response. Ratings 5 and 9 exported only by the lead.')
  })
}
