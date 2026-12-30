import { randomInt } from 'node:crypto'
import { z } from 'zod'
import { rejected } from './guestRoutes.js'
import { loginLimiter } from './loginLimits.js'
import { digest, secret } from './surveyQueue.js'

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

export function klubiMessage({ lang, campus, email, code }) {
  const site = campus === 'pajulahti' ? 'Pajulahti' : 'Kisakallio'
  const [title, body] = {
    fi: [
      'Klubi-koodi',
      'Koodi on voimassa 10 minuuttia. Älä jaa sitä. Jos et pyytänyt koodia, voit jättää viestin huomiotta.',
    ],
    en: [
      'Klubi code',
      'Your code expires in 10 minutes. Do not share it. If you did not request it, ignore this message.',
    ],
    sv: [
      'Klubbkod',
      'Koden gäller i 10 minuter. Dela den inte. Om du inte bad om en kod kan du bortse från meddelandet.',
    ],
  }[lang]
  return {
    to: email,
    subject: site + ' · ' + title,
    text: site + ' · ' + title + '\n\n' + code + '\n\n' + body,
  }
}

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
export function installKlubiEmail({ app, path, campusOnly, write, read, cookie, options, session, mail }) {
  const limit = loginLimiter('klubi-email', 4)
  const challenge = cookie + '-challenge'
  const match = new RegExp('(?:^|; *)' + challenge + '=([a-f0-9]{64})(?:;|$)')
  const nonceOf = (req) => req.headers.cookie?.match(match)?.[1]
  const prefix = (campus, email) => 'klubi:' + digest(campus + ':' + email) + ':'
  const proof = (nonce, intent, code, member) =>
    digest(JSON.stringify([nonce, intent, code, member?.id, member?.accessHash]))
  const invalid = () => rejected(403, 'invalid-code')
  const find = (sql, email) =>
    sql.get('SELECT id,"accessHash" FROM klubi_members WHERE email=? FOR UPDATE', email)
  const lock = (sql, key) => sql.get('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', key)

  app.post(
    path + '/code',
    campusOnly,
    write(async (sql, req) => {
      const { email, lang, intent } = issued.parse(req.body)
      if (!mail.accepts(email)) return rejected(400, 'test-address')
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
          await mail.send(klubiMessage({ lang, campus, email, code }), res, {
            nonce,
            challenge,
            options,
            lifetime,
          })
        } catch {
          return res.status(503).json({ error: 'delivery' })
        }
        res.cookie(challenge, nonce, { ...options, maxAge: lifetime }).json({ ok: true })
      }
    }),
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

  app.post(
    path + '/verify',
    campusOnly,
    write(async (sql, req) => {
      const { email, intent, code, remember } = submitted.parse(req.body)
      const nonce = nonceOf(req)
      if (!nonce || !mail.accepts(email)) return invalid()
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
      let member = await find(sql, email)
      if (attempt.bucket !== selected + proof(nonce, intent, code, member)) return invalid()
      await sql.run('DELETE FROM login_limits WHERE bucket=?', attempt.bucket)
      // Do not convert a reception account or import a preview identity on sign-in.
      const method = mail.inbox ? 'preview-email' : 'email'
      if (member && member.accessHash !== method) return invalid()
      if (!member) {
        if (intent !== 'join') return rejected(409, 'join-first')
        member = await sql.get(
          `INSERT INTO klubi_members(name,email,tags,"accessHash") VALUES('',?,'[]',?)
         ON CONFLICT(email) DO NOTHING RETURNING id`,
          email,
          method,
        )
        if (!member) return invalid()
      }
      if (intent === 'recover') await sql.run('DELETE FROM klubi_sessions WHERE member=?', member.id)
      await sql.run('DELETE FROM klubi_sessions WHERE key=? OR expires<=?', session(req), now)
      const token = secret()
      const duration = remember ? 90 * day : day
      await sql.run('INSERT INTO klubi_sessions VALUES(?,?,?)', digest(token), member.id, now + duration)
      return (res) => {
        res.clearCookie(challenge, options)
        mail.clear?.(res, challenge, options)
        res.cookie(cookie, token, remember ? { ...options, maxAge: duration } : options).json({ ok: true })
      }
    }),
  )
}
