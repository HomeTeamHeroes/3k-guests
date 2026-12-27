import { readGuide, rehearse, summary } from './guide.js'

export function createHandler(getPool) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow')
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST')
      return res.status(405).json({ error: 'Method not allowed' })
    }
    // Same-origin requests only. No CORS, arbitrary edits or publish operations.
    if (req.method === 'POST' && req.headers['x-pajulahti-proof'] !== 'rehearse')
      return res.status(403).json({ error: 'Rehearsal header required' })

    let client
    let discard = false
    try {
      client = await getPool().connect()
      const data = req.method === 'GET'
        ? { guide: summary(await readGuide(client)) }
        : await rehearse(client)
      return res.status(200).json(data)
    } catch {
      // Do not return or log driver messages, SQL, connection strings or role details.
      discard = true
      return res.status(503).json({ error: 'The proof is unavailable. Try again shortly.' })
    } finally {
      client?.release(discard)
    }
  }
}
