import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { couponInput } from '../couponModel.js'
import { instant, eligible, status } from '../couponRules.js'
import { sampleCoupons, sampleMember } from '../scripts/couponSamples.js'
import { readStays } from '../surveyModel.js'
import { guideFixture, staffCookie } from './guide-fixture.js'
import { guestDate } from '../src/guestDay.js'
import { event } from '../scripts/surveySamples.js'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test('Helsinki publication windows include the start, exclude the end and support no expiry', () => {
  const base = sampleCoupons()[0]
  const c = couponInput.parse({ ...base, from: '2026-07-12T10:00', until: '2026-12-24T11:00' })
  assert.equal(c.starts, Date.parse('2026-07-12T07:00Z'))
  assert.equal(c.ends, Date.parse('2026-12-24T09:00Z'))
  assert.equal(status(c, c.starts - 1), 'scheduled')
  assert.equal(status(c, c.starts), 'active')
  assert.equal(status(c, c.ends - 1), 'active')
  assert.equal(status(c, c.ends), 'ended')
  assert.equal(status({ ...c, enabled: false }, c.starts), 'paused')
  assert.equal(status(couponInput.parse({ ...c, until: '' }), c.ends + 1), 'active')
  assert.ok(Number.isNaN(instant('2026-03-29T03:30')))
  assert.equal(instant('2026-10-25T03:30'), Date.parse('2026-10-25T00:30Z'))
  for (const patch of [
    { until: c.from },
    { from: '2026-03-29T03:30' },
    { tags: ['vip'] },
    { audience: 'tagged', tags: [] },
  ]) {
    assert.equal(couponInput.safeParse({ ...c, ...patch }).success, false)
  }
})

test('Audience checks keep event and member tags separate, with case-insensitive CSV deduplication', () => {
  const rows = readStays(
    'email,checkin,checkout,event,tags\nt@example.com,2026-12-22,2026-12-27,CAMP, VIP|business|vip',
  )
  assert.deepEqual(rows.rows[0].tags, ['vip', 'business'])
  const member = { tags: ['staff'] }
  const stay = rows.rows[0]
  const c = { audience: 'event', tags: ['staff'], event: 'CAMP' }
  assert.equal(eligible(c, member, stay), false)
  assert.equal(eligible({ ...c, audience: 'member', tags: ['vip'] }, member, stay), false)
  assert.equal(eligible({ ...c, audience: 'tagged' }, member, stay), true)
  assert.equal(eligible({ ...c, tags: ['public', 'vip'] }, member, stay), true)
  assert.equal(eligible({ ...c, event: 'OTHER', tags: [] }, member, stay), false)
})

const dir = mkdtempSync(join(tmpdir(), 'coupons-'))
Object.assign(process.env, { HOST: '127.0.0.1', PORT: '0', DATA_DIR: dir, SECURE_COOKIE: '0' })
delete process.env.SURVEY_SMTP_HOST
if (!process.env.GUIDE_TEST_POSTGRES) {
  process.argv.push('--survey-demo')
  process.env.SURVEY_DEMO_PORT = '0'
}
const { server, owner, close, pg } = await guideFixture({ demo: !process.env.GUIDE_TEST_POSTGRES })
if (!server.listening) await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
after(async () => {
  await close()
  rmSync(dir, { recursive: true, force: true })
})
async function api(url, body, cookie = '', status = 200) {
  const res = await fetch(host + '/api/' + url, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Guide': 'staff', 'Content-Type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  })
  assert.equal(res.status, status, url)
  return { data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] }
}
const offers = 'offers/pajulahti'
const staff = 'surveys/pajulahti'
const publicListing = pg ? 'sign-in required' : 'KAHVI15'
async function check(cookie, expected) {
  const { data } = await api(offers, null, cookie)
  const codes = data.offers.map((c) => (c.requiresLogin ? 'sign-in required' : c.code))
  assert.deepEqual(codes.sort(), expected.sort())
  assert.doesNotMatch(JSON.stringify(data), /tags|business|vip|staff|JOULU26|audience|accessHash|AAMU5/i)
}
test('Only staff can see or change tags and scheduling. Guest, member and public offers are isolated', async () => {
  const auth = pg ? await staffCookie(server, owner, 'reception') : (await api('demo/admin', {})).cookie
  const marketing = pg ? await staffCookie(server, owner, 'marketing') : auth
  const publisher = pg ? await staffCookie(server, owner, 'publisher') : auth
  async function release(id, enabled, type = 'coupon') {
    const { items } = (await api(staff + '/releases', null, publisher)).data
    const { version } = items.find(
      (r) => r.type === type && (type === 'programme' ? r.item.code === id : r.item.id === id),
    )
    await api(staff + '/release', { version, enabled }, publisher)
  }
  async function admin(path, body, status) {
    if (!pg) return api(staff + path, body, auth, status)
    if (path === '/coupon' || path === '/programme') {
      const programme = path === '/programme'
      const live = programme ? body.visible : body.enabled
      if (!programme && body.id) await release(body.id, false)
      const result = await api(
        staff + path,
        { ...body, [programme ? 'visible' : 'enabled']: false },
        marketing,
        status,
      )
      if (live)
        await release(programme ? body.code : result.data.id, true, programme ? 'programme' : 'coupon')
      return result
    }
    if (path.startsWith('/remove-coupon')) return api(staff + path, body, marketing, status)
    if (path.startsWith('/access/')) return api(staff + path, { email: 'aino@example.com' }, auth, status)
    if (!path) {
      const lookup = async (email, area) => (await api(staff + '/lookup', { email, area }, auth)).data
      const { stays } = await lookup('aino@example.com')
      const { members } = await lookup(sampleMember.email, 'members')
      const { coupons } = (await api(staff, null, marketing)).data
      return { data: { members, stays, coupons } }
    }
    return api(staff + path, body, auth, status)
  }
  let member = sampleMember
  if (pg) {
    for (const coupon of sampleCoupons()) await admin('/coupon', coupon)
    const saved = await admin('/member', { email: sampleMember.email, tags: sampleMember.tags })
    member = { ...sampleMember, access: saved.data.access }
    await admin('/programme', event)
    const day = guestDate()
    await admin('/import', {
      csv: 'email,checkIn,checkOut,eventCode,tags\naino@example.com,' + day + ',' + day + ',JOULU26,vip',
      save: true,
    })
  }
  await check('', [publicListing])
  const snapshot = (await admin('')).data
  assert.equal(snapshot.coupons.length, 5)
  assert.doesNotMatch(JSON.stringify(snapshot.members), /access/i)
  const aino = snapshot.stays.find((s) => s.email === 'aino@example.com')
  assert.deepEqual(aino.tags, ['vip'])
  for (const path of ['/coupon', '/member', '/tags/' + aino.id, '/remove-coupon/1', '/rotate/1'])
    await api(staff + path, {}, '', 401)
  const credentials = { email: aino.email, access: (await admin('/access/' + aino.id)).data.access }
  const visit = (await api('visit/pajulahti', credentials)).cookie
  assert.doesNotMatch(JSON.stringify((await api('visit/pajulahti', null, visit)).data), /vip|tags/i)
  await check(visit, [publicListing, 'JOULU50'])
  const redeem = (c, cookie, status = 200, changes = {}) =>
    api(offers + '/use', { id: c.id, version: c.version, cashier: true, ...changes }, cookie, status)
  const getWallet = async (cookie) => (await api(offers, null, cookie)).data
  const eventCoupon = (await getWallet(visit)).offers.find((c) => c.code === 'JOULU50')
  await redeem(eventCoupon, '', 409)
  await redeem(eventCoupon, visit, 422, { cashier: false })
  await redeem(eventCoupon, visit, 422, { cashier: undefined })
  assert.deepEqual((await getWallet(visit)).used, [])
  const firstTime = Date.now()
  const uses = await Promise.all([redeem(eventCoupon, visit, 200, { usedAt: 0 }), redeem(eventCoupon, visit)])
  const receipt = uses.find((result) => !result.data.alreadyUsed).data
  assert.ok(receipt.usedAt >= firstTime && receipt.usedAt <= Date.now())
  assert.deepEqual(uses.find((result) => result.data.alreadyUsed).data, { ...receipt, alreadyUsed: true })
  assert.deepEqual(Object.keys(receipt).sort(), ['benefit', 'id', 'title', 'usedAt'])
  assert.deepEqual((await getWallet(visit)).used, [receipt])
  await check(visit, [publicListing])
  assert.deepEqual((await getWallet('')).used, [])
  await api('surveys/kisakallio/tags/' + aino.id, { tags: [] }, auth, 404)
  await admin('/tags/' + aino.id, { tags: ['STAFF'] })
  await check(visit, [publicListing, 'LOUNAS10'])
  await api(offers + '/login', { email: sampleMember.email, access: 'wrong' }, '', 403)
  const klubi = (await api(offers + '/login', member)).cookie
  await check(klubi, ['KAHVI15', 'KLUBI2', 'LOUNAS10'])
  if (pg) await api('offers/kisakallio', null, klubi, 404)
  else assert.deepEqual((await api('offers/kisakallio', null, klubi)).data.offers, [])
  const rule = sampleCoupons()[0]
  const added = (await admin('/coupon', { ...rule, audience: 'member', tags: ['VIP'], code: 'MEMBERONLY' }))
    .data
  await check(klubi, ['KAHVI15', 'KLUBI2', 'LOUNAS10', 'MEMBERONLY'])
  await check('', [publicListing])
  const special = (await getWallet(klubi)).offers.find((c) => c.id === added.id)
  await redeem(special, visit, 409)
  await admin('/coupon', { ...rule, id: added.id, audience: 'member', benefit: '50 %' })
  await redeem(special, klubi, 409)
  const revised = (await getWallet(klubi)).offers.find((c) => c.id === added.id)
  const secondPhone = (await api(offers + '/login', member)).cookie
  assert.notEqual(secondPhone, klubi)
  const secondCopy = (await getWallet(secondPhone)).offers.find((c) => c.id === added.id)
  const confirmations = await Promise.all([
    redeem(revised, klubi),
    redeem(secondCopy, secondPhone, 200, { usedAt: 1, member: 9999 }),
  ])
  const [saved] = confirmations.filter((r) => !r.data.alreadyUsed).map((r) => r.data)
  assert.equal(confirmations.filter((r) => r.data.alreadyUsed).length, 1)
  assert.deepEqual(confirmations.find((r) => r.data.alreadyUsed).data, { ...saved, alreadyUsed: true })
  assert.ok(saved.usedAt > 1)
  assert.deepEqual((await getWallet(secondPhone)).used, [saved])
  await redeem(secondCopy, '', 409)
  const newBrowser = (await api(offers + '/login', member)).cookie
  assert.deepEqual((await getWallet(newBrowser)).used, [saved])
  assert.ok(!(await getWallet(newBrowser)).offers.some((c) => c.id === added.id))
  assert.deepEqual((await redeem(secondCopy, newBrowser)).data, { ...saved, alreadyUsed: true })
  assert.equal(saved.benefit, '50 %')
  assert.deepEqual((await getWallet(klubi)).used, [saved])
  assert.deepEqual((await getWallet(visit)).used, [receipt])
  assert.deepEqual((await getWallet(klubi + '; ' + visit)).used, [saved, receipt])
  await admin('/coupon', { ...rule, id: added.id, enabled: false })
  await redeem(revised, klubi, 409)
  await admin('/remove-coupon/' + added.id, {})
  assert.deepEqual((await getWallet(klubi)).used, [saved])
  await admin('/member', { ...snapshot.members[0], tags: [] })
  await check(klubi, ['KAHVI15', 'KLUBI2'])
  await api(offers + '/logout', {}, klubi)
  await check(klubi, [publicListing])
  assert.deepEqual((await getWallet(klubi)).used, [])
  assert.deepEqual((await getWallet((await api(offers + '/login', member)).cookie)).used, [saved])
  const publicCoupon = (await getWallet('')).offers[0]
  let accountOffer
  if (pg) {
    assert.equal(publicCoupon.requiresLogin, true)
    for (const key of ['code', 'terms', 'version']) assert.ok(!(key in publicCoupon))
    accountOffer = (await getWallet(newBrowser)).offers.find((c) => c.id === publicCoupon.id)
    assert.equal(accountOffer.code, 'KAHVI15')
    assert.equal(accountOffer.browserOnly, false)
    await redeem(accountOffer, '', 401, { browserOnly: true, member: snapshot.members[0].id })
    await redeem(accountOffer, visit, 401)
    await redeem(accountOffer, klubi, 401)
    const now = Date.now()
    const results = await Promise.all([
      redeem(accountOffer, secondPhone, 200, { usedAt: 1 }),
      redeem(accountOffer, newBrowser, 200, { usedAt: 2 }),
    ])
    const accepted = results.filter((r) => !r.data.alreadyUsed)
    assert.equal(accepted.length, 1)
    const original = accepted[0].data
    assert.ok(original.usedAt >= now && original.usedAt <= Date.now())
    assert.deepEqual(results.find((r) => r.data.alreadyUsed).data, { ...original, alreadyUsed: true })
    const afterClearing = (await api(offers + '/login', member)).cookie
    await check(afterClearing, ['KLUBI2'])
    assert.deepEqual((await getWallet(afterClearing)).used, [original, saved])
    assert.deepEqual((await redeem(accountOffer, afterClearing)).data, { ...original, alreadyUsed: true })
    const stored = await owner.read((sql) =>
      sql.all('SELECT member,stay,used_at FROM coupon_uses WHERE coupon=?', accountOffer.id),
    )
    assert.deepEqual(stored, [{ member: snapshot.members[0].id, stay: null, used_at: original.usedAt }])
    assert.deepEqual((await getWallet(visit)).used, [receipt])
  } else {
    assert.equal(publicCoupon.browserOnly, true)
    assert.equal((await redeem(publicCoupon, '')).data.id, publicCoupon.id)
  }
  assert.deepEqual((await getWallet('')).used, [])
  const account = { email: 'account@example.com', tags: ['staff'] }
  const newMember = (await admin('/member', account)).data
  await admin('/member', account, 409)
  const login = async (access) => (await api(offers + '/login', { email: account.email, access })).cookie
  const first = await login(newMember.access)
  assert.deepEqual((await getWallet(first)).used, [])
  await check(first, ['KAHVI15', 'KLUBI2', 'LOUNAS10'])
  if (pg) {
    await redeem(accountOffer, first, 409)
    const own = (await getWallet(first)).offers.find((c) => c.id === accountOffer.id)
    assert.notEqual(own.version, accountOffer.version)
    const independent = (await redeem(own, first)).data
    assert.ok(!independent.alreadyUsed)
    assert.deepEqual((await getWallet(first)).used, [independent])
  }
  const fresh = (await admin('/rotate/' + newMember.id, {})).data
  await check(first, [publicListing])
  const renewed = await login(fresh.access)
  if (pg) await check(renewed, ['KLUBI2', 'LOUNAS10'])
  await admin('/remove-member/' + newMember.id, {})
  await check(renewed, [publicListing])
  await admin('/remove/' + aino.id, {})
  await admin('/remove-member/' + snapshot.members[0].id, {})
  assert.equal((await owner.read((sql) => sql.get('SELECT count(*) AS n FROM coupon_uses'))).n, 0)
  assert.equal(
    (await owner.read((sql) => sql.get('SELECT count(*) AS n FROM stay_tags WHERE stay=?', aino.id))).n,
    0,
  )
  await check(visit, [publicListing])
})
