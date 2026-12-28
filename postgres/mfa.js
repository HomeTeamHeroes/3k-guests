import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { Secret, TOTP } from 'otpauth'

export function staffFactor(env) {
  const encoded = env.GUIDE_STAFF_MFA_KEY
  if (!encoded && env.GUIDE_PG_ENV === 'test') return null
  const key = Buffer.from(encoded || '', 'base64url')
  if (key.length !== 32 || key.toString('base64url') !== encoded)
    throw Error('Missing or invalid staff MFA key')
  const context = (username) => Buffer.from(JSON.stringify(['3K staff', env.GUIDE_PG_ID, username]))
  const totp = (label, secret) => new TOTP({ issuer: '3K Guests', label, secret, digits: 6, period: 30 })
  return {
    enroll(username) {
      const secret = new Secret({ size: 20 })
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(context(username))
      const data = Buffer.concat([
        iv,
        cipher.update(secret.base32, 'utf8'),
        cipher.final(),
        cipher.getAuthTag(),
      ])
      return { encrypted: data.toString('base64url'), uri: totp(username, secret).toString() }
    },
    verify(username, encrypted, last, token, timestamp = Date.now()) {
      if (!encrypted || typeof token !== 'string' || !/^\d{6}$/.test(token)) return null
      const data = Buffer.from(encrypted, 'base64url')
      const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
      cipher.setAuthTag(data.subarray(-16))
      cipher.setAAD(context(username))
      const secret = Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString('utf8')
      const factor = totp(username, secret)
      const delta = factor.validate({ token, timestamp, window: 1, afterCounter: last })
      if (delta === null) return null
      return factor.counter({ timestamp }) + delta
    },
  }
}
