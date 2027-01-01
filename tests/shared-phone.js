import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { chromium } from 'playwright'
import { devices, history } from './shared-consent.js'
import { enrollStaff } from './shared-staff.js'
import { checkStaffView } from './shared-views.js'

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
const peerIp = '192.0.2.5'

// Intercept both simulated HTTPS origins. Forward only to their packaged loopback servers.
// Cut the response after the real HTTP handler finishes, either side of Set-Cookie.
async function phone(t, browser, hosts) {
  const page = await browser.newPage({
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const errors = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.name))
  t.after(async () => {
    await page.close()
    assert.deepEqual(errors, [])
  })
  await page.addInitScript(() => localStorage.setItem('staff.language', 'en'))
  let loss
  await page.context().route('**/*', async (route) => {
    const req = route.request()
    const { origin, pathname, search } = new URL(req.url())
    const host = hosts.find((h) => h.origin === origin)
    const method = req.method()
    if (!host || !['GET', 'POST'].includes(method)) {
      errors.push('Off-site or unexpected request')
      return route.abort()
    }
    const cut = method === 'POST' && loss?.path === pathname ? loss : null
    if (cut && ++cut.calls > 1) {
      errors.push('Repeated write')
      return route.abort()
    }
    if (cut?.pending) await cut.pending.promise
    if (cut?.stage === 'before request') return route.abort('connectionclosed')
    if (method === 'GET' && loss?.calls && loss.readUrl === req.url()) {
      const { gate, readFailure } = loss
      loss.readUrl = null
      await gate.promise
      if (readFailure === 'malformed') return route.fulfill({ json: {} })
      if (readFailure) return route.abort('connectionclosed')
    }
    const incoming = await req.allHeaders()
    const headers = { 'x-vercel-forwarded-for': peerIp }
    for (const key of ['cookie', 'origin', 'content-type', 'x-guide'])
      if (incoming[key]) headers[key] = incoming[key]
    const response = await host.send(pathname + search, { method, headers, body: req.postDataBuffer() })
    if (cut) {
      cut.status = response.status
      if (cut.stage === 'before headers') return route.abort('connectionclosed')
    }
    const out = { ...response.headers }
    for (const key of ['connection', 'keep-alive', 'transfer-encoding', 'content-length']) delete out[key]
    if (out['set-cookie']) out['set-cookie'] = out['set-cookie'].join('\n')
    await route.fulfill({ status: response.status, headers: out, body: cut ? '{' : response.body })
  })
  function interrupt(path, stage) {
    loss = { path, stage, calls: 0 }
    return () => {
      assert.equal(loss.calls, 1)
      assert.equal(loss.status, stage === 'before request' ? undefined : 200)
      loss = null
    }
  }
  // Check privacy both while the write is pending and during the status read.
  async function followUp(url, submit, privateView, readFailure) {
    const gate = Promise.withResolvers()
    const pending = Promise.withResolvers()
    Object.assign(loss, { pending, gate, readUrl: url, readFailure })
    const read = page.waitForRequest(url, { timeout: 5000 }).catch(() => null)
    let req
    try {
      await submit.click()
      await privateView?.waitFor({ state: 'hidden', timeout: 5000 })
      pending.resolve()
      req = await read
      assert.ok(
        req,
        'No session read. Previous private view visible: ' + Boolean(await privateView?.isVisible()),
      )
      assert.equal(req.method(), 'GET')
      await privateView?.waitFor({ state: 'hidden', timeout: 5000 })
    } finally {
      pending.resolve()
      gate.resolve()
    }
    const response = await req.response()
    if (readFailure === 'offline') return assert.ok(!response)
    assert.equal(response?.status(), 200)
    return response.json()
  }
  return { page, interrupt, followUp }
}

async function hasCookie(page, host, suffix) {
  const cookies = await page.context().cookies(host.origin)
  return cookies.some((cookie) => cookie.name.endsWith('-' + suffix))
}

async function memberCase(t, browser, db, hosts, address, action, stage, readFailure) {
  const [host, peer] = hosts
  const { phone: previous, other, id, profile } = await devices(host, peer, address, true, peerIp)
  const checkHistory = await history(db, id)
  const { page, interrupt, followUp } = await phone(t, browser, hosts)
  // Prevent a routine minute refresh from hiding a missed reconciliation.
  const now = Date.now()
  await page.clock.install({ time: now })
  await page.clock.pauseAt(now + 10000)
  const path = '/api/' + host.offers
  const signOut = action.startsWith('logout')
  const card = page.locator('.klubi-access')
  const login = button(card, 'Sign in or join Klubi')
  const account = button(card, 'Klubi')
  await page.goto(host.origin + '/' + host.campus + '?lang=en#coupons')
  await login.click()
  if (action === 'recover') await button(card, 'Recover account').click()
  await field(card, 'Member email').fill(address)
  for (const label of ['Send code', 'Test inbox', 'Fill code']) await button(card, label).click()
  let submit = button(card, 'Verify and continue')
  if (signOut) {
    await submit.click()
    await account.click()
    await card.getByText(address, { exact: true }).waitFor()
    await page.locator('.coupon-history').waitFor()
    submit = button(card, action === 'logout' ? 'Sign out of Klubi' : 'Sign out on all devices')
  }
  const done = interrupt(path + '/' + (signOut ? action : 'verify'), stage)
  const privateView = page.locator('.klubi-access, .coupon-history').first()
  const wallet = await followUp(host.origin + path, submit, signOut ? privateView : null, readFailure)
  if (!readFailure) done()
  assert.equal(
    await hasCookie(page, host, 'klubi'),
    signOut ? stage !== 'after headers' : stage === 'after headers',
  )
  const all = action === 'logout-all' && stage !== 'before request'
  const recovered = action === 'recover'
  const count = recovered ? 1 : all ? 0 : signOut && stage !== 'before request' ? 2 : 3
  const stored = await db.query('SELECT count(*) AS n FROM klubi.klubi_sessions WHERE member=$1', [id])
  assert.equal(stored.rows[0].n, count)
  for (const device of [previous, other]) {
    if (recovered || all) assert.equal((await device.api(device.offers)).member, null)
    else await checkHistory(device)
  }
  const [record] = (await peer.api(peer.admin + 'lookup', { id })).members
  assert.deepEqual(record.profile, recovered ? { ...profile, securityVersion: 1 } : profile)
  if (readFailure || stage === 'before request') {
    await page.getByRole('alert').filter({ hasText: 'sign-out' }).waitFor()
    assert.equal(await page.locator('.coupon-history').count(), 0)
    assert.equal(await card.count(), 0)
    if (!readFailure) assert.equal(wallet.account.id, id)
    const retry = action === 'logout' ? 'Sign out of Klubi' : 'Sign out on all devices'
    await button(page, readFailure ? 'Check sign-out' : retry).click()
    await login.waitFor()
    if (readFailure) done()
    const left = await db.query('SELECT count(*) AS n FROM klubi.klubi_sessions WHERE member=$1', [id])
    assert.equal(left.rows[0].n, action === 'logout' ? 2 : 0)
    return
  }
  const signedIn = !signOut && stage === 'after headers'
  assert.equal(wallet.account?.id, signedIn ? id : undefined)
  await (signedIn ? account : login).waitFor()
  if (signedIn) {
    assert.equal(wallet.account.receipts.length, 2)
    assert.equal(wallet.account.marketing, true)
  } else if (signOut) assert.equal(await card.getByText(address, { exact: true }).count(), 0)
  else {
    await card.getByRole('alert').waitFor()
    // A user-requested recovery on a fresh device can retire the undelivered session.
    const fresh = peer.browser(peerIp)
    const recovery = await fresh.issue(address, 'recover')
    await fresh.api(fresh.offers + '/verify', recovery)
    assert.equal((await checkHistory(fresh)).marketing, true)
    assert.equal((await db.query('SELECT 1 FROM klubi.klubi_sessions WHERE member=$1', [id])).rowCount, 1)
  }
}

async function staffAccount(db, factor, hosts, role) {
  const username = randomUUID() + '@staff.example.invalid'
  const credentials = await enrollStaff(db, factor, username)
  for (const host of hosts)
    await db.query(
      'INSERT INTO klubi.staff_grants(username,campus,staff_role) VALUES($1,$2,$3)',
      [username, host.campus, role],
    )
  return { username, ...credentials }
}

async function staffPhone(t, browser, hosts, { username, password, code, totp }, activate = true) {
  const device = await phone(t, browser, hosts)
  const { page } = device
  await page.goto(hosts[0].origin + '/admin')
  await field(page, 'Work email').fill(username)
  if (activate) await field(page, 'Setup code for first sign-in').fill(code)
  await field(page, 'Password').fill(password)
  // The other campus needs a fresh authenticator step for the same identity.
  const timestamp = Date.now() + (activate ? 0 : 30000)
  await field(page, 'Authenticator code').fill(totp.generate({ timestamp }))
  await button(page, 'Sign in').click()
  await page.locator('.studio').waitFor()
  return device
}

async function staffCase(t, browser, db, hosts, factor, action, stage, offline = false) {
  const [source, dest] = hosts
  const account = await staffAccount(db, factor, hosts, 'staging-admin')
  const { username } = account
  const { page, interrupt, followUp } = await staffPhone(t, browser, hosts, account)
  const picker = page.locator('.campus-picker select')
  await picker.waitFor()
  const done = interrupt('/api/' + action, stage)
  if (action === 'logout') {
    const active = stage === 'before request'
    const status = await followUp(
      source.origin + '/api/session',
      button(page, 'Sign out'),
      page.locator('.studio'),
      offline,
    )
    done()
    if (!offline) assert.equal(status.logged, active)
    assert.equal(await hasCookie(page, source, 'guide'), stage !== 'after headers')
    assert.equal(
      (await db.query('SELECT 1 FROM klubi.sessions WHERE username=$1', [username])).rowCount,
      active ? 1 : 0,
    )
    if (active || offline) {
      await page.getByRole('alert').filter({ hasText: 'sign-out' }).waitFor()
      assert.equal(await page.locator('.studio').count(), 0)
      await button(page, 'Try again').click()
    }
    await page.locator('.signin').waitFor()
    assert.equal((await db.query('SELECT 1 FROM klubi.sessions WHERE username=$1', [username])).rowCount, 0)
    return
  }
  await picker.selectOption(dest.campus)
  await page.getByRole('alert').filter({ hasText: 'Campus switch interrupted.' }).waitFor()
  const offer = action.endsWith('offer')
  assert.equal(await hasCookie(page, dest, 'guide'), stage === 'after headers')
  assert.equal(page.url(), (offer ? source : dest).origin + '/admin')
  await button(page, 'Try again').click()
  if (offer || stage === 'after headers') {
    assert.equal(await picker.inputValue(), offer ? source.campus : dest.campus)
  } else await page.locator('.signin').waitFor()
  done()
  if (offer) {
    await picker.selectOption(dest.campus)
    await page.waitForURL(dest.origin + '/admin')
    assert.equal(await picker.inputValue(), dest.campus)
  }
  const result = await db.query('SELECT campus FROM klubi.sessions WHERE username=$1', [username])
  assert.deepEqual(result.rows, [{ campus: dest.campus }])
  const audit = await db.query(
    "SELECT campus,subject FROM klubi.activity WHERE actor=$1 AND action='admin-switch'",
    [username],
  )
  assert.deepEqual(audit.rows, [{ campus: dest.campus, subject: source.campus }])
}

export async function checkSharedPhones(t, db, clients, factor, email) {
  const browser = await chromium.launch({ executablePath, args: ['--host-resolver-rules=MAP * ~NOTFOUND'] })
  try {
    const capture = process.env.CAPTURE === '1' && (await mkdtemp('tmp/shared-staff-'))
    if (capture) t.diagnostic(capture)
    for (const role of ['editor', 'marketing', 'publisher', 'reception', 'export-lead', 'staging-admin']) {
      for (const lang of ['fi', 'en']) {
        const account = await staffAccount(db, factor, clients, role)
        for (const [i, host] of clients.entries())
          await t.test(host.campus + ' staff phone ' + role + ' ' + lang, async (t) => {
            const { page } = await staffPhone(t, browser, [host, clients[1 - i]], account, i === 0)
            await checkStaffView(page, host.campus, role, lang, capture)
          })
      }
    }
    for (const [i, host] of clients.entries()) {
      const hosts = [host, clients[1 - i]]
      for (const stage of ['before headers', 'after headers']) {
        for (const action of ['login', 'recover', 'logout', 'logout-all'])
          await t.test(host.campus + ' interrupted Klubi ' + action + ' ' + stage, (t) =>
            memberCase(t, browser, db, hosts, email(), action, stage),
          )
        for (const action of ['admin-switch/accept', 'logout'])
          await t.test(host.campus + ' interrupted staff ' + action + ' ' + stage, (t) =>
            staffCase(t, browser, db, hosts, factor, action, stage),
          )
      }
      for (const action of ['logout', 'logout-all'])
        await t.test(host.campus + ' interrupted Klubi ' + action + ' before request', (t) =>
          memberCase(t, browser, db, hosts, email(), action, 'before request'),
        )
      await t.test(host.campus + ' interrupted staff logout before request', (t) =>
        staffCase(t, browser, db, hosts, factor, 'logout', 'before request'),
      )
      for (const failure of ['offline', 'malformed'])
        await t.test(host.campus + ' interrupted Klubi logout and ' + failure + ' status read', (t) =>
          memberCase(t, browser, db, hosts, email(), 'logout', 'before headers', failure),
        )
      await t.test(host.campus + ' interrupted staff logout and failed status read', (t) =>
        staffCase(t, browser, db, hosts, factor, 'logout', 'before headers', 'offline'),
      )
      await t.test(host.campus + ' interrupted staff offer permits a fresh switch', (t) =>
        staffCase(t, browser, db, hosts, factor, 'admin-switch/offer', 'before headers'),
      )
    }
  } finally {
    await browser.close()
  }
}
