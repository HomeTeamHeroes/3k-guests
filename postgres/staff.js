import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const digest = (value) => createHash('sha256').update(value).digest('hex')
const secret = () => randomBytes(32).toString('hex')
const duration = 8 * 3600000
const normalize = (name) =>
  typeof name === 'string' && /^[a-z0-9][a-z0-9._-]{1,63}$/i.test(name.trim())
    ? name.trim().toLowerCase()
    : null

// Operator-only. Changing access clears every session and retires the previous credential.
export async function provisionStaff(store, action, name, role, surveys = false) {
  const username = normalize(name)
  if (
    !username ||
    !['add', 'reset', 'disable'].includes(action) ||
    (action === 'disable' ? role !== undefined || surveys : !['editor', 'publisher'].includes(role))
  )
    throw new Error('Invalid staff operation')
  return store.write(async (sql) => {
    if (action === 'disable') {
      const changed = await sql.run(
        `UPDATE auth SET disabled=true,hash=NULL,salt=NULL,setup=NULL,setup_expires=NULL WHERE username=?`,
        username,
      )
      if (!changed) throw new Error('Unknown staff account')
      await sql.run('DELETE FROM sessions WHERE username=?', username)
      return { username, disabled: true }
    }
    const code = secret()
    const expires = Date.now() + 3600000
    const values = [role === 'publisher', surveys, digest(code), expires, username]
    if (action === 'add')
      await sql.run(
        `INSERT INTO auth(campus,publish,surveys,setup,setup_expires,username) VALUES('pajulahti',?,?,?,?,?)`,
        ...values,
      )
    else {
      const changed = await sql.run(
        `UPDATE auth SET publish=?,surveys=?,setup=?,setup_expires=?,hash=NULL,salt=NULL,disabled=false WHERE username=?`,
        ...values,
      )
      if (!changed) throw new Error('Unknown staff account')
      await sql.run('DELETE FROM sessions WHERE username=?', username)
    }
    return { username, code, expires: new Date(expires).toISOString() }
  })
}

export function staffAccounts(store, staffCookie, options, fail) {
  const pattern = new RegExp('(?:^|; *)' + staffCookie + '=([a-f0-9]{64})(?:;|$)')
  const keyOf = (req) => digest(req.headers.cookie?.match(pattern)?.[1] || '')
  function lookup(sql, req, lock = false) {
    return sql.get(
      `SELECT a.username,a.campus,a.publish,a.surveys FROM sessions s JOIN auth a ON a.username=s.username
        WHERE s.key=? AND s.expires>? AND NOT a.disabled AND a.hash IS NOT NULL` +
        (lock ? ' FOR SHARE OF a' : ''),
      keyOf(req),
      Date.now(),
    )
  }
  async function identify(req, res, next) {
    if (pattern.test(req.headers.cookie || '')) req.staff = await store.read((sql) => lookup(sql, req))
    next()
  }
  // A queued edit must still be authorized after the document lock becomes available.
  const authorize =
    (req, surveys = false) =>
    async (sql) => {
      const staff = await lookup(sql, req, true)
      if (!staff) return { status: 401, error: 'login' }
      if ((req.params.action === 'publish' && !staff.publish) || (surveys && !staff.surveys))
        return { status: 403, error: 'forbidden' }
    }

  async function login(req, res) {
    const { password, code, username: name } = req.body || {}
    const username = normalize(name)
    if (!username || typeof password !== 'string' || password.length < 12 || password.length > 256)
      return fail(res, 400, 'password')
    const now = Date.now()
    const account = digest('staff:' + username)
    // Only the socket peer is trusted in loopback rehearsal. Coordinate attempts across processes.
    const peer = digest('peer:' + req.socket.remoteAddress)
    const windowEnd = await store.write(async (sql) => {
      await sql.run('DELETE FROM login_limits WHERE expires<=?', now)
      let end
      for (const [bucket, limit] of [
        [peer, 80],
        [account, 8],
      ]) {
        const { attempts, expires } = await sql.get(
          `INSERT INTO login_limits(bucket,attempts,expires) VALUES(?,1,?)
          ON CONFLICT(bucket) DO UPDATE SET attempts=login_limits.attempts+1 RETURNING attempts,expires`,
          bucket,
          now + 300000,
        )
        if (bucket === peer) end = expires
        if (attempts > limit) return false
      }
      return end
    })
    if (!windowEnd) return fail(res, 429, 'rate')
    const session = secret()
    const success = await store.write(async (sql) => {
      const user = await sql.get(
        'SELECT setup,setup_expires,hash,salt FROM auth WHERE username=? AND NOT disabled FOR UPDATE',
        username,
      )
      const salt = user?.salt || secret()
      const hash = await derive(password, salt, 64)
      if (!user) return false
      if (user.setup) {
        if (
          user.setup_expires <= Date.now() ||
          typeof code !== 'string' ||
          digest(code.trim()) !== user.setup
        )
          return false
        await sql.run(
          'UPDATE auth SET setup=NULL,setup_expires=NULL,hash=?,salt=? WHERE username=?',
          hash.toString('hex'),
          salt,
          username,
        )
      } else if (code || !timingSafeEqual(hash, Buffer.from(user.hash, 'hex'))) return false
      await sql.run('DELETE FROM sessions WHERE expires<=? OR key=?', now, keyOf(req))
      await sql.run(
        'INSERT INTO sessions(key,username,expires) VALUES(?,?,?)',
        digest(session),
        username,
        now + duration,
      )
      await sql.run(
        'UPDATE login_limits SET attempts=attempts-1 WHERE bucket=? AND expires=?',
        peer,
        windowEnd,
      )
      await sql.run('DELETE FROM login_limits WHERE bucket=?', account)
      return true
    })
    if (!success) return fail(res, 401, 'incorrect')
    res.cookie(staffCookie, session, { ...options, maxAge: duration }).json({ ok: true })
  }

  async function logout(req, res) {
    await store.write((sql) => sql.run('DELETE FROM sessions WHERE key=?', keyOf(req)))
    res.clearCookie(staffCookie, options).json({ ok: true })
  }
  return { identify, authorize, login, logout }
}
