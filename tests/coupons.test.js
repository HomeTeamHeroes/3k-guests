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
async function check(cookie, expected) {
  const { data } = await api(offers, null, cookie)
  assert.deepEqual(data.offers.map((c) => c.code).sort(), expected.sort())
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
      if (!programme && body.id && !live) await release(body.id, false)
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
  await check('', ['KAHVI15'])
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
  await check(visit, ['KAHVI15', 'JOULU50'])
  await api('surveys/kisakallio/tags/' + aino.id, { tags: [] }, auth, 404)
  await admin('/tags/' + aino.id, { tags: ['STAFF'] })
  await check(visit, ['KAHVI15', 'LOUNAS10'])
  await api(offers + '/login', { email: sampleMember.email, access: 'wrong' }, '', 403)
  const klubi = (await api(offers + '/login', member)).cookie
  await check(klubi, ['KAHVI15', 'KLUBI2', 'LOUNAS10'])
  if (pg) await api('offers/kisakallio', null, klubi, 404)
  else assert.deepEqual((await api('offers/kisakallio', null, klubi)).data.offers, [])
  const rule = sampleCoupons()[0]
  const added = (await admin('/coupon', { ...rule, audience: 'member', tags: ['VIP'], code: 'MEMBERONLY' }))
    .data
  await check(klubi, ['KAHVI15', 'KLUBI2', 'LOUNAS10', 'MEMBERONLY'])
  await check('', ['KAHVI15'])
  await admin('/coupon', { ...rule, id: added.id, enabled: false })
  await admin('/remove-coupon/' + added.id, {})
  await admin('/member', { ...snapshot.members[0], tags: [] })
  await check(klubi, ['KAHVI15', 'KLUBI2'])
  await api(offers + '/logout', {}, klubi)
  await check(klubi, ['KAHVI15'])
  const account = { email: 'account@example.com', tags: ['staff'] }
  const newMember = (await admin('/member', account)).data
  await admin('/member', account, 409)
  const login = async (access) => (await api(offers + '/login', { email: account.email, access })).cookie
  const first = await login(newMember.access)
  await check(first, ['KAHVI15', 'KLUBI2', 'LOUNAS10'])
  const fresh = (await admin('/rotate/' + newMember.id, {})).data
  await check(first, ['KAHVI15'])
  const renewed = await login(fresh.access)
  await admin('/remove-member/' + newMember.id, {})
  await check(renewed, ['KAHVI15'])
  await admin('/remove/' + aino.id, {})
  assert.equal(
    (await owner.read((sql) => sql.get('SELECT count(*) AS n FROM stay_tags WHERE stay=?', aino.id))).n,
    0,
  )
  await check(visit, ['KAHVI15'])
})
