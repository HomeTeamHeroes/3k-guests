// The protected package has no setting that can route traffic to the guide.
// Only a separately reviewed release can mount the customer application.
import express from 'express'
import { verifyProductionImages } from './postgres/productionImages.js'

const gate = express()
gate.disable('x-powered-by')
gate.use(async (req, res) => {
  res.set('Cache-Control', 'private, no-store')
  res.set('X-Robots-Tag', 'noindex, nofollow')
  if (req.method === 'GET' && req.originalUrl === '/healthz')
    return res.status(200).json({ status: 'closed' })
  if (req.method === 'GET' && req.originalUrl === '/readyz' && process.env.GUIDE_PG_URL) {
    try {
      const { guideStore } = await import('./guide-app.js')
      await guideStore.publications({})
      await verifyProductionImages(process.env)
      return res.status(200).json({ status: 'closed', storage: 'ready' })
    } catch {
      // Do not return or log connection details or application errors.
    }
  }
  return res.status(503).json({ status: 'closed' })
})
export default gate
