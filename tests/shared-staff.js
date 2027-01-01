import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { URI } from 'otpauth'
import { digest } from '../surveyQueue.js'
import { blockedBy } from './shared-fixture.js'
import { checkRoles } from './shared-roles.js'

export async function enrollStaff(db, factor, username) {
  const code = randomUUID()
  const enrollment = factor.enroll(username)
  await db.query('INSERT INTO klubi.auth(username,setup,setup_expires,mfa_secret) VALUES($1,$2,$3,$4)', [
    username,
    digest(code),
    Date.now() + 3600000,
    enrollment.encrypted,
  ])
  return { code, password: randomUUID(), totp: URI.parse(enrollment.uri) }
}

const roles = ['editor', 'marketing', 'publisher', 'reception', 'export-lead']
const invalid = { error: 'login' }
const overrides = { role: 'staging-admin', publish: true, coupon_editor: true, shared: true, export: true }

async function sessions(db, username) {
  const { rows } = await db.query('SELECT campus FROM klubi.sessions WHERE username=$1 ORDER BY campus', [
    username,
  ])
  return rows.map(({ campus }) => campus)
}

// Each person has one enrollment, two different grants and two independent login cookies.
export async function signInPair(db, factor, hosts, grants, activationHost) {
  const username = randomUUID() + '@staff.example.invalid'
  const { password, code, totp } = await enrollStaff(db, factor, username)
  const pair = hosts.map((host, i) => ({ ...host.browser('192.0.2.4'), username, role: grants[i] }))
  for (const { campus, role } of pair)
    await db.query('INSERT INTO klubi.staff_grants(username,campus,staff_role) VALUES($1,$2,$3)', [
      username,
      campus,
      role,
    ])
  const checkMfa = activationHost !== undefined
  const [a, b] = activationHost === 1 ? [pair[1], pair[0]] : pair
  const login = { username, password, ...overrides }
  if (checkMfa) await a.api('login', { ...login, code }, 401)
  const otp = totp.generate()
  await a.api('login', { ...login, code, otp })
  if (checkMfa) {
    await b.api('login', login, 401)
    await b.api('login', { ...login, otp }, 401)
    assert.deepEqual(await sessions(db, username), [a.campus])
  }
  await b.api('login', { ...login, otp: totp.generate({ timestamp: Date.now() + 30000 }) })
  assert.deepEqual(await sessions(db, username), hosts.map((h) => h.campus).sort())
  for (const [local, other] of [
    [a, b],
    [b, a],
  ]) {
    const state = await local.api('session')
    assert.equal(state.role, local.role)
    assert.equal(state.campus, local.campus)
    assert.equal(state.campusSwitch, grants.every((role) => role === 'staging-admin') ? true : undefined)
    await rejectForeignCookie(local, other)
  }
  return pair
}

async function rejectForeignCookie(local, other) {
  const foreign = [...other.cookies.values()].join('; ')
  assert.ok(foreign)
  assert.deepEqual(await local.api('docs/' + local.campus, undefined, 401, foreign), invalid)
  assert.deepEqual(await local.api('surveys/' + local.campus, undefined, 401, foreign), invalid)
}

// Bound the operator's own wait in case a request already holds a shared grant lock.
async function changeAccess(db, change) {
  await db.query('BEGIN')
  try {
    await db.query("SET LOCAL lock_timeout='5s'")
    assert.equal((await change()).rowCount, 1)
    await db.query('COMMIT')
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  }
}

// The campus write lock comes before the final shared authorization check.
// Observe the wait from the shared database on the same disposable cluster.
async function queuedWrite(db, host, lock, request, change) {
  let pending
  try {
    await host.owner.write(async (sql) => {
      await sql.run("SET LOCAL lock_timeout='5s'")
      const { pid } = await sql.get('SELECT pg_backend_pid() AS pid')
      if (lock === 'transactionid') await sql.get('SELECT id FROM docs WHERE id=? FOR UPDATE', host.campus)
      else await sql.get('SELECT pg_advisory_xact_lock(301,1)')
      pending = request()
      await blockedBy(db, pid, lock, pending)
      await changeAccess(db, change)
    })
  } finally {
    await Promise.allSettled([pending])
  }
  assert.deepEqual(await pending, invalid)
}

async function revokeWrite(db, factor, host, peer, email, role) {
  const [user, other] = await signInPair(db, factor, [host, peer], [role, 'editor'])
  const { username, api, campus } = user
  const path = 'docs/' + campus
  const peerPath = 'docs/' + peer.campus
  const current = await other.api(peerPath)
  if (role === 'publisher') {
    const state = await api(path)
    await queuedWrite(
      db,
      host,
      'transactionid',
      () => api(path + '/publish', state, 401),
      () =>
        db.query("UPDATE klubi.staff_grants SET staff_role='editor' WHERE username=$1 AND campus=$2", [
          username,
          campus,
        ]),
    )
    const after = await host.api(path)
    assert.equal(after.version, state.version)
    assert.deepEqual(after.history, state.history)
  } else {
    const address = email()
    const batch = {
      rows: [{ externalId: randomUUID(), email: address, firstName: 'Test', lastName: 'Pending' }],
    }
    const url = user.admin + 'import'
    const { version } = await api(url, batch)
    assert.match(version, /^[a-f0-9]{64}$/)
    await queuedWrite(
      db,
      host,
      'advisory',
      () => api(url, { ...batch, confirm: version }, 401),
      () => db.query('DELETE FROM klubi.staff_grants WHERE username=$1 AND campus=$2', [username, campus]),
    )
    assert.equal((await db.query('SELECT id FROM klubi.klubi_members WHERE email=$1', [address])).rowCount, 0)
  }
  assert.deepEqual(await sessions(db, username), [peer.campus])
  assert.deepEqual(await api(path, undefined, 401), invalid)
  assert.equal((await other.api(peerPath)).version, current.version)
  // Only the reception preview was authorized. The blocked writes never reached their handlers.
  const attempts = await db.query('SELECT campus,action FROM klubi.activity WHERE actor=$1', [username])
  assert.deepEqual(
    attempts.rows,
    role === 'publisher' ? [] : [{ campus, action: '/api/surveys/:campus/klubi/import' }],
  )
}

// Permit the initial identity read but hold the final locking read until
// the operator commits the change. The same lock gates switch acceptance.
export async function changeDuringAuthorization(db, request, change) {
  let pending
  try {
    await changeAccess(db, async () => {
      await db.query('LOCK TABLE klubi.sessions IN EXCLUSIVE MODE')
      pending = request()
      await blockedBy(db, db.processID, 'relation', pending)
      return change()
    })
  } finally {
    await Promise.allSettled([pending])
  }
  return pending
}

async function disableDuringExport(db, factor, host, peer, campaign) {
  const [user, other] = await signInPair(db, factor, [host, peer], ['export-lead', 'publisher'])
  const { username, campus, api } = user
  const exportPath = 'surveys/' + campus + '/export'
  const peerPath = 'docs/' + peer.campus
  assert.ok((await api(exportPath, { campaign })).csv)
  await other.api(peerPath)
  const result = await changeDuringAuthorization(
    db,
    () => api(exportPath, { campaign }, 401),
    () => db.query('UPDATE klubi.auth SET disabled=true WHERE username=$1', [username]),
  )
  assert.deepEqual(result, invalid)
  assert.deepEqual(await sessions(db, username), [])
  assert.deepEqual(await api(exportPath, { campaign }, 401), invalid)
  assert.deepEqual(await other.api(peerPath, undefined, 401), invalid)
  const attempts = await db.query('SELECT campus,action FROM klubi.activity WHERE actor=$1', [username])
  assert.deepEqual(attempts.rows, [{ campus, action: '/api/surveys/:campus/export' }])
}

export async function checkSharedStaff(t, db, clients, factor, email, admin) {
  const teams = clients.map((host) => ({ 'staging-admin': { ...host, username: admin } }))
  for (const [i, role] of roles.entries()) {
    const grants = [role, roles[(i + 1) % roles.length]]
    await t.test('Shared MFA, replay and host cookies for ' + grants.join(' / '), async () => {
      const users = await signInPair(db, factor, clients, grants, i % 2)
      users.forEach((user, j) => {
        teams[j][user.role] = user
      })
    })
  }
  for (const [i, host] of clients.entries()) {
    const peer = clients[1 - i]
    await rejectForeignCookie(host, peer)
    const { campaign } = await checkRoles(t, db, host, peer, teams[i], email)
    await t.test(host.campus + ' role change cancels a queued publication', () =>
      revokeWrite(db, factor, host, peer, email, 'publisher'),
    )
    await t.test(host.campus + ' grant removal cancels a queued Klubi import', () =>
      revokeWrite(db, factor, host, peer, email, 'reception'),
    )
    await t.test(host.campus + ' central disable stops a queued export and both host sessions', () =>
      disableDuringExport(db, factor, host, peer, campaign),
    )
  }
}
