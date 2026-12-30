// Local and preview builds have no production profile. The closed production
// builder substitutes a different module at packaging time.
export { stagingOrigin as platformOrigin } from './staging.js'
export { postgresStore as platformStore } from './postgres/store.js'
export const sessionPrefix = '__Host-guide-staging-'
export const assetsDirectory = 'public'

// Simulated mail exists only in disposable tests and protected previews.
// The inbox follows the requesting browser and expires with its challenge.
export function klubiMail(env) {
  if (!['test', 'staging'].includes(env.GUIDE_PG_ENV)) return null
  return {
    accepts: (email) => /^test-[a-f0-9]{24}@klubi\.example\.invalid$/.test(email),
    send(message, res, { nonce, challenge, options, lifetime }) {
      const envelope = Buffer.from(JSON.stringify({ nonce, message })).toString('base64url')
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
