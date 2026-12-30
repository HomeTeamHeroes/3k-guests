// Local and preview builds have no production profile. The closed production
// builder substitutes a different module at packaging time.
import { z } from 'zod'
import { stagingOrigin } from './staging.js'
export { stagingOrigin as platformOrigin } from './staging.js'
export { previewStore as platformStore } from './postgres/shared.js'
export const sessionPrefix = '__Host-guide-staging-'
export const assetsDirectory = 'public'

// Only the protected guide can contact Brevo. One approved recipient per campus.
// The customer package substitutes its own deployment module.
function brevo(env) {
  const key = env.GUIDE_KLUBI_BREVO_KEY
  const sender = env.GUIDE_KLUBI_FROM
  const recipient = env.GUIDE_KLUBI_RECIPIENT?.trim().toLowerCase()
  if ([key, sender, recipient].every((v) => v === undefined)) return null
  const address = z
    .string()
    .email()
    .max(254)
    .refine((s) => !s.toLowerCase().endsWith('.invalid'))
  const campus = env.GUIDE_PREVIEW_CAMPUS ?? 'pajulahti'
  if (
    env.GUIDE_PG_ENV !== 'staging' ||
    !['pajulahti', 'kisakallio'].includes(campus) ||
    stagingOrigin(env) !== 'https://' + campus + '-guide-stg-1228.vercel.app' ||
    !address.safeParse(sender).success ||
    !address.safeParse(recipient).success ||
    !key ||
    !/^\S{20,512}$/.test(key)
  )
    throw Error('Invalid staging verification mail configuration')
  const name = campus === 'pajulahti' ? 'Pajulahti Klubi' : 'Kisakallio Klubi'
  return {
    accepts: (email) => email === recipient,
    async send({ to, subject, text, html }) {
      if (to !== recipient) throw Error('Unapproved staging recipient')
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { email: sender, name },
          to: [{ email: recipient }],
          subject: '[TEST] ' + subject,
          textContent: text,
          htmlContent: html,
        }),
      })
      if (response.status !== 201 || !(await response.json()).messageId)
        throw Error('Verification delivery failed')
    },
  }
}

// Simulated mail exists only in disposable tests and protected previews.
// The inbox follows the requesting browser and expires with its challenge.
export function klubiMail(env) {
  if (!['test', 'staging'].includes(env.GUIDE_PG_ENV)) return null
  return {
    real: brevo(env),
    shared: !!env.GUIDE_KLUBI_URL,
    accepts: (email) => /^test-[a-f0-9]{24}@klubi\.example\.invalid$/.test(email),
    send({ text }, res, { nonce, challenge, options, lifetime }) {
      // The simulated inbox only needs the plain fallback. Keep HTML out of cookies.
      const envelope = Buffer.from(JSON.stringify({ nonce, message: { text } })).toString('base64url')
      res.cookie(challenge + '-mail', envelope, { ...options, maxAge: lifetime })
    },
    inbox(req, nonce, challenge) {
      const cookie = req.headers.cookie?.match(
        new RegExp('(?:^|; *)' + challenge + '-mail=([a-zA-Z0-9_-]+)'),
      )?.[1]
      if (!cookie) return
      try {
        const box = JSON.parse(Buffer.from(cookie, 'base64url'))
        if (box.nonce === nonce && typeof box.message?.text === 'string') {
          const code = box.message.text.match(/\n\n(\d{6})\n\n/)?.[1]
          if (code) return { text: box.message.text, code }
        }
      } catch {
        return
      }
    },
    clear: (res, challenge, options) => res.clearCookie(challenge + '-mail', options),
  }
}
