import assert from 'node:assert/strict'
import { digest } from '../surveyQueue.js'
import { queued } from './shared-fixture.js'

// Pause registration or replacement after writing the address but before session changes commit.
const sessions = 'LOCK TABLE klubi.klubi_sessions IN SHARE MODE'
// Hold a confirmation's SHARE ROW EXCLUSIVE request. An ordinary writer is compatible
// with the fixture's lock but must queue behind that confirmation in PostgreSQL.
const imports = 'LOCK TABLE klubi.klubi_members IN ROW EXCLUSIVE MODE'
const guest = (host) => host.browser('192.0.2.2')
const wallet = (phone) => phone.api(phone.offers)
const lookup = async (desk, email) => (await desk.api(desk.admin + 'lookup', { email })).members
const changed = { error: 'changed' }
const invalid = { error: 'invalid-code' }

async function grant(phone, email, marketing, proof) {
  const challenge = proof ?? (await phone.issue(email))
  assert.deepEqual(await phone.api(phone.offers + '/verify', challenge), { register: true })
  const cookie = [...phone.cookies.values()].join('; ')
  const form = {
    email,
    firstName: 'Guest',
    lastName: phone.campus,
    lang: 'en',
    marketing,
    terms: true,
    remember: false,
  }
  // Replay the actual grant even if a successful registration has cleared the browser cookie.
  return (status = 200) => phone.api(phone.offers + '/register', form, status, cookie)
}

async function member(db, desks, email) {
  const { rows } = await db.query(
    `SELECT id,email,external_id,profile,
      (SELECT count(*) FROM klubi.klubi_sessions WHERE member=m.id) AS sessions
     FROM klubi.klubi_members m WHERE lower(trim(email))=$1`,
    [email],
  )
  assert.equal(rows.length, 1)
  const [stored] = rows
  assert.equal(stored.email, email)
  for (const desk of desks) {
    const records = await lookup(desk, email)
    assert.equal(records.length, 1)
    assert.equal(records[0].id, stored.id)
    assert.equal(records[0].external_id, stored.external_id)
    assert.deepEqual(records[0].profile, stored.profile)
  }
  return stored
}

function registered(stored, phone, marketing) {
  const { registeredAt: at } = stored.profile
  assert.ok(Number.isSafeInteger(at) && at > 0)
  assert.equal(stored.sessions, 1)
  assert.equal(stored.external_id, null)
  assert.deepEqual(stored.profile, {
    firstName: 'Guest',
    lastName: phone.campus,
    registeredAt: at,
    verifiedAt: at,
    marketing,
    terms: { version: 'preview-v1', lang: 'en', at },
    consents: [{ source: 'registration', granted: marketing, wording: 'klubi-email-v1', lang: 'en', at }],
  })
}

function row(email, source) {
  return {
    externalId: email.split('@')[0],
    email,
    firstName: 'Imported',
    lastName: source,
    registeredAt: '2024-12-01T10:00:00Z',
    marketing: source === 'api' ? 'granted' : 'withdrawn',
    marketingAt: '2025-01-02T10:00:00Z',
    wording: 'original-' + source,
  }
}

function batch(source, rows) {
  if (source === 'api') return { rows }
  const keys = Object.keys(rows[0])
  return {
    csv: [keys, ...rows.map((entry) => keys.map((key) => entry[key]))].map((r) => r.join(',')).join('\n'),
  }
}

async function preview(desk, source, rows, skipped = 0) {
  const path = desk.admin + 'import'
  const input = batch(source, rows)
  const { version, ...result } = await desk.api(path, input)
  assert.deepEqual(result, { add: rows.length - skipped, skipped, errors: [] })
  assert.match(version, /^[a-f0-9]{64}$/)
  return async (status = 200) => {
    const response = await desk.api(path, { ...input, confirm: version }, status)
    assert.deepEqual(response, status === 200 ? { ...result, committed: true } : changed)
    return response
  }
}

function imported(stored, entry, source, actor) {
  const { firstName, lastName, registeredAt, marketingAt, wording, externalId } = entry
  const granted = entry.marketing === 'granted'
  const at = stored.profile.audit[0].at
  assert.ok(Number.isSafeInteger(at) && at > 0)
  assert.equal(stored.sessions, 0)
  assert.equal(stored.external_id, externalId)
  assert.deepEqual(stored.profile, {
    firstName,
    lastName,
    registeredAt: Date.parse(registeredAt),
    marketing: granted,
    consents: [{ source, granted, wording, at: Date.parse(marketingAt) }],
    revision: 1,
    audit: [{ at, action: 'import-' + source, actor }],
  })
}

async function twoRegistrations(db, desk, peer, email, marketing) {
  const first = guest(desk),
    second = guest(peer)
  const address = email()
  const padded = ' ' + address.toUpperCase() + ' '
  const left = await first.issue(padded)
  const right = await second.issue(address)
  const register = await grant(first, padded, marketing, left)
  const competing = await grant(second, address, !marketing, right)
  const result = await queued(db, sessions, register, () => competing(409))
  assert.deepEqual(result, [{ ok: true }, changed])
  for (const replay of [register, competing]) assert.deepEqual(await replay(403), invalid)
  const winner = await member(db, [desk, peer], address)
  registered(winner, first, marketing)
  assert.equal((await wallet(first)).account.id, winner.id)
  assert.equal((await wallet(second)).member, null)
  assert.deepEqual(await second.sign(address), { ok: true })
  assert.equal((await wallet(second)).account.id, winner.id)
  assert.deepEqual(await member(db, [desk, peer], address), { ...winner, sessions: 2 })
}

async function registrationImport(db, desk, peer, email, source, importFirst, actor) {
  const phone = guest(desk)
  const address = email()
  const entry = row(address, source),
    extra = row(email(), source)
  const register = await grant(phone, address, source !== 'api')
  const confirm = await preview(peer, source, importFirst ? [entry] : [extra, entry])
  const desks = [desk, peer]
  if (importFirst) {
    const [, denied] = await queued(db, imports, confirm, () => register(409), 'relation')
    assert.deepEqual(denied, changed)
    assert.deepEqual(await register(403), invalid)
    assert.equal((await wallet(phone)).member, null)
    const winner = await member(db, desks, address)
    imported(winner, entry, source, actor)
    assert.deepEqual(await phone.sign(address), { ok: true })
    assert.equal((await wallet(phone)).account.id, winner.id)
    const stored = await member(db, desks, address)
    const { verifiedAt, ...profile } = stored.profile
    assert.ok(Number.isSafeInteger(verifiedAt) && verifiedAt > 0)
    assert.deepEqual(profile, winner.profile)
  } else {
    await queued(db, sessions, register, () => confirm(409), 'relation')
    const winner = await member(db, desks, address)
    registered(winner, phone, source !== 'api')
    assert.equal((await wallet(phone)).account.id, winner.id)
    // Never auto-link an external ID to a self-registered address.
    for (const format of ['api', 'csv']) {
      const input = batch(format, [extra, entry])
      assert.deepEqual(await peer.api(peer.admin + 'import', input), {
        add: 1,
        skipped: 0,
        errors: [{ row: 2, reason: 'conflict' }],
      })
    }
    assert.deepEqual(await lookup(desk, extra.email), [])
    assert.deepEqual(await member(db, desks, address), winner)
  }
}

async function twoImports(db, desk, peer, email, source, conflicts, actor) {
  const other = source === 'api' ? 'csv' : 'api'
  const entry = row(email(), source)
  const repeat = row(entry.email, other)
  const extra = row(email(), other)
  const alternate = row(email(), other)
  const rows = conflicts
    ? [
        extra,
        { ...alternate, externalId: entry.externalId },
        { ...repeat, externalId: alternate.externalId, email: entry.email.toUpperCase() },
      ]
    : [extra, repeat]
  const first = await preview(desk, source, [entry])
  const second = await preview(peer, other, rows)
  await queued(db, imports, first, () => second(409), 'relation')
  const desks = [desk, peer]
  const winner = await member(db, desks, entry.email)
  imported(winner, entry, source, actor)
  assert.deepEqual(await lookup(desk, extra.email), [])
  if (conflicts) {
    assert.deepEqual(await lookup(peer, alternate.email), [])
    assert.deepEqual(await peer.api(peer.admin + 'import', batch(other, rows)), {
      add: 1,
      skipped: 0,
      errors: [
        { row: 2, reason: 'conflict' },
        { row: 3, reason: 'conflict' },
      ],
    })
  } else {
    // Same pair, different profile and consent. A fresh confirmation may only skip it.
    const skip = await preview(peer, other, [repeat], 1)
    await skip()
  }
  await first(409)
  assert.deepEqual(await member(db, desks, entry.email), winner)
}

async function replacement(db, desk, peer, email, source, replaceFirst, actor) {
  const old = email(),
    next = email()
  const original = guest(desk),
    challenger = guest(peer)
  const create = await grant(original, old, true)
  await create()
  const { id } = (await wallet(original)).account
  await db.query(
    `INSERT INTO klubi.coupon_uses(campus,coupon,member,used_at,title,benefit)
     VALUES($1,77,$2,123,'{"en":"Original"}','10%')`,
    [peer.campus, id],
  )
  const [before] = await lookup(desk, old)
  const change = { id, revision: 0, email: next, lang: 'fi', checked: true }
  const path = desk.admin + 'change-email'
  await desk.api(path, change)
  const { code } = await desk.api(desk.offers + '/test-inbox', {})
  const replace = (status) => desk.api(path, { ...change, code }, status)
  const importing = source !== 'registration'
  const entry = importing && row(next, source)
  const compete = importing ? await preview(peer, source, [entry]) : await grant(challenger, next, false)
  const desks = [desk, peer]
  if (!replaceFirst) {
    const [, denied] = importing
      ? await queued(db, imports, compete, () => replace(409), 'relation')
      : await queued(db, sessions, compete, () => replace(409))
    assert.deepEqual(denied, { error: 'duplicate' })
    assert.deepEqual(await lookup(peer, old), [before])
    assert.equal((await wallet(original)).account.id, id)
    const winner = await member(db, desks, next)
    assert.notEqual(winner.id, id)
    assert.deepEqual((await lookup(desk, next))[0].receipts, [])
    if (importing) imported(winner, entry, source, actor)
    else {
      registered(winner, challenger, false)
      assert.equal((await wallet(challenger)).account.id, winner.id)
    }
  } else {
    const [result, denied] = await queued(
      db,
      sessions,
      () => replace(200),
      () => compete(409),
      importing ? 'relation' : 'transactionid',
    )
    assert.equal(result.simulatedNotice.to, old)
    assert.deepEqual(denied, changed)
    assert.deepEqual(await lookup(peer, old), [])
    for (const phone of [original, challenger]) assert.equal((await wallet(phone)).member, null)
    const winner = await member(db, desks, next)
    assert.equal(winner.id, id)
    assert.equal(winner.sessions, 0)
    assert.equal(winner.external_id, null)
    assert.equal(winner.profile.marketing, false)
    assert.deepEqual(winner.profile.consents[0], before.profile.consents[0])
    assert.equal(winner.profile.consents[1].source, 'email-change')
    assert.deepEqual((await lookup(peer, next))[0].receipts, before.receipts)
  }
  if (!importing) assert.deepEqual(await compete(403), invalid)
  // Both authorized staff attempts and consumption of the accepted challenge must commit.
  const activity = await db.query(
    `SELECT campus,actor FROM klubi.activity
     WHERE subject=$1 AND action='/api/surveys/:campus/klubi/change-email'`,
    [String(id)],
  )
  assert.deepEqual(activity.rows, Array(2).fill({ campus: desk.campus, actor }))
  const prefix = 'klubi:' + digest(desk.campus + ':' + next) + ':%'
  assert.equal(
    (await db.query('SELECT 1 FROM klubi.login_limits WHERE bucket LIKE $1', [prefix])).rowCount,
    0,
  )
}

export async function checkSharedRegistration(t, db, clients, email, actor) {
  for (const [i, desk] of clients.entries()) {
    const peer = clients[1 - i]
    await t.test(`${desk.campus} wins concurrent registration for one normalized address`, () =>
      twoRegistrations(db, desk, peer, email, i === 0),
    )
    for (const source of ['api', 'csv']) {
      for (const first of [true, false]) {
        await t.test(
          `${desk.campus} registration ${first ? 'loses to' : 'wins against'} ${peer.campus} ${source} import`,
          () => registrationImport(db, desk, peer, email, source, first, actor),
        )
      }
      for (const conflicts of [false, true]) {
        const scenario = conflicts ? 'conflicting IDs and addresses' : 'a stale matching pair'
        await t.test(`${desk.campus} ${source} wins concurrent API and CSV imports with ${scenario}`, () =>
          twoImports(db, desk, peer, email, source, conflicts, actor),
        )
      }
    }
    for (const source of ['registration', 'api', 'csv']) {
      for (const first of [true, false]) {
        const race = first ? 'wins against' : 'loses to'
        await t.test(`${desk.campus} verified replacement ${race} ${peer.campus} ${source}`, () =>
          replacement(db, desk, peer, email, source, first, actor),
        )
      }
    }
  }
}
