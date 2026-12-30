import { createHash } from 'node:crypto'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { z } from 'zod'
import { klubiMessage } from '../klubiTemplates.js'

const host = 'klubi-mail-stg-1228.vercel.app'
const team = 'jussi-saarinens-projects'
const issuer = 'https://oidc.vercel.com/' + team
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks'), { timeoutDuration: 3000 })
const address = z
  .string()
  .email()
  .max(254)
  .refine((s) => !s.toLowerCase().endsWith('.invalid'))
const callers = z
  .strictObject({
    owner: z.string().regex(/^team_[a-zA-Z0-9]+$/),
    pajulahti: z.string().regex(/^prj_[a-zA-Z0-9]+$/),
    kisakallio: z.string().regex(/^prj_[a-zA-Z0-9]+$/),
  })
  .refine((value) => value.pajulahti !== value.kisakallio)
const request = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('status') }),
  z.strictObject({
    action: z.literal('send'),
    recipientHash: z.string().regex(/^[a-f0-9]{64}$/),
    code: z.string().regex(/^[0-9]{6}$/),
    lang: z.enum(['fi', 'sv', 'en']),
    intent: z.enum(['join', 'login', 'recover']),
  }),
])

// Deployment Protection verifies the calling project at the edge. Bind its signed
// identity to a campus again here, even for requests with an interactive SSO session.
export async function identify(authorization, allowed, jwks = keys) {
  const match = /^Bearer ([^ ]+)$/.exec(authorization ?? '')
  if (!match) return
  const { payload } = await jwtVerify(match[1], jwks, {
    algorithms: ['RS256'],
    issuer,
    audience: 'https://vercel.com/' + team,
    requiredClaims: ['exp', 'iat', 'deployment_id'],
  })
  if (payload.environment !== 'production' || payload.owner_id !== allowed.owner) return
  return ['pajulahti', 'kisakallio'].find(
    (campus) =>
      payload.project_id === allowed[campus] &&
      payload.sub === 'owner:' + team + ':project:' + campus + '-guide-stg-1228:environment:production',
  )
}

// The receiving mailbox, sender, campus, markup and subject cannot be chosen by the caller.
export async function deliver(body, campus, env, send = fetch, sandbox = false) {
  const input = request.parse(body)
  const email = address.parse(env.GUIDE_KLUBI_RECIPIENT?.trim().toLowerCase())
  const sender = address.parse(env.GUIDE_KLUBI_FROM)
  const key = env.GUIDE_KLUBI_BREVO_API
  const recipientHash = createHash('sha256').update(email).digest('hex')
  if (!key && input.action === 'status') return { campus, ready: false }
  if (!key || !/^\S{20,512}$/.test(key)) throw Error('Configuration')
  if (input.action === 'status') return { campus, ready: true, recipientHash }
  if (input.recipientHash !== recipientHash) throw Error('Recipient')
  const message = klubiMessage({ ...input, email, campus })
  const name = campus === 'pajulahti' ? 'Pajulahti Klubi' : 'Kisakallio Klubi'
  const response = await send('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: sender, name },
      to: [{ email }],
      ...(sandbox ? { headers: { 'X-Sib-Sandbox': 'drop' } } : {}),
      subject: '[TEST] ' + message.subject,
      textContent: message.text,
      htmlContent: message.html,
    }),
  })
  if (response.status !== 201 || !(await response.json()).messageId) throw Error('Delivery')
  return { campus, sent: true }
}

export default async function handle(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'POST') return res.writeHead(405, { Allow: 'POST' }).end()
  const env = process.env
  if (
    env.VERCEL_ENV !== 'production' ||
    env.VERCEL_PROJECT_PRODUCTION_URL !== host ||
    req.headers.host !== host ||
    req.headers['content-type'] !== 'application/json' ||
    Number(req.headers['content-length']) > 1024
  )
    return res.writeHead(403).end()
  let campus
  try {
    campus = await identify(req.headers.authorization, callers.parse(JSON.parse(env.KLUBI_MAIL_CALLERS)))
  } catch {
    return res.writeHead(403).end()
  }
  if (!campus) return res.writeHead(403).end()
  try {
    const result = await deliver(req.body, campus, env)
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result))
  } catch {
    return res.writeHead(503).end()
  }
}
