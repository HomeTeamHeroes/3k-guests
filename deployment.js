// Local and preview builds have no production profile. The closed production
// builder substitutes a different module at packaging time.
import { getVercelOidcTokenSync } from '@vercel/oidc'
import { createHash } from 'node:crypto'
import { stagingOrigin } from './staging.js'
export { stagingOrigin as platformOrigin } from './staging.js'
export { previewStore as platformStore } from './postgres/shared.js'
export const sessionPrefix = '__Host-guide-staging-'
export const assetsDirectory = 'public'

// No Brevo credentials or destination addresses in the campus configuration.
// The service authenticates the requesting deployment and selects its campus.
const endpoint = 'https://klubi-mail-stg-1228.vercel.app/api/klubi'
const addressHash = (email) => createHash('sha256').update(email).digest('hex')

function centralMail(env) {
  if (
    ['GUIDE_KLUBI_BREVO_API', 'GUIDE_KLUBI_BREVO_KEY', 'GUIDE_KLUBI_RECIPIENT', 'GUIDE_KLUBI_FROM'].some(
      (k) => env[k] !== undefined,
    )
  )
    throw Error('Remove direct mail settings from staging guides')
  const campus = env.GUIDE_PREVIEW_CAMPUS ?? 'pajulahti'
  const host = campus + '-guide-stg-1228.vercel.app'
  if (
    env.GUIDE_PG_ENV !== 'staging' ||
    !['pajulahti', 'kisakallio'].includes(campus) ||
    env.VERCEL_PROJECT_PRODUCTION_URL !== host
  )
    return { real: null }
  if (stagingOrigin(env) !== 'https://' + host) throw Error('Invalid staging guide')

  async function call(input) {
    const token = getVercelOidcTokenSync()
    const result = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(input.action === 'status' ? 5000 : 12500),
      headers: {
        authorization: 'Bearer ' + token,
        'x-vercel-trusted-oidc-idp-token': token,
        'content-type': 'application/json',
      },
      body: JSON.stringify(input),
    })
    if (result.status !== 200) throw Error('Mail service unavailable')
    const body = await result.json()
    if (body.campus !== campus) throw Error('Wrong mail service campus')
    return body
  }

  let expires = 0
  let pending
  const mail = { real: null, service: 'unavailable', refresh }
  async function check() {
    try {
      const status = await call({ action: 'status' })
      if (status.ready === false) {
        mail.real = null
        mail.service = 'pending'
      } else {
        const { recipientHash } = status
        if (status.ready !== true || !/^[a-f0-9]{64}$/.test(recipientHash)) throw Error('Invalid mail status')
        mail.real = {
          accepts: (email) => addressHash(email) === recipientHash,
          async send({ email, lang, intent, code }) {
            if (addressHash(email) !== recipientHash) throw Error('Unapproved staging recipient')
            const result = await call({ action: 'send', recipientHash, lang, intent, code })
            if (result.sent !== true) throw Error('Delivery failed')
          },
        }
        mail.service = 'ready'
      }
    } catch {
      mail.real = null
      mail.service = 'unavailable'
    } finally {
      expires = Date.now() + (mail.real ? 60000 : 15000)
      pending = undefined
    }
  }
  function refresh() {
    if (Date.now() >= expires) return (pending ??= check())
  }
  return mail
}

// Simulated mail exists only in disposable tests and protected previews.
// The inbox follows the requesting browser and expires with its challenge.
export function klubiMail(env) {
  if (!['test', 'staging'].includes(env.GUIDE_PG_ENV)) return null
  return Object.assign(centralMail(env), {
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
  })
}
