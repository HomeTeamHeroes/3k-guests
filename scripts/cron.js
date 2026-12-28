import { timingSafeEqual } from 'node:crypto'
import { scheduled } from '../postgres/scheduled.js'

export default async function handleCron(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end()
  const secret = process.env.CRON_SECRET
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(req.headers.authorization || '')
  if (
    !secret ||
    secret.length < 32 ||
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  )
    return res.writeHead(401).end()
  try {
    const result = await scheduled(process.env)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result))
  } catch {
    res.writeHead(503).end()
  }
}
