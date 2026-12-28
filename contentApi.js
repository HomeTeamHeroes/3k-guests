import { Router, json } from 'express'

// The only write capability here applies targeted edits to a draft. Staff actions stay separate.
export function contentApi({ authenticate, readLive, readDraft, editDraft, allowPhotos, fail }) {
  const router = Router()
  async function authenticateRequest(req, res, next) {
    res.set('Cache-Control', 'no-store')
    const headers =
      req.headersDistinct?.authorization ?? (req.headers.authorization ? [req.headers.authorization] : [])
    const key = headers?.length === 1 && (await authenticate(headers[0]))
    if (!key) {
      res.set('WWW-Authenticate', 'Bearer realm="3k-content"')
      return fail(res, 401, 'unauthorized')
    }
    res.locals.key = key
    next()
  }
  router.use(authenticateRequest)
  function methods(...allowed) {
    return (req, res, next) => {
      if (allowed.includes(req.method)) return next()
      res.set('Allow', allowed.join(', '))
      return fail(res, 405, 'method')
    }
  }
  function requirePermission(permission) {
    return (req, res, next) => {
      const { scope, permissions } = res.locals.key
      if (req.params.scope !== scope || !permissions.includes(permission)) return fail(res, 403, 'forbidden')
      next()
    }
  }
  router.all('/scopes', methods('GET'), (req, res) => {
    const { scope, permissions } = res.locals.key
    res.json({ scopes: [{ id: scope, permissions }] })
  })
  router.all('/:scope/live', methods('GET'), requirePermission('content:read'), async (req, res) => {
    const { scope } = req.params
    res.json({ scope, live: await readLive(scope, allowPhotos(req)) })
  })
  router.all('/:scope/draft', methods('GET', 'PATCH'))
  router.get('/:scope/draft', requirePermission('draft:read'), async (req, res) => {
    const { scope } = req.params
    res.json({ scope, ...(await readDraft(scope)) })
  })

  const canEdit = requirePermission('draft:write')
  const parseBatch = [
    canEdit,
    (req, res, next) => (req.is('application/json') ? next() : fail(res, 415, 'jsonRequired')),
    json({ limit: '256kb' }),
    // A key may expire or be revoked while the request body is arriving.
    authenticateRequest,
    canEdit,
  ]
  function edit(save) {
    return async (req, res) => {
      const { scope } = req.params
      const { status, ...result } = await editDraft(scope, req.body, save, res.locals.key)
      if (status) return res.status(status).json(result)
      res.json({ scope, ...result })
    }
  }
  router.all('/:scope/validate', methods('POST'), ...parseBatch, edit(false))
  router.patch('/:scope/draft', ...parseBatch, edit(true))
  router.use((req, res) => fail(res, 404, 'missing'))
  router.use((err, req, res, next) => {
    if (err.status === 413) return fail(res, 413, 'tooLarge')
    if (err.status === 415) return fail(res, 415, 'jsonRequired')
    if (err.status === 400) return fail(res, 400, 'request')
    next(err)
  })
  return router
}
