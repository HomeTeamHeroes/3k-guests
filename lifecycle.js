import { sqliteStore } from './guideStore.js'

// Health checks must never return filesystem paths, error messages or guest data.
export function installLifecycle({ app, server, db, storage, lease, guideStore = sqliteStore(db), stopQueue }) {
  let draining = false
  let closing
  app.get('/healthz', (_req, res) => res.set('Cache-Control', 'no-store').json({ status: 'ok' }))
  app.use((_req, res, next) => {
    if (draining)
      return res
        .set({ 'Cache-Control': 'no-store', Connection: 'close' })
        .status(503)
        .json({ status: 'unavailable' })
    next()
  })
  app.get('/readyz', async (_req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      if (storage) storage.check()
      else await guideStore.read((sql) => sql.get('SELECT 1 FROM docs LIMIT 1'))
      res.json({ status: 'ready' })
    } catch {
      res.status(503).json({ status: 'unavailable' })
    }
  })

  function shutdown() {
    if (closing) return closing
    draining = true
    const pending = stopQueue()
    const requests = new Promise((resolve) => server.close(resolve))
    closing = Promise.all([requests, pending]).then(async () => {
      await guideStore.close?.()
      db?.close()
      lease?.close()
    })
    return closing
  }

  function handleSignals() {
    function stop() {
      if (draining) return
      // Leave interrupted SMTP claims in 'sending' for manual reconciliation
      // on the next active start. Never guess whether a relay accepted mail.
      const deadline = setTimeout(() => {
        console.error('Shutdown timed out')
        process.exit(1)
      }, 25000)
      shutdown().then(
        () => clearTimeout(deadline),
        () => {
          console.error('Shutdown failed')
          process.exit(1)
        },
      )
    }
    process.on('SIGINT', stop)
    process.on('SIGTERM', stop)
  }
  return { shutdown, handleSignals }
}
