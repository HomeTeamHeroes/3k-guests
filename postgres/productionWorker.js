import { claimDue, releaseClaim } from './outbox.js'

// No SMTP transport or production schedule. The maintenance function uses
// database time and grants no direct access to session keys or live tokens.
export async function runProductionOutbox(store, clock = () => new Date()) {
  const { claim, count } = await store.write(async (sql) => {
    await sql.run('SELECT guide.expire_sessions()')
    return claimDue(sql, clock())
  })
  const released = count ? await store.write((sql) => releaseClaim(sql, claim, clock())) : 0
  return { claimed: count, released }
}
