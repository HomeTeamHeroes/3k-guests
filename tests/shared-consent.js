import assert from 'node:assert/strict'
import { digest } from '../surveyQueue.js'
import { blockedBy } from './shared-fixture.js'

// Hold the first write after it has locked the member. The other host must actually
// be waiting for that transaction before the fixture lets the first request finish.
async function queued(db, lock, start, follow) {
  let first, second
  await db.query('BEGIN')
  try {
    await db.query("SET LOCAL lock_timeout='5s'")
    await db.query(lock)
    first = start()
    const pid = await blockedBy(db, db.processID, 'relation', first)
    second = follow()
    await blockedBy(db, pid, 'transactionid', second)
  } finally {
    await db.query('ROLLBACK')
    await Promise.allSettled([first, second])
  }
  return Promise.all([first, second])
}

const sessions = 'LOCK TABLE klubi.klubi_sessions IN SHARE MODE'
const members = 'LOCK TABLE klubi.klubi_members IN SHARE MODE'
const marketing = (phone, marketing, status, cookie) =>
  phone.api(phone.offers + '/marketing', { lang: 'fi', marketing }, status, cookie)
const wallet = (phone) => phone.api(phone.offers)
const lookup = async (staff, id) => (await staff.api(staff.admin + 'lookup', { id })).members[0]
const cookies = (phone) => [...phone.cookies.values()].join('; ')
const unavailable = { error: 'unavailable' }
const invalidCode = { error: 'invalid-code' }
const wording = 'klubi-email-v1'

async function devices(desk, peer, email, marketing) {
  const phone = desk.browser(),
    other = peer.browser()
  assert.deepEqual(await phone.sign(email), { register: true })
  await phone.api(phone.offers + '/register', {
    email,
    firstName: 'Test',
    lastName: 'Member',
    terms: true,
    marketing,
    remember: false,
    lang: 'en',
  })
  const { id } = (await wallet(phone)).account
  assert.deepEqual(await other.sign(email), { ok: true })
  assert.equal((await wallet(other)).account.id, id)
  const { profile } = await lookup(peer, id)
  assert.equal(profile.marketing, marketing)
  assert.deepEqual(profile.consents, [
    { granted: marketing, source: 'registration', lang: 'en', at: profile.registeredAt, wording },
  ])
  return { phone, other, id, profile }
}

async function history(db, id) {
  // Two historical uses of the same local number, independent of any currently active offers.
  await db.query(
    `
    INSERT INTO klubi.coupon_uses(campus,coupon,member,used_at,title,benefit)
    SELECT campus,42,$1,CASE WHEN campus='pajulahti' THEN 100 ELSE 200 END,
      json_build_object('en',campus),campus FROM klubi.binding`,
    [id],
  )
  return async (phone) => {
    const receipts = [
      { campus: 'kisakallio', title: { en: 'kisakallio' }, usedAt: 200 },
      { campus: 'pajulahti', title: { en: 'pajulahti' }, usedAt: 100 },
    ]
    const { account, used } = await wallet(phone)
    assert.equal(account.id, id)
    assert.deepEqual(account.receipts, receipts)
    const { title, usedAt } = receipts.find((r) => r.campus === phone.campus)
    assert.deepEqual(used, [{ id: 42, title, usedAt, benefit: phone.campus }])
    return account
  }
}

async function assertOldSessionsDenied(db, id, phone, other, remaining) {
  const result = await db.query('SELECT count(*) AS n FROM klubi.klubi_sessions WHERE member=$1', [id])
  assert.equal(result.rows[0].n, remaining)
  for (const old of [phone, other]) {
    assert.equal((await wallet(old)).member, null)
    assert.deepEqual(await marketing(old, true, 401), unavailable)
  }
}

async function replacement(db, desk, peer, email, actor, granted) {
  const before = email()
  const { phone, other, id, profile: original } = await devices(desk, peer, before, granted)
  const checkHistory = await history(db, id)
  const pending = peer.browser()
  const stale = await pending.issue(before)
  const path = desk.admin + 'change-email'
  const change = { id, revision: 0, checked: true, lang: 'en', email: email() }
  await desk.api(path, { ...change, checked: false }, 422)
  const taken = (await lookup(peer, 1)).email
  assert.deepEqual(await desk.api(path, { ...change, email: taken }, 409), { error: 'duplicate' })
  await desk.api(path, change)
  const { code } = await desk.api(desk.offers + '/test-inbox', {})
  const wrong = code === '000000' ? '111111' : '000000'
  assert.deepEqual(await desk.api(path, { ...change, code: wrong }, 403), invalidCode)
  assert.equal((await lookup(desk, id)).email, before)
  // SHARE permits the old session read while holding up DELETE after the email update.
  const start = Date.now()
  const [changed, denied] = await queued(
    db,
    sessions,
    () => desk.api(path, { ...change, code }),
    () => marketing(other, true, 401),
  )
  assert.equal(changed.simulatedNotice.to, before)
  assert.deepEqual(denied, unavailable)
  await assertOldSessionsDenied(db, id, phone, other, 0)
  assert.deepEqual(await pending.api(pending.offers + '/verify', stale, 403), invalidCode)
  assert.deepEqual(await desk.api(path, { ...change, email: email() }, 409), { error: 'changed' })
  const {
    rows: [stored],
  } = await db.query('SELECT email,profile FROM klubi.klubi_members WHERE id=$1', [id])
  assert.equal(stored.email, change.email)
  const { verifiedAt, audit, consents } = stored.profile
  assert.ok(verifiedAt >= start && verifiedAt <= Date.now())
  const expected = [...original.consents]
  if (granted) {
    assert.ok(consents[1].at >= start && consents[1].at <= Date.now())
    expected.push({ granted: false, source: 'email-change', at: consents[1].at, wording })
  }
  assert.ok(audit[0].at >= start && audit[0].at <= Date.now())
  assert.deepEqual(stored.profile, {
    ...original,
    verifiedAt,
    marketing: false,
    consents: expected,
    revision: 1,
    securityVersion: 1,
    audit: [{ at: audit[0].at, action: 'email-change', actor, previousEmail: before }],
  })
  assert.deepEqual((await lookup(peer, id)).profile, stored.profile)
  // Shared activity records authorized attempts. The profile above records the completed change.
  const activity = await db.query(
    `SELECT DISTINCT campus,actor FROM klubi.activity
     WHERE subject=$1 AND action='/api/surveys/:campus/klubi/change-email'`,
    [String(id)],
  )
  assert.deepEqual(activity.rows, [{ campus: desk.campus, actor }])
  assert.deepEqual((await desk.api(desk.admin + 'lookup', { email: before })).members, [])
  // A new sign-up grant for the released address must not reopen the original account.
  assert.deepEqual(await phone.sign(before), { register: true })
  assert.equal((await wallet(phone)).member, null)
  await other.sign(change.email)
  assert.equal((await checkHistory(other)).marketing, false)
  assert.deepEqual(await marketing(other, true), { ok: true })
  assert.equal((await lookup(desk, id)).profile.marketing, true)
}

async function recovery(db, desk, peer, address, granted) {
  const { phone, other, id } = await devices(desk, peer, address, true)
  const checkHistory = await history(db, id)
  if (!granted) await marketing(phone, false)
  const original = await lookup(peer, id)
  const pending = peer.browser(),
    fresh = desk.browser()
  const stale = await pending.issue(address)
  const proof = await fresh.issue(address, 'recover')
  const challenge = cookies(fresh)
  const verify = fresh.offers + '/verify'
  const [recovered, denied] = await queued(
    db,
    sessions,
    () => fresh.api(verify, proof),
    () => marketing(other, !granted, 401),
  )
  assert.deepEqual(recovered, { ok: true })
  assert.deepEqual(denied, unavailable)
  await assertOldSessionsDenied(db, id, phone, other, 1)
  assert.deepEqual(await pending.api(pending.offers + '/verify', stale, 403), invalidCode)
  assert.deepEqual(await fresh.api(verify, proof, 403, challenge), invalidCode)
  assert.equal((await checkHistory(fresh)).marketing, granted)
  assert.deepEqual(await lookup(peer, id), {
    ...original,
    profile: { ...original.profile, securityVersion: 1 },
  })
}

async function preferences(db, desk, peer, address) {
  const { phone, other, id, profile } = await devices(desk, peer, address, false)
  // Allow the first SELECT FOR UPDATE, hold its profile UPDATE and observe the second row wait.
  const start = Date.now()
  await queued(
    db,
    members,
    () => marketing(phone, true),
    () => marketing(other, true),
  )
  const granted = await lookup(peer, id)
  assert.equal(granted.profile.revision, 1)
  assert.equal(granted.profile.marketing, true)
  await marketing(phone, true)
  assert.deepEqual(await lookup(desk, id), granted)
  await queued(
    db,
    members,
    () => marketing(phone, false),
    () => marketing(other, true),
  )
  await marketing(other, false)
  const withdrawn = await lookup(desk, id)
  const consents = [...profile.consents]
  for (const granted of [true, false, true, false]) {
    const { at } = withdrawn.profile.consents[consents.length]
    assert.ok(at >= start && at <= Date.now())
    consents.push({ granted, source: 'account', at, lang: 'fi', wording })
  }
  assert.deepEqual(withdrawn.profile, { ...profile, revision: 4, marketing: false, consents })
  assert.equal((await wallet(phone)).account.marketing, false)
  assert.equal((await wallet(other)).account.marketing, false)
}

// Logout and expiry can invalidate a session without changing the member row.
async function invalidateWhileWaiting(db, id, phone, choice, invalidate) {
  let pending
  await db.query('BEGIN')
  try {
    await db.query("SET LOCAL lock_timeout='5s'")
    await db.query('SELECT id FROM klubi.klubi_members WHERE id=$1 FOR UPDATE', [id])
    pending = marketing(phone, choice, 401)
    await blockedBy(db, db.processID, 'transactionid', pending)
    await invalidate()
    await db.query('COMMIT')
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    await Promise.allSettled([pending])
  }
  assert.deepEqual(await pending, unavailable)
}

async function logout(db, desk, peer, address) {
  const { phone, other, id, profile } = await devices(desk, peer, address, false)
  const old = cookies(phone)
  await phone.api(phone.offers + '/logout', {})
  assert.deepEqual(await marketing(phone, true, 401, old), unavailable)
  assert.equal((await wallet(other)).account.id, id)
  await phone.sign(address)
  await invalidateWhileWaiting(db, id, other, true, () => phone.api(phone.offers + '/logout-all', {}))
  await assertOldSessionsDenied(db, id, phone, other, 0)
  assert.deepEqual((await lookup(desk, id)).profile, profile)
}

async function reception(db, desk, peer, address, actor) {
  const { phone, other, id, profile } = await devices(desk, peer, address, false)
  const path = desk.admin + 'edit'
  const [result, denied] = await queued(
    db,
    sessions,
    () => desk.api(path, { id, revision: 0, revoke: true }),
    () => marketing(other, true, 401),
  )
  assert.deepEqual(result, { ok: true })
  assert.deepEqual(denied, unavailable)
  await assertOldSessionsDenied(db, id, phone, other, 0)
  await desk.api(path, { id, revision: 1, suspended: true })
  const attempt = await other.issue(address)
  assert.deepEqual(await other.api(other.offers + '/verify', attempt, 403), { error: 'reception' })
  await desk.api(path, { id, revision: 2, suspended: false })
  assert.deepEqual(await phone.sign(address), { ok: true })
  assert.equal((await wallet(phone)).account.id, id)
  const current = (await lookup(peer, id)).profile
  assert.deepEqual(current.consents, profile.consents)
  assert.equal(current.marketing, false)
  assert.equal(current.securityVersion, 3)
  assert.deepEqual(
    current.audit.map((e) => [e.action, e.actor]),
    [
      ['sign-out', actor],
      ['suspend', actor],
      ['reactivate', actor],
    ],
  )
}

async function expiry(db, desk, peer, address) {
  const { phone, other, id, profile } = await devices(desk, peer, address, false)
  const pending = peer.browser()
  const stale = await pending.issue(address)
  const prefix = 'klubi:' + digest(peer.campus + ':' + address) + ':%'
  assert.equal(
    (await db.query('UPDATE klubi.login_limits SET expires=0 WHERE bucket LIKE $1', [prefix])).rowCount,
    1,
  )
  assert.deepEqual(await pending.api(pending.offers + '/verify', stale, 403), invalidCode)
  // Even an identical preference must be authorized at the end of the wait.
  await invalidateWhileWaiting(db, id, other, false, async () => {
    const expired = await db.query('UPDATE klubi.klubi_sessions SET expires=$2 WHERE member=$1', [
      id,
      Date.now(),
    ])
    assert.equal(expired.rowCount, 2)
  })
  await assertOldSessionsDenied(db, id, phone, other, 2)
  assert.deepEqual((await lookup(desk, id)).profile, profile)
}

export async function checkSharedConsent(t, db, clients, email, actor) {
  for (const [i, desk] of clients.entries()) {
    const peer = clients[1 - i]
    for (const granted of [true, false]) {
      const state = granted ? 'on' : 'off'
      await t.test(
        `${desk.campus} email change with marketing ${state} rejects a queued ${peer.campus} opt-in`,
        () => replacement(db, desk, peer, email, actor, granted),
      )
      await t.test(
        `${desk.campus} recovery keeps marketing ${state} and rejects a queued ${peer.campus} change`,
        () => recovery(db, desk, peer, email(), granted),
      )
    }
    await t.test(desk.campus + ' serializes duplicate and opposing preferences with ' + peer.campus, () =>
      preferences(db, desk, peer, email()),
    )
    await t.test(
      desk.campus + ' single logout preserves the peer and logout-all rejects its queued opt-in',
      () => logout(db, desk, peer, email()),
    )
    await t.test(desk.campus + ' reception revokes queued consent and can suspend and reactivate', () =>
      reception(db, desk, peer, email(), actor),
    )
    await t.test(desk.campus + ' and ' + peer.campus + ' reject expired sessions and a stale code', () =>
      expiry(db, desk, peer, email()),
    )
  }
}
