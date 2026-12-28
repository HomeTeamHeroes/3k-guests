import { timingSafeEqual } from 'node:crypto'
import { productionOrigin } from './productionHost.js'

// Authenticate before loading any operator settings or opening a connection.
// Only the job-specific variables cross into the same checks as a local run.
export function productionJob(service, run) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    if (req.method !== 'GET') return res.writeHead(405, { Allow: 'GET' }).end()
    const secret = process.env.CRON_SECRET
    const actual = Buffer.from(req.headers.authorization || '')
    const expected = Buffer.from('Bearer ' + secret)
    if (
      !secret ||
      secret.length < 32 ||
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    )
      return res.writeHead(401).end()
    try {
      productionOrigin(process.env, service)
      const settings = Object.fromEntries(
        Object.entries(process.env).filter(
          ([name]) =>
            !name.startsWith('VERCEL') && name !== 'CRON_SECRET' && name !== 'GUIDE_PRODUCTION_PROJECT_ID',
        ),
      )
      const result = await run(settings)
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result))
    } catch {
      // Do not surface database, storage or provider errors in HTTP or logs.
      res.writeHead(503).end()
    }
  }
}
