import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { digest } from '../surveyQueue.js'
import { queued } from './shared-fixture.js'
import { signInPair, changeDuringAuthorization } from './shared-staff.js'

const offer = 'admin-switch/offer'
const accept = 'admin-switch/accept'
const proof = () => randomBytes(32).toString('hex')
const forbidden = { error: 'forbidden' }
const cookie = (user) => [...user.cookies.values()].join('; ')

async function start(source) {
  const verifier = proof()
  assert.deepEqual(await source.api(offer, { challenge: digest(verifier) }), { ok: true })
  return { verifier }
}

async function sessions(db, username) {
  const { rows } = await db.query(
    'SELECT key,campus,expires FROM klubi.sessions WHERE username=$1 ORDER BY campus',
    [username],
  )
  return rows
}

async function switches(db, username) {
  const result = await db.query(
    "SELECT campus,subject FROM klubi.activity WHERE actor=$1 AND action='admin-switch'",
    [username],
  )
  return result.rows
}

async function simultaneous(db, factor, hosts) {
  const [source, dest] = await signInPair(db, factor, hosts, ['staging-admin', 'staging-admin'])
  const { username } = source
  const original = await sessions(db, username)
  const expires = original.find((row) => row.campus === source.campus).expires
  const oldDestination = cookie(dest)
  const expired = await start(source)
  await dest.api(accept, { verifier: proof() }, 403)
  await source.api(accept, expired, 403)
  const change = await db.query(
    "UPDATE klubi.admin_switch SET deadline=now()-interval '1 second' WHERE source_key IN (SELECT key FROM klubi.sessions WHERE username=$1)",
    [username],
  )
  assert.equal(change.rowCount, 1)
  await dest.api(accept, expired, 403)
  const abandoned = await start(source)
  await source.api('docs/' + source.campus)
  const current = await start(source)
  await dest.api(accept, abandoned, 403)
  await dest.api('docs/' + dest.campus)
  assert.deepEqual(await switches(db, username), [])

  // The winner holds the source row at its audit insert. Observe the other
  // request waiting for that transaction before allowing the commit.
  const second = hosts[1].browser()
  const results = await queued(
    db,
    'LOCK TABLE klubi.activity IN SHARE MODE',
    () => dest.api(accept, current),
    () => second.api(accept, current, 403),
  )
  assert.deepEqual(results, [{ ok: true }, forbidden])
  assert.deepEqual(await second.api(accept, current, 403), forbidden)
  const after = await sessions(db, username)
  assert.equal(after.length, 1)
  assert.equal(after[0].campus, dest.campus)
  assert.equal(after[0].expires, expires)
  assert.ok(original.every(({ key }) => key !== after[0].key))
  assert.ok(cookie(dest) !== oldDestination)
  await source.api('docs/' + source.campus, undefined, 401)
  await second.api('docs/' + dest.campus, undefined, 401)
  await dest.api('docs/' + dest.campus, undefined, 401, oldDestination)
  await dest.api('docs/' + dest.campus)
  assert.deepEqual(await switches(db, username), [{ campus: dest.campus, subject: source.campus }])
}

async function revoke(db, factor, hosts, action, side) {
  const [source, dest] = await signInPair(db, factor, hosts, ['staging-admin', 'staging-admin'])
  const { username } = source
  const selection = await start(source)
  const revoked = side === 'source' ? source : dest
  const result = await changeDuringAuthorization(
    db,
    () => dest.api(accept, selection, 403),
    () => {
      if (action === 'disable')
        return db.query('UPDATE klubi.auth SET disabled=true WHERE username=$1', [username])
      const sql =
        action === 'remove'
          ? 'DELETE FROM klubi.staff_grants'
          : "UPDATE klubi.staff_grants SET staff_role='reception'"
      return db.query(sql + ' WHERE username=$1 AND campus=$2', [username, revoked.campus])
    },
  )
  assert.deepEqual(result, forbidden)
  assert.deepEqual(await dest.api(accept, selection, 403), forbidden)
  for (const host of [source, dest]) {
    const active = action !== 'disable' && host !== revoked
    const session = await host.api('session')
    assert.equal(session.logged, active)
    assert.equal(session.campusSwitch, undefined)
    await host.api('docs/' + host.campus, undefined, active ? 200 : 401)
    await host.api(offer, { challenge: proof() }, 403)
  }
  assert.equal((await sessions(db, username)).length, action === 'disable' ? 0 : 1)
  assert.deepEqual(await switches(db, username), [])
}

export async function checkSwitches(t, db, clients, factor) {
  for (const [i, source] of clients.entries()) {
    const hosts = [source, clients[1 - i]]
    const name = source.campus + ' to ' + hosts[1].campus
    await t.test(name + ' expires and replaces handoffs and accepts a competing proof once', () =>
      simultaneous(db, factor, hosts),
    )
    for (const side of ['source', 'destination'])
      for (const action of ['remove', 'downgrade'])
        await t.test(name + ' rejects queued acceptance after ' + side + ' grant ' + action, () =>
          revoke(db, factor, hosts, action, side),
        )
    await t.test(name + ' rejects queued acceptance after central disable', () =>
      revoke(db, factor, hosts, 'disable'),
    )
  }
}
