import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
const digest = (value) => createHash('sha256').update(value).digest('hex')

export function loginPeer(req, vercel = false) {
  if (!vercel) return req.socket.remoteAddress
  const address = req.headers['x-vercel-forwarded-for']
  if (typeof address !== 'string' || !isIP(address)) throw Error('Unverified proxy address')
  return address
}

// Separate limits per feature and per account, with headroom for shared campus Wi-Fi.
// On SQLite keep counters local to its single process. PostgreSQL uses atomic reservations.
export function loginLimiter(scope, limit = 12) {
  const local = new Map()
  return async (sql, req, identity, now) => {
    const peer = loginPeer(
      req,
      process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'production' && !!sql.lock,
    )
    const network = digest(scope + ':peer:' + peer)
    const account = digest(scope + ':account:' + identity)
    const until = now + 300000
    async function reserve(bucket) {
      if (sql.lock)
        return sql.get(
          `INSERT INTO login_limits(bucket,attempts,expires) VALUES(?,1,?)
          ON CONFLICT(bucket) DO UPDATE SET
          attempts=CASE WHEN login_limits.expires<=? THEN 1 ELSE login_limits.attempts+1 END,
          expires=CASE WHEN login_limits.expires<=? THEN excluded.expires ELSE login_limits.expires END
          RETURNING attempts,expires`,
          bucket,
          until,
          now,
          now,
        )
      for (const [k, v] of local) if (v.expires <= now) local.delete(k)
      const row = local.get(bucket) || { attempts: 0, expires: until }
      row.attempts++
      local.set(bucket, row)
      return row
    }
    const address = await reserve(network)
    if (address.attempts > 80) return null
    const user = await reserve(account)
    if (user.attempts > limit) return null
    return async (transaction) => {
      if (!transaction.lock) {
        address.attempts--
        local.delete(account)
        return
      }
      await transaction.run(
        'UPDATE login_limits SET attempts=attempts-1 WHERE bucket=? AND expires=?',
        network,
        address.expires,
      )
      await transaction.run('DELETE FROM login_limits WHERE bucket=? AND expires=?', account, user.expires)
    }
  }
}
