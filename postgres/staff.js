import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { loginLimiter } from '../loginLimits.js'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const digest = (value) => createHash('sha256').update(value).digest('hex')
const secret = () => randomBytes(32).toString('hex')
const duration = 8 * 3600000
const normalize = (name) =>
  typeof name === 'string' && /^[a-z0-9][a-z0-9._-]{1,63}$/i.test(name.trim())
    ? name.trim().toLowerCase()
    : null

// Every account has one operator-assigned role. No client-supplied grants.
const grants = {
  editor: ['guide', 'edit'],
  marketing: ['guide', 'edit', 'campaigns', 'coupon-edit', 'dashboard'],
  publisher: ['guide', 'publish'],
  reception: ['reception', 'dashboard'],
  'export-lead': ['export', 'dashboard'],
}
export function permits(staff, permission) {
  if (staff?.role === 'staging-admin' && staff.shared === true) {
    if (permission === 'coupon-edit') return staff.coupon_editor === true
    return ['guide', 'edit', 'publish', 'reception', 'dashboard'].includes(permission)
  }
  return !!staff && Object.hasOwn(grants, staff.role) && grants[staff.role].includes(permission)
}

// Operator-only. Changing access clears every session and retires the previous credential.
export async function provisionStaff(store, action, name, role, factor = null) {
  const username = normalize(name)
  if (
    !username ||
    !['add', 'reset', 'disable'].includes(action) ||
    (action === 'disable' ? role !== undefined : typeof role !== 'string' || !Object.hasOwn(grants, role))
  )
    throw new Error('Invalid staff operation')
  return store.write(async (sql) => {
    if (action === 'disable') {
      const changed = await sql.run(
        `UPDATE auth SET disabled=true,mfa_secret=NULL,mfa_step=NULL,hash=NULL,salt=NULL,setup=NULL,setup_expires=NULL WHERE username=?`,
        username,
      )
      if (!changed) throw new Error('Unknown staff account')
      await sql.run('DELETE FROM sessions WHERE username=?', username)
      return { username, disabled: true }
    }
    const code = secret()
    const expires = Date.now() + 3600000
    const enrollment = factor?.enroll(username)
    const values = [role, digest(code), expires, enrollment?.encrypted ?? null, username]
    if (action === 'add')
      await sql.run(
        `INSERT INTO auth(campus,staff_role,setup,setup_expires,mfa_secret,username) VALUES(?,?,?,?,?,?)`,
        store.campus ?? 'pajulahti',
        ...values,
      )
    else {
      const changed = await sql.run(
        `UPDATE auth SET staff_role=?,setup=?,setup_expires=?,mfa_secret=?,mfa_step=NULL,hash=NULL,salt=NULL,disabled=false WHERE username=?`,
        ...values,
      )
      if (!changed) throw new Error('Unknown staff account')
      await sql.run('DELETE FROM sessions WHERE username=?', username)
    }
    return {
      username,
      code,
      ...(enrollment && { uri: enrollment.uri }),
      expires: new Date(expires).toISOString(),
    }
  })
}

export function staffAccounts(store, staffCookie, options, fail, factor = null) {
  const shared = !!store.factor
  if (shared && factor !== store.factor) throw Error('Shared staff access requires MFA')
  const attempt = loginLimiter('staff', 8)
  const pattern = new RegExp('(?:^|; *)' + staffCookie + '=([a-f0-9]{64})(?:;|$)')
  const keyOf = (req) => digest(req.headers.cookie?.match(pattern)?.[1] || '')
  async function lookup(sql, req, lock = false) {
    if (shared) {
      const db = sql.accounts ? await sql.accounts() : sql
      return db.get(
        `SELECT a.username,g.campus,g.staff_role AS role,true AS shared,
          COALESCE(to_jsonb(g)->'coupon_editor' = 'true'::jsonb,false) AS coupon_editor FROM sessions s
        JOIN auth a ON a.username=s.username JOIN staff_grants g ON g.username=a.username AND g.campus=s.campus
        WHERE s.key=? AND s.expires>? AND s.campus=? AND NOT a.disabled AND a.hash IS NOT NULL` +
          (lock ? ' FOR SHARE OF a,g,s' : ''),
        keyOf(req),
        Date.now(),
        store.campus,
      )
    }
    return sql.get(
      `SELECT a.username,a.campus,a.staff_role AS role FROM sessions s JOIN auth a ON a.username=s.username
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
    (req, permission = 'edit') =>
    async (sql) => {
      const staff = await lookup(sql, req, true)
      if (!staff) return { status: 401, error: 'login' }
      if (
        staff.username !== req.staff?.username ||
        staff.campus !== req.staff?.campus ||
        staff.role !== req.staff?.role ||
        !permits(staff, permission)
      )
        return { status: 403, error: 'forbidden' }
      if (shared && req.method !== 'GET') {
        const db = sql.accounts ? await sql.accounts() : sql
        // Identify the authorized attempt without storing drafts, answers or request bodies.
        let action = String(req.route?.path ?? permission)
        let subject = req.params?.id ?? req.body?.id
        if (action === '/api/docs/:id/:action' && ['save', 'publish', 'restore'].includes(req.params.action))
          action = '/api/docs/:id/' + req.params.action
        if (action === '/api/surveys/:campus/export') {
          const campaign = req.body?.campaign
          subject = Number.isSafeInteger(campaign) && campaign > 0 ? campaign : undefined
        }
        await db.run(
          'INSERT INTO activity(actor,campus,action,subject) VALUES(?,?,?,?)',
          staff.username,
          staff.campus,
          action,
          String(subject ?? '').slice(0, 80),
        )
      }
    }

  async function login(req, res) {
    const { password, code, username: name } = req.body || {}
    const username =
      shared &&
      typeof name === 'string' &&
      name.trim().length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(name.trim())
        ? name.trim().toLowerCase()
        : normalize(name)
    if (!username || typeof password !== 'string' || password.length < 12 || password.length > 256)
      return fail(res, 400, 'password')
    const now = Date.now()
    const accepted = await store.write((sql) => attempt(sql, req, username, now))
    if (!accepted) return fail(res, 429, 'rate')
    const session = secret()
    const success = await store.write(async (sql) => {
      const user = await sql.get(
        shared
          ? 'SELECT setup,setup_expires,hash,salt,mfa_secret,mfa_step FROM auth a JOIN staff_grants g USING(username) WHERE username=? AND NOT disabled AND g.campus=? FOR UPDATE OF a FOR SHARE OF g'
          : 'SELECT setup,setup_expires,hash,salt,mfa_secret,mfa_step FROM auth WHERE username=? AND NOT disabled FOR UPDATE',
        username,
        ...(shared ? [store.campus] : []),
      )
      const salt = user?.salt || secret()
      const hash = await derive(
        password,
        salt,
        64,
        factor ? { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 } : {},
      )
      if (!user || (!factor && user.mfa_secret)) return false
      const step = factor?.verify(username, user.mfa_secret, user.mfa_step, req.body.otp)
      if (factor && step === null) return false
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
      if (factor) await sql.run('UPDATE auth SET mfa_step=? WHERE username=?', step, username)
      await sql.run('DELETE FROM sessions WHERE expires<=? OR key=?', now, keyOf(req))
      await sql.run(
        shared
          ? 'INSERT INTO sessions(key,username,expires,campus) VALUES(?,?,?,?)'
          : 'INSERT INTO sessions(key,username,expires) VALUES(?,?,?)',
        digest(session),
        username,
        now + duration,
        ...(shared ? [store.campus] : []),
      )
      await accepted(sql)
      return true
    })
    if (!success) return fail(res, 401, 'incorrect')
    res.cookie(staffCookie, session, { ...options, maxAge: duration }).json({ ok: true })
  }

  async function logout(req, res) {
    await store.write((sql) => sql.run('DELETE FROM sessions WHERE key=?', keyOf(req)))
    res.clearCookie(staffCookie, options).json({ ok: true })
  }
  // Only protected paired previews mount these handlers. No cookie, MFA
  // material or plaintext verifier is passed from one host to the other.
  async function canSwitch(req) {
    if (!shared || req.staff?.role !== 'staging-admin') return false
    return store.read(async (sql) => {
      const { expires } = await sql.get("SELECT switch_admin('check',?,NULL) AS expires", keyOf(req))
      return !!expires
    })
  }
  async function switchCampus(req, res) {
    const accept = req.params.step === 'accept'
    if (!shared || (!accept && req.params.step !== 'offer')) return fail(res, 404, 'missing')
    if (!accept && req.staff?.role !== 'staging-admin') return fail(res, 403, 'forbidden')
    const value = req.body?.[accept ? 'verifier' : 'challenge']
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) return fail(res, 400, 'invalid')
    const session = accept ? secret() : null
    const expires = await store.write(async (sql) => {
      const row = await sql.get(
        'SELECT switch_admin(?,?,?) AS expires',
        req.params.step,
        accept ? digest(session) : keyOf(req),
        digest(accept ? digest(value) : value),
      )
      if (row.expires && accept) await sql.run('DELETE FROM sessions WHERE key=?', keyOf(req))
      return row.expires
    })
    if (!expires) return fail(res, 403, 'forbidden')
    if (accept) res.cookie(staffCookie, session, { ...options, maxAge: expires - Date.now() })
    res.json({ ok: true })
  }
  return { identify, authorize, login, logout, canSwitch, switchCampus }
}
