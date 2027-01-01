import { randomInt } from 'node:crypto'
import { consent, record, registration, identity, locked } from './klubiMembers.js'
import { z } from 'zod'
import { rejected } from './guestRoutes.js'
import { loginLimiter } from './loginLimits.js'
import { digest, secret } from './surveyQueue.js'
import { klubiMessage } from './klubiTemplates.js'
export { klubiMessage }

const lifetime = 10 * 60000
const day = 86400000
const input = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).email(),
  intent: z.enum(['join', 'login', 'recover']),
})
const issued = input.extend({ lang: z.enum(['fi', 'en', 'sv']) })
const submitted = input.extend({
  code: z.string().regex(/^\d{6}$/),
  remember: z.boolean(),
})

// Inject a dedicated transaction-only transport after sender approval.
// Never expose a browser inbox or send an OTP to a reserved test address.
export function transactionalKlubiMail(transport, from) {
  return {
    accepts: (email) => !email.endsWith('.invalid'),
    send: (message) => transport.sendMail({ from, ...message }),
  }
}

// Keep short-lived challenges in the existing expiring login counters. The
// worker expires them and recovery clears them. No email, code or browser
// secret is stored in the counter. Only one challenge per address is current.
export function installKlubiEmail({
  app,
  path,
  staff,
  update,
  campusOnly,
  write,
  read,
  cookie,
  options,
  session,
  mail,
}) {
  const limit = loginLimiter('klubi-email', 4)
  const challenge = cookie + '-challenge'
  const match = new RegExp('(?:^|; *)' + challenge + '=([a-f0-9]{64})(?:;|$)')
  const nonceOf = (req) => req.headers.cookie?.match(match)?.[1]
  const prefix = (campus, email) => 'klubi:' + digest(campus + ':' + email) + ':'
  const proof = (nonce, intent, code, member) =>
    digest(
      JSON.stringify([nonce, intent, code, member?.id, member?.accessHash, member?.profile.securityVersion]),
    )
  const invalid = () => rejected(403, 'invalid-code')
  const find = (sql, email) =>
    sql.get('SELECT id,profile,"accessHash" FROM klubi_members WHERE email=? FOR UPDATE', email)
  const lock = (sql, key) => sql.get('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', key)

  async function send(sql, req, { email, lang, intent }) {
    // Staff imports and address changes must always use the fictional inbox.
    const real = typeof intent === 'string' && mail.real?.accepts(email) ? mail.real : null
    if (!real && !mail.accepts(email)) return rejected(400, mail.real ? 'restricted-address' : 'test-address')
    const campus = req.params.campus
    const key = prefix(campus, email)
    await lock(sql, key)
    const now = Date.now()
    const previous = await sql.get('SELECT expires FROM login_limits WHERE bucket LIKE ?', key + '%')
    if (previous?.expires > now + lifetime - 30000) return rejected(429, 'cooldown')
    if (!(await limit(sql, req, email, now))) return rejected(429, 'rate')
    const member = await find(sql, email)
    const nonce = secret()
    const code = String(randomInt(1000000)).padStart(6, '0')
    await sql.run('DELETE FROM login_limits WHERE bucket LIKE ?', key + '%')
    await sql.run(
      'INSERT INTO login_limits(bucket,attempts,expires) VALUES(?,0,?)',
      key + digest(nonce) + ':' + proof(nonce, intent, code, member),
      now + lifetime,
    )
    // Send only after commit, never while holding a database connection.
    return async (res) => {
      try {
        const purpose = Array.isArray(intent)
          ? 'change'
          : intent === 'recover'
            ? 'recover'
            : member
              ? 'login'
              : 'join'
        const input = { lang, campus, email, code, intent: purpose }
        if (real) {
          await real.send(input)
          mail.clear(res, challenge, options)
        } else {
          await mail.send(klubiMessage(input), res, { nonce, challenge, options, lifetime })
        }
      } catch {
        return res.status(503).json({ error: 'delivery' })
      }
      res.cookie(challenge, nonce, { ...options, maxAge: lifetime })
      res.json(real ? { ok: true, delivery: 'email' } : { ok: true })
    }
  }
  app.post(
    path + '/code',
    campusOnly,
    write((sql, req) => send(sql, req, issued.parse(req.body))),
  )

  if (mail.inbox)
    app.post(
      path + '/test-inbox',
      campusOnly,
      read(async (sql, req) => {
        const nonce = nonceOf(req)
        if (!nonce) return invalid()
        return mail.inbox(req, nonce, challenge) ?? invalid()
      }),
    )

  async function verify(sql, req, { email, intent, code, remember }, changing) {
    const nonce = nonceOf(req)
    if (!nonce || !(mail.accepts(email) || (!changing && mail.real?.accepts(email)))) return invalid()
    const key = prefix(req.params.campus, email)
    await lock(sql, key)
    const now = Date.now()
    const selected = key + digest(nonce) + ':'
    const attempt = await sql.get(
      'UPDATE login_limits SET attempts=attempts+1 WHERE bucket LIKE ? AND attempts<5 AND expires>? RETURNING bucket',
      selected + '%',
      now,
    )
    if (!attempt) return invalid()
    const member = await find(sql, email)
    if (attempt.bucket !== selected + proof(nonce, intent, code, member)) return invalid()
    await sql.run('DELETE FROM login_limits WHERE bucket=?', attempt.bucket)
    if (changing) {
      if (member) return rejected(409, 'duplicate')
      const { id, profile, email: old } = changing
      profile.verifiedAt = now
      profile.securityVersion = (profile.securityVersion ?? 0) + 1
      if (profile.marketing) consent(profile, false, 'email-change')
      record(profile, 'email-change', req.staff.username)
      profile.audit.at(-1).previousEmail = old
      // Another campus can claim the vacant address after verification. Keep the
      // consumed code and staff attempt if only the address update conflicts.
      await sql.run('SAVEPOINT change_email')
      try {
        await sql.run('UPDATE klubi_members SET email=?,profile=? WHERE id=?', email, profile, id)
      } catch (error) {
        if (
          error.code !== '23505' ||
          error.table !== 'klubi_members' ||
          !['klubi_members_email_key', 'normalized_klubi_email'].includes(error.constraint)
        )
          throw error
        await sql.run('ROLLBACK TO SAVEPOINT change_email')
        return rejected(409, 'duplicate')
      }
      await sql.run('DELETE FROM klubi_sessions WHERE member=?', id)
      return (res) => {
        clear(res)
        res.json({ ok: true, simulatedNotice: { to: old, subject: 'Klubi · Email changed' } })
      }
    }
    if (!member) {
      if (intent === 'recover') return rejected(409, 'join-first')
      // Replace the consumed OTP with a short-lived, browser-bound registration grant.
      const token = secret()
      await sql.run(
        'INSERT INTO login_limits VALUES(?,0,?)',
        key + 'register:' + digest(token),
        now + lifetime,
      )
      return (res) => {
        mail.clear?.(res, challenge, options)
        res.cookie(challenge, token, { ...options, maxAge: lifetime }).json({ register: true })
      }
    }
    if (member.accessHash !== 'preview-email' || member.profile.suspended) return rejected(403, 'reception')
    if (!member.profile.verifiedAt) {
      member.profile.verifiedAt = now
      await sql.run('UPDATE klubi_members SET profile=? WHERE id=?', member.profile, member.id)
    }
    if (intent === 'recover') {
      await sql.run('DELETE FROM klubi_sessions WHERE member=?', member.id)
      await sql.run(
        `UPDATE klubi_members SET profile=profile || jsonb_build_object('securityVersion',?::int) WHERE id=?`,
        (member.profile.securityVersion ?? 0) + 1,
        member.id,
      )
    }
    return signIn(sql, req, member.id, remember)
  }
  function clear(res) {
    res.clearCookie(challenge, options)
    mail.clear?.(res, challenge, options)
  }
  async function signIn(sql, req, id, remember) {
    const now = Date.now()
    await sql.run('DELETE FROM klubi_sessions WHERE key=? OR expires<=?', session(req), now)
    const token = secret()
    const duration = remember ? 90 * day : day
    await sql.run('INSERT INTO klubi_sessions VALUES(?,?,?)', session(req, token), id, now + duration)
    return (res) => {
      clear(res)
      res.cookie(cookie, token, remember ? { ...options, maxAge: duration } : options).json({ ok: true })
    }
  }
  app.post(
    path + '/verify',
    campusOnly,
    write((sql, req) => verify(sql, req, submitted.parse(req.body))),
  )
  app.post(
    path + '/register',
    campusOnly,
    write(async (sql, req) => {
      const { email, firstName, lastName, marketing, lang, remember } = registration
        .extend({
          email: input.shape.email,
          lang: issued.shape.lang,
          remember: z.boolean(),
        })
        .parse(req.body)
      const nonce = nonceOf(req)
      const real = mail.real?.accepts(email)
      if (!nonce || !mail.inbox || (!real && !mail.accepts(email))) return invalid()
      const key = prefix(req.params.campus, email)
      await lock(sql, key)
      const now = Date.now()
      if (
        !(await sql.run(
          'DELETE FROM login_limits WHERE bucket=? AND expires>?',
          key + 'register:' + digest(nonce),
          now,
        ))
      )
        return invalid()
      const profile = {
        firstName,
        lastName,
        registeredAt: now,
        verifiedAt: now,
        terms: { version: real ? 'preview-email-v1' : 'preview-v1', lang, at: now },
      }
      consent(profile, !real && marketing, 'registration', lang, now)
      const member = await sql.get(
        `INSERT INTO klubi_members(name,email,tags,"accessHash",profile) VALUES('',?,'[]','preview-email',?)
        ON CONFLICT(email) DO NOTHING RETURNING id`,
        email,
        profile,
      )
      return member ? signIn(sql, req, member.id, remember) : rejected(409, 'changed')
    }),
  )

  // Reception must attest an independent identity check. Bind the new-address
  // challenge to this operator, member and revision, separate from guest login.
  if (mail.inbox) {
    const change = identity.extend({
      email: input.shape.email,
      checked: z.literal(true),
      lang: issued.shape.lang,
      code: submitted.shape.code.optional(),
    })
    app.post(
      staff + '/klubi/change-email',
      update('reception', async (sql, req) => {
        const data = change.parse(req.body)
        const member = await locked(sql, data)
        if (
          !member ||
          !mail.accepts(member.email) ||
          member.accessHash !== 'preview-email' ||
          member.profile.suspended
        )
          return rejected(409, 'changed')
        if (await sql.get('SELECT id FROM klubi_members WHERE email=?', data.email))
          return rejected(409, 'duplicate')
        const args = {
          ...data,
          intent: [
            'change',
            req.staff.username,
            data.id,
            data.revision,
            member.email,
            member.profile.securityVersion,
          ],
        }
        return data.code ? verify(sql, req, args, member) : send(sql, req, args)
      }),
    )
  }
}
