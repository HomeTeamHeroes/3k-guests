import { randomUUID } from 'node:crypto'
import { guestDate, helsinkiClock } from '../src/guestDay.js'

const lease = 120000
const lifetime = 30 * 86400000
const minute = (now) => guestDate(now) + 'T' + helsinkiClock(now)

// No transport is installed here. Only a local outbox entry may ever be released.
// A committed claim survives a process exit. Expired claims are safe to reclaim because
// the only side effect is the second, fenced database update.
export async function claimDue(sql, now, campaign = null) {
  const claim = randomUUID()
  const count = await sql.run(
    `WITH due AS (
    SELECT id FROM invitations
    WHERE status='scheduled' AND mode='local' AND due<=? AND stay IS NOT NULL AND responded IS NULL
      AND (claim_until IS NULL OR claim_until<=?)
      AND (?::bigint IS NULL OR campaign=?)
    ORDER BY due,id LIMIT 500 FOR UPDATE SKIP LOCKED
  )
  UPDATE invitations i SET claim_id=?,claim_until=? FROM due WHERE i.id=due.id`,
    minute(now),
    now.getTime(),
    campaign,
    campaign,
    claim,
    now.getTime() + lease,
  )
  return { claim, count }
}

export async function releaseClaim(sql, claim, now) {
  return sql.run(
    `UPDATE invitations SET status='ready',
    token=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),
    expires=?,processed=?,claim_id=NULL,claim_until=NULL
    WHERE status='scheduled' AND mode='local' AND stay IS NOT NULL AND responded IS NULL
    AND claim_id=? AND claim_until>?`,
    now.getTime() + lifetime,
    now.getTime(),
    claim,
    now.getTime(),
  )
}

export async function immediate(sql, campaign, now) {
  const { claim, count } = await claimDue(sql, now, campaign)
  if (count) await releaseClaim(sql, claim, now)
}

export async function runOutbox(store, clock = () => new Date()) {
  const { claim, count } = await store.write(async (sql) => {
    const now = clock()
    const time = now.getTime()
    // The campus worker has no access to retired accounts or the shared database.
    const { retired } = await sql.get(
      `SELECT EXISTS (SELECT FROM pg_constraint WHERE conrelid='guide.coupon_uses'::regclass
       AND conname='member_receipts_retired' AND contype='c') AS retired`,
    )
    const tables = ['visit_sessions', 'login_limits']
    if (!retired) tables.push('klubi_sessions', 'sessions')
    for (const table of tables) await sql.run('DELETE FROM ' + table + ' WHERE expires<=?', time)
    await sql.run('UPDATE invitations SET token=NULL WHERE token IS NOT NULL AND expires<=?', time)
    return claimDue(sql, now)
  })
  const released = count ? await store.write((sql) => releaseClaim(sql, claim, clock())) : 0
  const backlog = await store.read((sql) =>
    sql.get(
      `SELECT count(*) AS pending,min(due) AS oldest FROM invitations
    WHERE status='scheduled' AND mode='local' AND due<=? AND stay IS NOT NULL AND responded IS NULL`,
      minute(clock()),
    ),
  )
  return { claimed: count, released, ...backlog }
}
