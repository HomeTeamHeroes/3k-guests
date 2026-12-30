import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { sampleCoupons } from '../scripts/couponSamples.js'

// Prove the wait in PostgreSQL. Scheduling two HTTP calls together alone rarely hits the commit gap.
async function blockedBy(db, pid, lock, request) {
  const early = request.then(() => assert.fail('Request finished before the ' + lock + ' wait'))
  const deadline = Date.now() + 10000
  do {
    const { rows } = await Promise.race([
      early,
      db.query(
        'SELECT pid FROM pg_locks WHERE NOT granted AND locktype=$2 AND $1=ANY(pg_blocking_pids(pid))',
        [pid, lock],
      ),
    ])
    if (rows.length) return rows[0].pid
    await delay(20)
  } while (Date.now() < deadline)
  assert.fail('Expected a blocked shared receipt transaction')
}

async function confirm(db, send, { interrupt, duringWait, error }) {
  const controller = new AbortController()
  await db.query('BEGIN')
  let first, second
  try {
    await db.query('SELECT pg_advisory_xact_lock(301, 3)')
    first = send(0, 200, controller.signal)
    const committing = await blockedBy(db, db.processID, 'advisory', first)
    if (interrupt) {
      // The write reached COMMIT but the caller never learns its outcome.
      controller.abort()
      await assert.rejects(first, { name: 'AbortError' })
    } else {
      second = send(1, error?.status)
      await blockedBy(db, committing, 'transactionid', second)
      await duringWait?.()
    }
  } finally {
    await db.query('ROLLBACK')
    await Promise.allSettled([first, second])
  }
  if (interrupt) return
  const accepted = await first
  assert.deepEqual(await second, error ? { error: error.code } : { ...accepted, alreadyUsed: true })
  return accepted
}

export async function checkSharedRedemption(t, db, clients, email) {
  const source = clients[0]
  const { id: member, access } = await source.api('surveys/' + source.campus + '/member', { email })
  // Only the disposable shared database gets this trigger. The campus row lock has been released
  // when it runs, but a second connection still cannot see the first receipt.
  await db.query(`
    CREATE FUNCTION klubi.hold_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM pg_advisory_xact_lock(301, 3);
      RETURN NEW;
    END $$;
    CREATE CONSTRAINT TRIGGER hold_receipt AFTER INSERT ON klubi.coupon_uses
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION klubi.hold_receipt();
  `)
  t.after(() =>
    db.query(`
      DROP TRIGGER hold_receipt ON klubi.coupon_uses;
      DROP FUNCTION klubi.hold_receipt();
    `),
  )
  const summaries = []
  for (const [i, { campus, owner, api, offers, cookies }] of clients.entries()) {
    const other = clients[1 - i]
    const memberPath = 'surveys/' + other.campus + '/member'
    const setTags = (tags) =>
      other.api(memberPath, { id: member, email, tags }, 200, undefined, AbortSignal.timeout(10000))
    await setTags(['vip'])
    const login = async () => {
      await api(offers + '/login', { email, access }, 200, '')
      return [...cookies.values()].find((c) => c.includes('klubi='))
    }
    const phones = [await login(), await login()]
    assert.ok(phones[0] && phones[1] && phones[0] !== phones[1])
    const wallet = (cookie) => api(offers, undefined, 200, cookie)
    const [publicOffer, memberOffer] = sampleCoupons()
    const scenarios = [
      { id: 71, name: 'concurrent first use' },
      { id: 72, name: 'lost reply and retry', interrupt: true },
      {
        id: 73,
        name: 'other campus withdraws eligibility during confirmation',
        tags: ['vip'],
        duringWait: () => setTags([]),
        afterWait: async (path, body) => {
          await api(path, body, 409, phones[0])
          await setTags(['vip'])
        },
        error: { status: 409, code: 'changed' },
      },
      {
        id: 74,
        name: 'second phone signs out during confirmation',
        duringWait: () => api(offers + '/logout', {}, 200, phones[1], AbortSignal.timeout(10000)),
        afterWait: async () => {
          assert.ok(!(await wallet(phones[1])).account)
          phones[1] = await login()
        },
        error: { status: 401, code: 'login' },
      },
    ]
    for (const scenario of scenarios) {
      const { id, name, interrupt } = scenario
      await t.test(campus + ' ' + name, async () => {
        // Same local number at both campuses, distinct offer snapshots.
        const label = campus + ' ' + id
        const title = { fi: 'Etu ' + label, en: 'Offer ' + label, sv: 'Förmån ' + label }
        const benefit = (i + 1) * 10 + '%'
        const rule = {
          ...(interrupt ? publicOffer : memberOffer),
          title,
          benefit,
          code: 'private-' + campus,
          tags: scenario.tags ?? [],
        }
        await owner.write((sql) =>
          sql.run('INSERT INTO coupons(id,campus,rule) VALUES(?,?,?)', id, campus, JSON.stringify(rule)),
        )
        const offer = async (phone) => (await wallet(phone)).offers.find((o) => o.id === id)
        const { version } = await offer(phones[0])
        assert.equal((await offer(phones[1])).version, version)
        const path = offers + '/use'
        const body = { id, version, cashier: true }
        await api(path, { ...body, cashier: false }, 422)
        await api(path, body, interrupt ? 401 : 409, '')
        await api(other.offers + '/use', body, 404)
        const spoofed = { ...body, member: 9999, usedAt: 1, campus: other.campus }
        const send = (index, status = 200, signal) => api(path, spoofed, status, phones[index], signal)
        const start = Date.now()
        const accepted = await confirm(db, send, scenario)
        await scenario.afterWait?.(path, body)
        const retry = await send(0)
        const receipt = { id, title, benefit, usedAt: retry.usedAt }
        assert.ok(receipt.usedAt >= start && receipt.usedAt <= Date.now())
        assert.deepEqual(retry, { ...receipt, alreadyUsed: true })
        if (!interrupt) assert.deepEqual(accepted, receipt)
        summaries.push({ campus, title, usedAt: receipt.usedAt })

        const edited = { ...rule, title: { ...title, fi: 'Uusi' }, benefit: 'Changed' }
        await owner.write((sql) =>
          sql.run('UPDATE coupons SET rule=? WHERE id=?', JSON.stringify(edited), id),
        )
        await api(path, body, 409)
        const afterEdit = await wallet(phones[0])
        assert.ok(!afterEdit.offers.some((o) => o.id === id))
        assert.deepEqual(afterEdit.used.filter((r) => r.id === id), [receipt])
        await owner.write((sql) => sql.run('DELETE FROM coupons WHERE id=?', id))
        await api(path, body, 404)
        for (const phone of phones) {
          const current = await wallet(phone)
          assert.equal(current.account.id, member)
          assert.deepEqual(current.used.filter((r) => r.id === id), [receipt])
        }
        const stored = await db.query(
          `SELECT campus, member, stay, coupon AS id, title::jsonb, benefit, used_at AS "usedAt"
           FROM klubi.coupon_uses WHERE campus=$1 AND coupon=$2`,
          [campus, id],
        )
        assert.deepEqual(stored.rows, [{ campus, member, stay: null, ...receipt }])
        assert.deepEqual(await owner.read((sql) => sql.all('SELECT * FROM coupon_uses')), [])
      })
    }
  }
  for (const { api, offers, admin } of clients) {
    const { account } = await api(offers)
    const [record] = (await api(admin + 'lookup', { id: member })).members
    assert.deepEqual(account.receipts, summaries.toReversed())
    assert.deepEqual(record.receipts, account.receipts)
  }
}
