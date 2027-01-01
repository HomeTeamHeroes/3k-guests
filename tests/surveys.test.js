import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdtempSync, readFileSync, rmSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { chromium } from 'playwright'
import axe from 'axe-core'
import nodemailer from 'nodemailer'
import { createQueue, smtp } from '../surveyQueue.js'
import { readStays, dueTime, localMinute } from '../surveyModel.js'
import { guestDate } from '../src/guestDay.js'
import { guideFixture, staffCookie } from './guide-fixture.js'
import { summarize, resultsCsv } from '../src/surveyStats.js'

const dir = mkdtempSync(join(tmpdir(), 'survey-test-'))
process.env.DATA_DIR = dir
process.env.PORT = '0'
process.env.SECURE_COOKIE = '0'
process.env.HOST = '127.0.0.1'
delete process.env.SURVEY_SMTP_HOST
const { server, owner, close, pg, credentials: account } = await guideFixture()
if (!server.listening) await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
after(async () => {
  await close()
  rmSync(dir, { recursive: true, force: true })
})
const settings = {
  code: '*',
  from: '',
  until: '',
  date: '',
  offset: 1,
  time: '10:00',
  lang: 'fi',
  subject: 'Kiitos {name}',
  body: '{campus} · {event}',
  mode: 'local',
}
test('Import handles quoted values, Finnish dates, invalid rows, missing codes and tab-separated headers', () => {
  const csv =
    '\ufeffSähköposti;Saapumispäivä;Lähtöpäivä;Tapahtumakoodi\r\n" TEST@Example.org ";23.12.2026;26.12.2026;joulu26'
  assert.deepEqual(readStays(csv).rows, [
    {
      email: 'test@example.org',
      checkIn: '2026-12-23',
      checkOut: '2026-12-26',
      code: 'JOULU26',
    },
  ])
  assert.equal(readStays(csv.replace('23.12', '27.12')).row, 2)
  assert.equal(readStays(csv.replace('23.12', '30.2')).row, 2)
  assert.equal(readStays(csv.replace('TEST@', 'bad')).row, 2)
  assert.equal(
    readStays('Email\tCheck-in date\tCheck-out date\na@example.com\t2026-02-01\t2026-02-01').rows[0].code,
    '',
  )
})

test('CSV rejects excess data and arbitrary tags before importing anything', () => {
  const header = 'email,checkIn,checkOut'
  const stay = 'person@example.invalid,2026-01-01,2026-01-02'
  for (const key of ['name', 'nimi', 'birthdate', 'notes', 'email', '']) {
    assert.equal(readStays(header + ',' + key + '\n' + stay + ',extra').row, 1)
  }
  for (const [key, data] of [
    ['tags', 'health'],
    ['tags', 'vip|notes'],
    ['eventCode', 'sensitive note'],
  ])
    assert.equal(readStays(header + ',' + key + '\n' + stay + ',\n' + stay + ',' + data).row, 3)
})

test('Mail delivery stays opt-in and builds a single-recipient invitation with the configured HTTPS origin', async (t) => {
  const mail = nodemailer.createTransport({ jsonTransport: true })
  const create = t.mock.method(nodemailer, 'createTransport', () => mail)
  assert.equal(smtp({}), null)
  const env = {
    SURVEY_SMTP_HOST: 'mail.example.com',
    SURVEY_FROM: 'guests@example.com',
    SURVEY_ORIGIN: 'https://guide.example.com',
  }
  assert.throws(() => smtp({ ...env, SURVEY_ORIGIN: 'http://guide.example.com' }))
  const send = smtp(env)
  assert.equal(create.mock.callCount(), 1)
  assert.equal(create.mock.calls[0].arguments[0].requireTLS, true)
  const letter = {
    email: 'aino@example.com',
    subject: 'Joulu Pajulahdessa',
    body: 'Hello Aino\n',
    path: '/survey?lang=en#test',
  }
  const result = await send(letter)
  assert.deepEqual(result.envelope.to, [letter.email])
  const message = JSON.parse(result.message)
  assert.equal(message.text, letter.body + env.SURVEY_ORIGIN + letter.path)
  assert.equal(message.subject, letter.subject)
})

test('Helsinki calendar scheduling, durable snapshots, offline catch-up and single delivery per mode', async () => {
  assert.equal(dueTime(settings, '2026-12-31'), '2027-01-01T10:00')
  assert.equal(localMinute(new Date('2026-06-05T07:00Z')), '2026-06-05T10:00')
  const store = new DatabaseSync(':memory:')
  const sent = []
  function start(send) {
    return createQueue(store, (fn) => fn(), send)
  }
  let queue = start(null)
  const add = store.prepare(
    "INSERT INTO stays(campus,name,email,code,checkIn,checkOut) VALUES('pajulahti','Aino',?,'TEST','2026-12-20','2026-12-26')",
  )
  add.run('a@example.com')
  const before = new Date('2026-12-27T07:59Z')
  const due = new Date('2026-12-27T08:00Z')
  const preview = (form) => queue.schedule('pajulahti', form, undefined, before)
  const old = await preview(settings)
  add.run('b@example.com')
  assert.equal(await queue.schedule('pajulahti', settings, old.fingerprint, before), null)
  for (const mode of ['local', 'smtp']) {
    const form = { ...settings, mode }
    assert.equal((await preview(form)).count, 2)
    assert.ok(await queue.schedule('pajulahti', form, (await preview(form)).fingerprint, before))
    assert.equal((await preview(form)).skipped, 2)
  }
  await queue.tick(before)
  const status = () =>
    store
      .prepare('SELECT status FROM invitations ORDER BY id')
      .all()
      .map((r) => r.status)
  assert.deepEqual(status(), Array(4).fill('scheduled'))
  await queue.tick(due)
  assert.deepEqual(status(), ['ready', 'ready', 'scheduled', 'scheduled'])
  queue = start(async (letter) => {
    sent.push(letter)
    if (letter.email === 'b@example.com') throw new Error('test failure')
  })
  await Promise.all([queue.tick(due), queue.tick(due)])
  await queue.tick(due)
  assert.deepEqual(status(), ['ready', 'ready', 'sent', 'failed'])
  assert.equal(sent.length, 2)
  assert.equal(sent[0].subject, 'Kiitos Aino')
  assert.match(sent[0].path, /^\/survey\?lang=fi#[a-f0-9]{64}$/)
  assert.notEqual(sent[0].path, sent[1].path)
  await queue.tick(new Date('2027-02-01T00:00Z'))
  assert.equal(store.prepare('SELECT count(token) AS n FROM invitations').get().n, 0)
  store.close()
})

test('Results use released invitations, ignore skipped ratings and export spreadsheet-safe values', () => {
  const rows = [0, 7, 9, 10].map((n, i) => ({
    status: 'sent',
    responded: 123 + i,
    email: 'private@example.com',
    code: ' =1,"a"',
    answers: {
      overall: 2 + i,
      recommend: n,
      dining: i ? undefined : 3,
      comment: 'PRIVATE',
    },
  }))
  const report = summarize([
    ...rows,
    { status: 'ready' },
    { status: 'scheduled' },
    { status: 'cancelled' },
    { status: 'failed' },
  ])
  assert.equal(report.nps, 25)
  assert.equal(report.responseRate, '80%')
  assert.equal(report.satisfied, '50%')
  assert.equal(report.scores.overall.average, '3.50')
  assert.equal(report.scores.dining.count, 1)
  assert.equal(report.scores.service.average, '—')
  assert.deepEqual(report.scores.overall.bins, [0, 1, 1, 1, 1])
  const csv = resultsCsv(report.responses)
  assert.doesNotMatch(csv, /private@example|PRIVATE|comment/)
  assert.match(csv, /' =1,""a""/)
})

const api = (path, body, cookie = '') =>
  fetch(host + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Guide': 'staff', cookie },
    body: JSON.stringify(body),
  })
const password = randomUUID()
test('The standard server has no demo data, reset or sign-in shortcut', async () => {
  assert.equal((await fetch(host + '/demo')).status, 404)
  assert.equal((await api('demo')).status, 401)
  for (const path of ['demo/reset', 'demo/admin']) {
    const response = await api(path, {})
    assert.equal(response.status, 401)
    assert.equal(response.headers.get('set-cookie'), null)
  }
})
const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0]
test('Private programmes, isolated stays, protected imports, revocation and single-use survey submissions', async () => {
  const campus = pg ? 'pajulahti' : 'kisakallio'
  const other = pg ? 'visit/kisakallio' : 'visit/pajulahti'
  const base = 'surveys/' + campus
  for (const url of ['', '/outbox/1', '/access/1', '/import', '/campaign']) {
    assert.equal((await api(base + url, ['/import', '/campaign'].includes(url) ? {} : undefined)).status, 401)
  }
  const login = await api('login', { ...account, password })
  const local = cookieOf(login)
  const auth = pg ? await staffCookie(server, owner, 'marketing') : local
  const reception = pg ? await staffCookie(server, owner, 'reception') : local
  const publisher = pg ? await staffCookie(server, owner, 'publisher') : local
  const staff = async (path = '', body, status = 200) => {
    const cookie = /^\/(import|access|remove|lookup|invitation)/.test(path) ? reception : auth
    if (pg && path === '/programme') {
      const res = await api(base + path, { ...body, visible: false }, cookie)
      if (body.visible && res.ok) {
        const { items } = await (await api(base + '/releases', undefined, publisher)).json()
        const version = items.find((r) => r.item.code === body.code).version
        assert.equal((await api(base + '/release', { version, enabled: true }, publisher)).status, 200)
      }
      assert.equal(res.status, status, path)
      return res.json()
    }
    const res = await api(base + path, body, cookie)
    assert.equal(res.status, status, path)
    return res.json()
  }
  const day = guestDate()
  async function hide() {
    if (!pg) return
    const { items } = await (await api(base + '/releases', undefined, publisher)).json()
    const { version } = items.find((r) => r.item.code === 'CAMP')
    assert.equal((await api(base + '/release', { version, enabled: false }, publisher)).status, 200)
  }
  const lookup = (email) => (pg ? staff('/lookup', { email }) : staff())
  const csv = 'email,checkIn,checkOut,eventCode\ntest@example.com,' + day + ',' + day + ',CAMP'
  const expired = '\nold@example.com,2001-01-01,2001-01-02,CAMP'
  const future = '\nnew@example.com,2098-01-01,2098-01-01,CAMP'
  await staff('/import', { csv: csv + '\ninvalid,2026-01-01,2026-02-01,NO', save: true }, 422)
  await staff('/import', { csv, save: false })
  assert.equal((await lookup('test@example.com')).stays.length, 0)
  const imports = await Promise.all(
    [1, 2].map(() => staff('/import', { csv: csv + expired + future, save: true })),
  )
  assert.deepEqual(imports.map((r) => r.count).sort(), [0, 3])
  assert.equal((await staff('/import', { csv, save: true })).skipped, 1)
  const p = {
    code: 'CAMP',
    title: 'Kisakallio Camp',
    body: { fi: 'Only for campers', en: '', sv: '' },
    url: '',
    visible: true,
  }
  await staff('/programme', { ...p, url: 'javascript:alert(1)' }, 422)
  await staff('/programme', p)
  const publicGuide = JSON.stringify(await (await api('guide')).json())
  assert.doesNotMatch(publicGuide, /Only for campers|test@example.com/)
  const visit = 'visit/' + campus
  assert.deepEqual(await (await api(visit)).json(), { enabled: true })
  const stays = pg
    ? (await Promise.all(['test', 'new', 'old'].map((s) => lookup(s + '@example.com')))).flatMap(
        (r) => r.stays,
      )
    : (await staff()).stays
  for (const { email, id } of stays.filter((p) => p.email !== 'test@example.com')) {
    const { access } = await staff('/access/' + id, pg ? { email } : undefined)
    assert.equal((await api(visit, { email, access })).status, 403)
  }
  const { id } = stays.find((p) => p.email === 'test@example.com')
  const { access } = await staff('/access/' + id, pg ? { email: 'test@example.com' } : undefined)
  const credentials = { email: ' Test@Example.com ', access }
  assert.equal((await api(visit, { email: credentials.email })).status, 403)
  assert.equal((await api(other, credentials)).status, pg ? 404 : 403)
  const visitor = cookieOf(await api(visit, credentials))
  assert.equal((await (await api(visit, undefined, visitor)).json()).programme.body.fi, p.body.fi)
  const myProgramme = async () => (await (await api(visit, undefined, visitor)).json()).programme
  assert.equal((await myProgramme()).planner, undefined)
  const walk = { id: 'walk', title: { fi: 'Leiriretki', en: '', sv: '' }, time: '09:00', duration: 60 }
  const planner = {
    enabled: true,
    activities: [
      walk,
      { ...walk, id: 'swim', time: '10:00', flexible: true },
      { ...walk, id: 'old', date: '2001-01-01' },
    ],
  }
  await hide()
  await staff('/programme', { ...p, planner: { ...planner, activities: [walk, walk] } }, 422)
  await staff('/programme', { ...p, planner })
  const plan = (await myProgramme()).planner
  assert.deepEqual(
    plan.activities.map((a) => a.id),
    ['walk', 'swim'],
  )
  const row = { id: 'walk', day, time: '09:00' }
  const update = { version: plan.version, entries: [row] }
  assert.equal((await api(visit + '/plan', update)).status, 403)
  assert.equal((await api(other + '/plan', update, visitor)).status, pg ? 404 : 403)
  for (const entries of [
    [{ ...row, id: 'other' }],
    [{ ...row, day: '2001-01-01' }],
    [{ ...row, time: '08:00' }],
    [row, row],
    [row, { ...row, id: 'swim', time: '09:30' }],
  ]) {
    assert.equal((await api(visit + '/plan', { ...update, entries }, visitor)).status, 422)
  }
  const edits = await Promise.all([1, 2].map(() => api(visit + '/plan', update, visitor)))
  assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409])
  assert.equal((await api(visit + '/plan', update, visitor)).status, 409)
  assert.deepEqual((await myProgramme()).planner.entries, [row])
  await hide()
  await staff('/programme', { ...p, planner: { ...planner, enabled: false } })
  assert.equal((await myProgramme()).planner, undefined)
  assert.equal((await api(visit + '/plan', update, visitor)).status, 403)
  await hide()
  await staff('/programme', { ...p, planner })
  assert.deepEqual((await myProgramme()).planner.entries, [row])
  if (pg) assert.equal((await api(other, undefined, visitor)).status, 404)
  else assert.deepEqual(await (await api(other, undefined, visitor)).json(), { enabled: false })
  await hide()
  await staff('/programme', { ...p, visible: false })
  assert.deepEqual(await (await api(visit, undefined, visitor)).json(), { enabled: false })
  await staff('/programme', p)
  await staff('/campaign', { settings: { ...settings, mode: 'smtp' } }, 422)
  const form = { ...settings, date: '2020-01-01', code: 'camp', until: day }
  async function schedule() {
    const preview = await staff('/campaign', { settings: form })
    assert.equal(preview.immediate, 2)
    const confirmations = await Promise.all(
      [1, 2].map(() => api(base + '/campaign', { settings: form, confirmation: preview.fingerprint }, auth)),
    )
    assert.deepEqual(confirmations.map((r) => r.status).sort(), [200, 409])
    return confirmations.find((r) => r.ok).json()
  }
  const scheduled = await schedule()
  const link = async (i) => (await staff('/outbox/' + i.id)).path.split('#')[1]
  const individual = async () =>
    (await staff('/invitation/' + id, { email: 'test@example.com' })).path.split('#')[1]
  const revoked = pg ? await individual() : await link((await staff()).invitations[0])
  await staff('/cancel/' + scheduled.id, {})
  assert.equal((await api('survey', { token: revoked })).status, 404)
  const second = await schedule()
  const item = !pg && (await staff()).invitations.find((i) => i.campaign === second.id && i.stay === id)
  const token = pg ? await individual() : await link(item)
  assert.deepEqual(await (await api('survey', { token })).json(), {
    campus: pg ? 'Pajulahti' : 'Kisakallio',
    title: p.title,
  })
  const answers = { overall: 4, recommend: 0 }
  assert.equal((await api('survey', { token, answers: { ...answers, overall: 8 } })).status, 422)
  for (const extra of [
    { comment: '' },
    { comment: 'sensitive' },
    { dateOfBirth: '2000-01-01' },
    { notes: 'x' },
  ]) {
    assert.equal((await api('survey', { token, answers: { ...answers, ...extra } })).status, 422)
  }
  assert.equal((await api('survey', { token, answers, comment: 'x' })).status, 422)
  const results = await Promise.all([api('survey', { token, answers }), api('survey', { token, answers })])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  await staff('/remove/' + id, {})
  assert.equal(
    (await owner.read((sql) => sql.get('SELECT COUNT(*) AS n FROM activity_plans WHERE stay=?', id))).n,
    0,
  )
  assert.equal((await api('survey', { token })).status, 404)
  assert.deepEqual(await (await api(visit, undefined, visitor)).json(), { enabled: true })
  if (pg)
    assert.equal(
      (await staff()).campaigns.find((c) => c.id === second.id).summary.scores.overall.average,
      '4.00',
    )
  else assert.equal((await staff()).invitations.find((i) => i.id === item.id).answers.overall, 4)
  if (pg)
    await owner.write(async (sql) => {
      // The following browser test needs a fresh Pajulahti cohort in the single-campus fixture.
      for (const table of ['invitations', 'campaigns', 'stays', 'programmes'])
        await sql.run('DELETE FROM ' + table)
    })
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
const btn = (p, name) => p.getByRole('button', { name, exact: true })
async function inspect(page, name) {
  if (process.env.CAPTURE) {
    mkdirSync('tmp', { recursive: true })
    await page.screenshot({ path: 'tmp/survey-' + name + '.png', fullPage: true })
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name)
  await page.evaluate(axe.source)
  const violations = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      })
    ).violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)]),
  )
  assert.deepEqual(violations, [], name)
}
test('Staff import, programme, invitation, mobile guest form and reporting in separate browsers', async (t) => {
  const browser = await chromium.launch({ executablePath: chrome })
  t.after(() => browser.close())
  const errors = []
  const open = async (width) => {
    const p = await browser.newPage({ baseURL: host, viewport: { width, height: 900 } })
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => errors.push(e.message))
    return p
  }
  let admin = await open(1366)
  async function asRole(role) {
    const page = await open(1366)
    const cookie = await staffCookie(server, owner, role)
    const [name, value] = cookie.split('=')
    await page.context().addCookies([{ url: host, name, value }])
    await page.goto('/admin/surveys')
    await btn(page, 'EN · English').click()
    assert.equal(await btn(page, 'Map points').count(), 0)
    assert.equal(await btn(page, 'Map legend').count(), 0)
    if (role !== 'publisher') assert.equal(await btn(page, 'Publish').count(), 0)
    return page
  }
  if (pg) admin = await asRole('reception')
  const field = (name) => admin.getByLabel(name, { exact: true })
  if (!pg) {
    await admin.goto('/admin')
    await btn(admin, 'EN · English').click()
    const tokenPath = join(dir, 'admin-setup.txt')
    const setup = existsSync(tokenPath)
    if (setup) await field('Setup code').fill(readFileSync(tokenPath, 'utf8').trim())
    await field('Password').fill(password)
    await btn(admin, setup ? 'Create account' : 'Sign in').click()
    await btn(admin, 'Guests and surveys').click()
  }
  const day = guestDate()
  await field('Guest data').fill(
    'email,checkIn,checkOut,eventCode\naino@example.com,' + day + ',' + day + ',JOULU26',
  )
  await btn(admin, 'Check list').click()
  await btn(admin, 'Import guests').click()
  const reception = admin
  if (pg) {
    await field('Exact email address').fill('aino@example.com')
    await btn(admin, 'Look up').click()
    assert.equal(await btn(admin, 'Save draft').count(), 0)
    assert.equal(await btn(admin, 'Results').count(), 0)
  }
  await btn(admin, 'Show code').click()
  const access = await admin.locator('.survey-row code').textContent()
  // Switching tabs refreshes the roster and makes the form inert. Wait for
  // this request and React's update before entering the required fields.
  const endpoint = host + '/api/surveys/pajulahti'
  if (pg) admin = await asRole('marketing')
  else {
    const loaded = admin.waitForResponse((r) => r.url() === endpoint && r.request().method() === 'GET')
    await btn(admin, 'Programmes').click()
    assert.equal((await loaded).status(), 200)
  }
  await admin.locator('.survey-admin[aria-busy="false"] .survey-section:not([inert])').waitFor()
  await field('Event code').fill('JOULU26')
  await field('Event name').fill('Joulu Pajulahdessa')
  await field('Programme EN').fill('Meet in the reception hall.')
  await field('Programme FI').fill('Tapaamme vastaanotossa.')
  assert.equal(await field('Event code').inputValue(), 'JOULU26')
  assert.equal(await field('Event name').inputValue(), 'Joulu Pajulahdessa')
  const saved = admin.waitForResponse(endpoint + '/programme')
  await btn(admin, 'Save programme').click()
  assert.equal((await saved).status(), 200)
  await admin.getByText('Programme saved.').waitFor()
  if (pg) {
    const publisher = await asRole('publisher')
    await btn(publisher, 'Programmes and coupons').click()
    await publisher.locator('summary').filter({ hasText: 'Joulu Pajulahdessa' }).click()
    publisher.once('dialog', (d) => d.accept())
    const release = publisher.waitForResponse(endpoint + '/release')
    await btn(publisher, 'Publish').click()
    assert.equal((await release).status(), 200)
  }
  const guest = await open(360)
  await guest.goto('/pajulahti?lang=en')
  await guest.getByText('My course or camp', { exact: true }).click()
  if (pg) {
    // Nearby shops and pharmacies use external directions. The pilot has no campus map route.
    const campusMaps = await guest.locator('a[href]').evaluateAll((links) =>
      links
        .map((link) => new URL(link.href))
        .filter(
          (url) =>
            url.origin === location.origin && /(?:^|\/)map(?:\/|$)/i.test(decodeURIComponent(url.pathname)),
        )
        .map((url) => url.pathname),
    )
    assert.deepEqual(campusMaps, [])
  }
  await guest.getByLabel('Email', { exact: true }).fill('AINO@example.com')
  await guest.getByLabel('Personal code').fill(access)
  await btn(guest, 'Show my programme').click()
  await guest.getByText('Meet in the reception hall.').waitFor()
  await btn(guest, 'FI · Suomi').click()
  await guest.getByText('Tapaamme vastaanotossa.').waitFor()
  await inspect(guest, 'programme')
  await guest.reload()
  await btn(guest, 'Kirjaudu ulos').click()
  await guest.getByText('Oma kurssi tai leiri', { exact: true }).waitFor()

  await btn(admin.getByRole('navigation', { name: 'Survey tools' }), 'New invitation').click()
  await admin.getByRole('combobox', { name: 'Event', exact: true }).selectOption('JOULU26')
  await admin.getByRole('combobox', { name: 'Timing', exact: true }).selectOption('fixed')
  await field('Send date').fill('2020-12-26')
  await btn(admin, 'Preview invitation').click()
  await btn(admin, 'Schedule test').waitFor()
  if (pg) {
    assert.equal(await admin.locator('.survey-letter').count(), 0)
    assert.equal(await btn(admin, 'Guests').count(), 0)
  } else
    await admin
      .locator('.survey-letter')
      .getByText(/Hello,/)
      .waitFor()
  await inspect(admin, 'preview')
  await btn(admin, 'Schedule test').click()
  let path
  if (pg) {
    await admin.getByText('Test ready', { exact: true }).waitFor()
    await btn(reception, 'Find test invitation').click()
    path = await reception.getByRole('link', { name: 'Open invitation' }).getAttribute('href')
  } else {
    await btn(admin, 'Open invitation').click()
    path = await admin.locator('.survey-letter a').getAttribute('href')
  }
  await guest.goto(path)
  await btn(guest, 'Submit feedback').waitFor()
  await inspect(guest, 'form')
  await guest.locator('[name=overall][value="5"]').check()
  await guest.locator('[name=recommend][value="10"]').check()
  await guest.locator('[name=service][value="4"]').check()
  assert.equal(await guest.locator('textarea').count(), 0)
  await btn(guest, 'Submit feedback').click()
  await guest.getByText('Thank you for your feedback!').waitFor()
  await guest.reload()
  await guest.getByText('This survey has already been completed.').waitFor()

  await btn(admin, 'Results').click()
  await admin.locator('.survey-metrics b').nth(2).filter({ hasText: '100%' }).waitFor()
  assert.equal(await admin.locator('.survey-metrics b').nth(2).innerText(), '100%')
  if (pg) {
    assert.equal(await btn(admin, 'Export responses (CSV)').count(), 0)
    await inspect(admin, 'marketing')
    const lead = await asRole('export-lead')
    assert.equal(await btn(lead, 'Guests').count(), 0)
    const download = lead.waitForEvent('download')
    await btn(lead, 'Export responses (CSV)').click()
    const csv = readFileSync(await (await download).path(), 'utf8')
    assert.equal(csv.trim(), 'overall,service,dining,facilities,recommend\r\n5,4,,,10')
    assert.deepEqual(errors, [])
    return
  }
  // Import a second cohort to check the event and campaign filters against actual invitations.
  async function staffPost(path, data) {
    const result = await admin.request.post(endpoint + path, { data, headers: { 'X-Guide': 'staff' } })
    assert.ok(result.ok())
    return result.json()
  }
  const guests = Array.from({ length: 11 }, (_, i) =>
    ['guest' + i + '@example.com', day, day, i < 6 ? 'JOULU26' : 'CAMP26'].join(','),
  )
  await staffPost('/import', {
    csv: ['email,checkIn,checkOut,eventCode', ...guests].join('\n'),
    save: true,
  })
  const draft = { ...settings, date: '2020-12-26' }
  const { fingerprint } = await staffPost('/campaign', { settings: draft })
  const batch = await staffPost('/campaign', { settings: draft, confirmation: fingerprint })
  const snapshot = await (await admin.request.get(endpoint)).json()
  const invites = snapshot.invitations.filter((i) => i.campaign === batch.id)
  assert.equal(invites.length, guests.length)
  for (const [i, recommend] of [9, 10, 7, 10, 9, 6, 8, 9].entries()) {
    const letter = await (await admin.request.get(endpoint + '/outbox/' + invites[i].id)).json()
    const response = await api('survey', {
      token: letter.path.split('#')[1],
      answers: {
        overall: Math.floor(recommend / 2),
        recommend,
        service: 5 - (i % 2),
        dining: 5 - (i % 3),
        facilities: 4 + (i % 2),
      },
    })
    assert.ok(response.ok)
  }
  await btn(admin, 'Refresh').click()
  const metrics = admin.locator('.survey-metrics b')
  await metrics.nth(2).filter({ hasText: '75%' }).waitFor()
  assert.equal(await metrics.nth(1).innerText(), '9')
  await inspect(admin, 'results')
  await admin.setViewportSize({ width: 320, height: 780 })
  await inspect(admin, 'mobile')
  await admin.getByRole('combobox', { name: 'Event', exact: true }).selectOption('CAMP26')
  assert.equal(await metrics.nth(1).innerText(), '2')
  await admin.getByRole('combobox', { name: 'Event', exact: true }).selectOption('*')
  await admin.getByRole('combobox', { name: 'Campaign', exact: true }).selectOption(String(batch.id))
  assert.equal(await metrics.nth(1).innerText(), '8')
  await admin.getByRole('combobox', { name: 'Campaign', exact: true }).selectOption('*')
  const download = admin.waitForEvent('download')
  await btn(admin, 'Export responses (CSV)').click()
  const csv = readFileSync(await (await download).path(), 'utf8')
  assert.doesNotMatch(csv, /comment/)
  assert.doesNotMatch(csv, /aino@example.com/)
  assert.deepEqual(errors, [])
})

// Use the two-campus SQLite guide. Forward lost replies outside the browser's
// cookie jar so the server can commit without delivering a Set-Cookie header.
for (const campus of pg ? [] : ['pajulahti', 'kisakallio']) {
  test(campus + ' interrupted stay sessions and survey replies on a phone', async (t) => {
    const admin = cookieOf(await api('login', { ...account, password }))
    async function staff(path = '', data) {
      const result = await api('surveys/' + campus + path, data, admin)
      assert.equal(result.status, 200, path)
      return result.json()
    }
    const day = guestDate()
    const email = campus + '@example.invalid'
    const code = 'OFFLINE'
    const tomorrow = new Date(day + 'T12:00Z')
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
    const csv = 'email,checkIn,checkOut,eventCode\n' + [email, day, guestDate(tomorrow), code].join(',')
    await staff('/import', { csv, save: true })
    const { id } = (await staff()).stays.find((stay) => stay.email === email)
    const { access } = await staff('/access/' + id)
    const body = { fi: '', en: 'Private meeting in ' + campus, sv: '' }
    await staff('/programme', { code, title: 'Weekend', body, url: '', visible: true })
    const browser = await chromium.launch({ executablePath: chrome })
    t.after(() => browser.close())
    const page = await browser.newPage({
      baseURL: host, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    })
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === host ? route.continue() : route.abort(),
    )
    const tap = (name) => () => btn(page, name).tap()
    async function interrupt(path, stage, trigger) {
      const url = host + '/api/' + path
      let status
      async function cut(route) {
        const request = route.request()
        if (request.method() !== 'POST') return route.continue()
        if (stage === 'truncated body') {
          const response = await route.fetch({ maxRedirects: 0 })
          status = response.status()
          return route.fulfill({ response, body: '{' })
        }
        if (stage === 'before headers')
          status = (await api(path, request.postDataJSON(), (await request.allHeaders()).cookie)).status
        return route.abort('connectionclosed')
      }
      await page.route(url, cut)
      try {
        await Promise.all([
          page.waitForEvent(
            stage === 'truncated body' ? 'requestfinished' : 'requestfailed',
            (r) => r.url() === url && r.method() === 'POST',
          ),
          trigger(),
        ])
      } finally {
        await page.unroute(url, cut)
      }
      assert.equal(status, stage === 'before request' ? undefined : 200)
    }

    const visit = 'visit/' + campus
    const sessions = () =>
      owner.read((sql) => sql.get('SELECT count(*) AS n FROM visit_sessions WHERE stay=?', id).n)
    await page.goto('/' + campus + '?lang=en')
    await page.getByText('My course or camp', { exact: true }).tap()
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Personal code').fill(access)
    await interrupt(visit, 'before request', tap('Show my programme'))
    await page.getByRole('alert').waitFor()
    assert.equal(await sessions(), 0)
    await interrupt(visit, 'truncated body', tap('Show my programme'))
    await page.getByText(body.en).waitFor()
    assert.equal(await sessions(), 1)
    await page.reload()
    await page.getByText(body.en).waitFor()
    await interrupt(visit + '/close', 'before request', tap('Sign out'))
    await page.getByRole('alert').waitFor()
    assert.equal(await sessions(), 1)
    await page.reload()
    await interrupt(visit + '/close', 'before headers', tap('Sign out'))
    await page.getByText('My course or camp', { exact: true }).waitFor()
    assert.equal(await sessions(), 0)
    await page.reload()
    await page.getByText('My course or camp', { exact: true }).waitFor()
    assert.equal(await page.getByText(body.en).count(), 0)

    const draft = { ...settings, code, date: '2020-12-26', lang: 'en' }
    const { fingerprint } = await staff('/campaign', { settings: draft })
    const batch = await staff('/campaign', { settings: draft, confirmation: fingerprint })
    const item = (await staff()).invitations.find((i) => i.campaign === batch.id)
    const { path } = await staff('/outbox/' + item.id)
    const stored = () =>
      owner.read((sql) => sql.get('SELECT answers, responded FROM invitations WHERE id=?', item.id))
    await interrupt('survey', 'before request', () => page.goto(path))
    const notice = page.locator('main [role=status], main [role=alert]').filter({ hasNotText: '…' })
    await notice.waitFor()
    assert.doesNotMatch(await notice.textContent(), /already been completed|Thank you/)
    assert.equal((await stored()).responded, null)
    await page.reload()
    await page.locator('[name=overall][value="4"]').check()
    await page.locator('[name=recommend][value="0"]').check()
    await interrupt('survey', 'before request', tap('Submit feedback'))
    await page.getByRole('alert').waitFor()
    assert.deepEqual({ ...(await stored()) }, { answers: null, responded: null })
    await interrupt('survey', 'before headers', tap('Submit feedback'))
    await notice.waitFor()
    const saved = await stored()
    assert.ok(saved.responded)
    assert.deepEqual(JSON.parse(saved.answers), { overall: 4, recommend: 0 })
    await page.reload()
    await page.getByText('This survey has already been completed.').waitFor()
    const retry = await api('survey', { token: path.split('#')[1], answers: { overall: 1, recommend: 10 } })
    assert.equal(retry.status, 409)
    assert.deepEqual(await stored(), saved)
    assert.deepEqual(errors, [])
  })
}
