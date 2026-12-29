// Separate application package for an isolated, sign-in protected project.
// The closed entry point never imports this module.
import express from 'express'
import { platformOrigin } from './deployment.js'
import { verifyProductionImages } from './postgres/productionImages.js'

const app = express()
app.disable('x-powered-by')
app.use(async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store')
  res.set('X-Robots-Tag', 'noindex, nofollow')
  try {
    const origin = platformOrigin(process.env)
    if ('https://' + req.headers.host !== origin || req.headers['x-forwarded-proto'] !== 'https')
      return res.sendStatus(403)
    if (req.method === 'GET' && req.originalUrl === '/healthz') return res.json({ status: 'candidate' })
    const { default: guide, guideStore } = await import('./guide-app.js')
    await verifyProductionImages(process.env)
    if (req.method === 'GET' && req.originalUrl === '/readyz') {
      await guideStore.publications({})
      return res.json({ status: 'candidate', storage: 'ready' })
    }
    return guide(req, res, next)
  } catch {
    return res.status(503).json({ status: 'closed' })
  }
})
export default app
