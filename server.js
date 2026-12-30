import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import { privateImages, installUploads, serveUpload } from './imageStorage.js'
import { seed } from './seed.js'
import { published, validate } from './model.js'
import { createGuideDocuments, staffBodyLimit } from './guideDocuments.js'
import { draftDictionary } from './scripts/localize.js'
import { translationHandler } from './translate.js'
import { authenticateContentKey, installContentKeys } from './contentKeys.js'
import { sqliteStore } from './guideStore.js'
import { staffAccounts, permits } from './postgres/staff.js'
import { staffFactor } from './postgres/mfa.js'
import { installDraftSnapshots } from './draftSnapshots.js'
import { contentApi } from './contentApi.js'
import { installSurveys } from './surveys.js'
import { assertLocalStorage, claimServer, hostedEnvironment, openHostedStorage } from './storage.js'
import { installLifecycle } from './lifecycle.js'
import { platformOrigin, platformStore, sessionPrefix, assetsDirectory, klubiMail } from './deployment.js'

const root = dirname(fileURLToPath(import.meta.url))
const platform = platformOrigin(process.env)
const hosted = platform ? null : hostedEnvironment(process.env)
const demo = process.argv.includes('--survey-demo')
const dev = !demo && process.argv.includes('--dev')
const reset = !demo && process.argv.includes('--admin')
const initialize = process.argv.includes('--init-storage')
if (hosted && (demo || dev)) throw new Error('Demos and development mode are disabled when hosted')
if (initialize && (!hosted || reset)) throw new Error('Initialize with GUIDE_ENV and no other modes')
if (!demo && !['0', '1'].includes(process.env.SURVEY_QUEUE_PAUSED ?? '0'))
  throw new Error('SURVEY_QUEUE_PAUSED must be 0 or 1')
const pgMode = [
  'GUIDE_PG_URL',
  'GUIDE_PG_ENV',
  'GUIDE_PG_ID',
  'GUIDE_MIGRATION_URL',
  'GUIDE_OPERATOR_URL',
].some((name) => name in process.env)
if (
  pgMode &&
  (hosted ||
    dev ||
    demo ||
    initialize ||
    reset ||
    (!process.env.DATA_DIR && !process.env.GUIDE_BLOB_READ_WRITE_TOKEN) ||
    (!platform && process.env.HOST && process.env.HOST !== '127.0.0.1') ||
    process.env.SURVEY_SMTP_HOST ||
    process.env.GUIDE_MIGRATION_URL ||
    process.env.GUIDE_OPERATOR_URL)
)
  throw new Error(
    'Private PostgreSQL rehearsal requires loopback, separate DATA_DIR or Blob, and no mail or operator credentials',
  )
const blobToken = process.env.GUIDE_BLOB_READ_WRITE_TOKEN
if (blobToken !== undefined && (!pgMode || !blobToken))
  throw new Error('Private Blob requires a configured PostgreSQL rehearsal')
const images = blobToken ? privateImages(blobToken, process.env.GUIDE_PG_ID) : null
const paused = initialize || (!demo && process.env.SURVEY_QUEUE_PAUSED === '1')
if (hosted) {
  if (!initialize && !reset && !existsSync(join(root, 'dist/index.html')))
    throw new Error('Run npm run build before starting the hosted app')
}
const data = demo
  ? mkdtempSync(join(tmpdir(), '3k-survey-demo-'))
  : resolve(process.env.DATA_DIR || join(root, 'data'))
const up = join(data, 'uploads')
const storage = hosted && openHostedStorage(process.env, initialize)
const lease = hosted && !initialize ? claimServer(data) : null
if (!storage && !images) {
  assertLocalStorage(data)
  mkdirSync(up, { recursive: true })
}
const db = pgMode ? null : (storage?.db ?? new DatabaseSync(demo ? ':memory:' : join(data, 'guide.sqlite')))
db?.exec('PRAGMA journal_mode=WAL')
if (!pgMode)
  db.exec(`
 CREATE TABLE IF NOT EXISTS auth (id INTEGER PRIMARY KEY, hash TEXT, salt TEXT, setup TEXT);
 CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, expires INTEGER);
 CREATE TABLE IF NOT EXISTS docs (id TEXT PRIMARY KEY,draft TEXT,live TEXT, version INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS history (rev INTEGER PRIMARY KEY AUTOINCREMENT,doc TEXT,created TEXT,content TEXT);`)
const sql = (q, ...args) => db.prepare(q).run(...args)
const get = (q, ...args) => db.prepare(q).get(...args)
function transaction(fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
if (!pgMode && !demo) {
  installDraftSnapshots(db)
  installContentKeys(db)
}
const guideStore = pgMode
  ? platformStore({
      url: process.env.GUIDE_PG_URL,
      id: process.env.GUIDE_PG_ID,
      environment: process.env.GUIDE_PG_ENV,
    })
  : sqliteStore(db)
if (pgMode) await guideStore.read(() => {})
const documents = createGuideDocuments(guideStore, demo, pgMode)
const campus = guideStore.campus ?? 'pajulahti'
const scopes = hosted || pgMode ? ['shared', campus] : ['shared', 'pajulahti', 'kisakallio']
const seedAllowed = !hosted || initialize
for (const id of seedAllowed && !pgMode ? scopes : [])
  if (!get('SELECT id FROM docs WHERE id=?', id)) {
    const doc = validate(id, seed(id))
    const raw = JSON.stringify(doc)
    transaction(() => {
      sql('INSERT INTO docs(id,draft,live) VALUES (?,?,?)', id, raw, JSON.stringify(published(doc)))
      sql('INSERT INTO history(doc,created,content) VALUES (?,?,?)', id, new Date().toISOString(), raw)
    })
  }
// Upgrade untouched guides once. An existing edit must never be replaced by sample content.
if (!hosted && !pgMode)
  transaction(() => {
    for (const id of scopes) {
      const row = get('SELECT version,draft FROM docs WHERE id=?', id)
      const old = JSON.parse(row.draft)
      const upgraded =
        id === 'shared'
          ? old.ui.previousCard
          : old.pages.find((p) => p.id === 'home')?.sections.some((s) => s.layout === 'stay')
      if (upgraded || row.version !== 1) continue
      const next = validate(id, seed(id)),
        raw = JSON.stringify(next)
      sql(
        'UPDATE docs SET draft=?,live=?,version=version+1 WHERE id=?',
        raw,
        JSON.stringify(published(next)),
        id,
      )
      sql('INSERT INTO history(doc,created,content) VALUES (?,?,?)', id, new Date().toISOString(), raw)
    }
  })
const secret = () => randomBytes(32).toString('hex')
const digest = (s) => createHash('sha256').update(s).digest('hex')
const tokenFile = join(data, 'admin-setup.txt')
function setPassword(password) {
  const salt = secret()
  sql(
    'INSERT OR REPLACE INTO auth(id,hash,salt) VALUES(1,?,?)',
    scryptSync(password, salt, 64).toString('hex'),
    salt,
  )
}
if (demo) setPassword(secret())
else if (!pgMode && (reset || (seedAllowed && !get('SELECT id FROM auth')))) {
  const token = secret()
  writeFileSync(tokenFile, token + '\n', { mode: 0o600 })
  transaction(() => {
    sql('INSERT OR REPLACE INTO auth(id,setup) VALUES(1,?)', digest(token))
    sql('DELETE FROM sessions')
  })
}
if (!pgMode && get('SELECT setup FROM auth').setup)
  console.log('First login at /admin with the one-time setup code in ' + tokenFile)
if (reset) {
  db.close()
  lease?.close()
  process.exit(0)
}

const app = express(),
  server = createServer(app)
const host = demo ? '127.0.0.1' : process.env.HOST || '127.0.0.1'
if (demo) {
  app.use((req, res, next) => {
    if (req.hostname !== host || req.headers['x-forwarded-host']) return res.sendStatus(403)
    res.set('Cache-Control', 'no-store')
    next()
  })
}
// Starter photography is available for local review. External hosting needs explicit clearance.
const localOnly = !platform && ['127.0.0.1', 'localhost', '::1'].includes(host)
const allowPhotos = (req) =>
  process.env.PHOTO_REUSE_CONFIRMED === '1' ||
  (!hosted &&
    localOnly &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(req.hostname) &&
    !req.headers['x-forwarded-host'])
app.disable('x-powered-by')
if (platform)
  app.use((req, res, next) => {
    res.set('X-Robots-Tag', 'noindex, nofollow')
    if ('https://' + req.headers.host !== platform || req.headers['x-forwarded-proto'] !== 'https')
      return res.set('Cache-Control', 'no-store').sendStatus(403)
    next()
  })
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff')
  if (/^\/(?:api|uploads|admin|preview|survey)(?:\/|$)/i.test(req.path)) res.set('Cache-Control', 'no-store')
  res.set('Referrer-Policy', 'same-origin')
  res.set('X-Frame-Options', 'SAMEORIGIN')
  if (!dev)
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'; form-action 'self'; object-src 'none'; base-uri 'none'" +
        (images && req.path.startsWith('/admin') ? "; connect-src 'self' https://vercel.com/api/blob/" : ''),
    )
  next()
})
const fail = (res, status, error) => res.status(status).json({ error })
const lifecycle = installLifecycle({
  app,
  server,
  db,
  storage,
  lease,
  guideStore,
  stopQueue: () => queue.stop(),
})
// Cookies on loopback share a host even when servers listen on different ports.
const cookies = {
  prefix: platform ? sessionPrefix : demo ? 'demo_' : pgMode ? 'rehearsal_' : hosted ? hosted + '_' : '',
  options: {
    httpOnly: true,
    sameSite: 'strict',
    secure: !!platform || !!hosted || (!demo && process.env.SECURE_COOKIE === '1'),
  },
}
const staffCookie = cookies.prefix + 'guide'
const staffPattern = new RegExp('(?:^|; *)' + staffCookie + '=([a-f0-9]{64})')
const keyOf = (req) => digest(req.headers.cookie?.match(staffPattern)?.[1] || '')
const factor = pgMode ? (guideStore.accounts?.factor ?? staffFactor(process.env)) : null
const accounts = pgMode
  ? staffAccounts(guideStore.accounts ?? guideStore, staffCookie, cookies.options, fail, factor)
  : null
const logged = (req) =>
  pgMode ? !!req.staff : !!get('SELECT 1 FROM sessions WHERE key=? AND expires>?', keyOf(req), Date.now())
const allowed = (req, permission) => (pgMode ? permits(req.staff, permission) : logged(req))
const guard = (permission) => (req, res, next) =>
  allowed(req, permission) ? next() : fail(res, 403, 'forbidden')
if (!demo) {
  app.use(
    '/api/content/v1',
    contentApi({
      authenticate: (header) => authenticateContentKey(guideStore, header),
      readLive: documents.readLive,
      readDraft: documents.readDraft,
      editDraft: documents.editDraft,
      allowPhotos,
      fail,
    }),
  )
}
app.use('/api/content', (req, res) => fail(res, 404, 'missing'))
// A misdirected integration request must never inherit an accompanying browser session.
app.use(['/api', '/uploads'], (req, res, next) => {
  if (
    (req.headersDistinct?.authorization ?? [req.headers.authorization]).some((h) =>
      /^Bearer +3k_content_/i.test(h),
    )
  )
    return fail(res, 403, 'forbidden')
  next()
})
if (accounts) app.use(['/uploads', '/images'], accounts.identify)
app.use('/images', (req, res, next) =>
  /\.webp$/i.test(req.path) && !allowPhotos(req) && !allowed(req, 'guide') ? res.sendStatus(404) : next(),
)
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    if (
      req.headers['x-guide'] !== 'staff' ||
      (req.headers.origin &&
        (pgMode
          ? req.headers.origin !== (platform ?? req.protocol + '://' + req.headers.host)
          : new URL(req.headers.origin).host !== req.headers.host))
    )
      return fail(res, 403, 'origin')
  }
  next()
})
app.use('/api', express.json({ limit: staffBodyLimit }))
app.get('/api/public/guide', async (req, res) => {
  if (req.originalUrl !== '/api/public/guide' || req.headers.authorization) return fail(res, 400, 'request')
  const photos = allowPhotos(req)
  const { body, etag } = await documents.publicGuide(photos)
  res.set('ETag', etag).type('json')
  if (!demo) {
    res.vary('X-Forwarded-Host')
    const shared = !photos || process.env.PHOTO_REUSE_CONFIRMED === '1'
    res.set('Cache-Control', (shared ? 'public' : 'private') + ', no-cache, must-revalidate')
  }
  if (req.headers['if-none-match'] === etag) return res.status(304).end()
  res.send(body)
})
if (accounts) app.use('/api', accounts.identify)
const pairedAdmin =
  !!guideStore.accounts && platform === 'https://' + campus + '-guide-stg-1228.vercel.app'
if (pairedAdmin) app.post('/api/admin-switch/:step', accounts.switchCampus)
app.get('/api/guide', async (req, res) => {
  const preview = req.query.preview === '1'
  if (preview && !logged(req)) return fail(res, 401, 'login')
  if (preview && !allowed(req, 'guide')) return fail(res, 403, 'forbidden')
  res.json(await documents.readGuide(preview, allowPhotos(req)))
})
app.get('/api/session', async (req, res) =>
  res.json({
    logged: logged(req),
    ...(factor && { mfa: true }),
    ...(guideStore.accounts && { sharedStaff: true }),
    ...(pairedAdmin && (await accounts.canSwitch(req)) && { campusSwitch: true }),
    ...(images && allowed(req, 'edit') && { directUploads: true }),
    setup: !pgMode && !!get('SELECT setup FROM auth').setup,
    ...(pgMode && {
      named: true,
      role: req.staff?.role,
      publish: allowed(req, 'publish'),
      edit: allowed(req, 'edit'),
      guide: allowed(req, 'guide'),
      surveys: ['campaigns', 'reception', 'export'].some((grant) => allowed(req, grant)),
    }),
    ...((hosted || pgMode) && { campus }),
  }),
)
const attempts = new Map()
app.post('/api/login', accounts?.login ?? localLogin)
function localLogin(req, res) {
  const now = Date.now(),
    ip = req.socket.remoteAddress,
    tries = attempts.get(ip)?.filter((i) => i > now - 300000) || []
  if (tries.length >= 8) return fail(res, 429, 'rate')
  attempts.set(ip, [...tries, now])
  const { password, code } = req.body || {}
  const user = get('SELECT * FROM auth WHERE id=1')
  if (typeof password !== 'string' || password.length > 256) return fail(res, 400, 'password')
  if (user.setup) {
    if (typeof code !== 'string' || digest(code.trim()) !== user.setup) return fail(res, 401, 'incorrect')
    if (password.length < 12) return fail(res, 400, 'password')
    setPassword(password)
    if (existsSync(tokenFile)) unlinkSync(tokenFile)
  } else if (!timingSafeEqual(scryptSync(password, user.salt, 64), Buffer.from(user.hash, 'hex')))
    return fail(res, 401, 'incorrect')
  attempts.delete(ip)
  startSession(req, res)
}
function startSession(req, res) {
  const now = Date.now()
  const session = secret(),
    duration = 8 * 3600 * 1000
  sql('DELETE FROM sessions WHERE expires<? OR key=?', now, keyOf(req))
  sql('INSERT INTO sessions VALUES (?,?)', digest(session), now + duration)
  res.cookie(staffCookie, session, { ...cookies.options, maxAge: duration }).json({ ok: true })
}
const queue = installSurveys({
  mail: pgMode ? klubiMail(process.env) : null,
  app,
  db,
  store: guideStore,
  authorize: accounts?.authorize,
  server,
  logged,
  fail,
  transaction,
  demo,
  cookies,
  paused,
  campus: hosted || pgMode ? campus : null,
})
if (demo) {
  const { installDemo } = await import('./scripts/survey-demo.js')
  await installDemo({ app, db, queue, transaction, startSession })
}
app.use('/api', (req, res, next) => (logged(req) ? next() : fail(res, 401, 'login')))
app.post(
  '/api/logout',
  accounts?.logout ??
    ((req, res) => {
      sql('DELETE FROM sessions WHERE key=?', keyOf(req))
      res.clearCookie(staffCookie, cookies.options).json({ ok: true })
    }),
)
app.use('/api/upload', guard('edit'))
installUploads(app, { images, dir: up, fail })
app.use('/api/docs/:id', (req, res, next) =>
  scopes.includes(req.params.id) ? guard('guide')(req, res, next) : fail(res, 404, 'missing'),
)
// Only the protected fictional rehearsal can use deployment identity. Never
// accept client-supplied AI credentials locally or activate this in production.
function translationCredential(req) {
  if (demo || hosted || process.env.GUIDE_PG_ENV === 'production') return
  if (platform) return req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN
  return process.env.AI_GATEWAY_API_KEY
}
function staffResponse(req, res, state) {
  if (req.query.translations !== '1') return res.json(state)
  res.json({
    ...state,
    dictionary: draftDictionary(state.draft),
    ai: allowed(req, 'edit') && Boolean(translationCredential(req)),
  })
}
app.get('/api/docs/:id', async (req, res) =>
  staffResponse(req, res, await documents.staffState(req.params.id)),
)
app.post(
  '/api/docs/:id/translate',
  guard('edit'),
  translationHandler({ credential: translationCredential, session: keyOf, fail }),
)
if (documents.reviews) {
  const path = '/api/docs/' + campus + '/snapshots'
  app.get(path, async (req, res) => res.json(await documents.reviews.list()))
  app.get(path + '/:snapshot', async (req, res) => {
    const review = await documents.reviews.compare(req.params.snapshot)
    if (!review) return fail(res, 404, 'missing')
    res.json(review)
  })
  app.post(path + '/:snapshot/undo', guard('edit'), async (req, res) => {
    const result = await documents.reviews.undo(req.params.snapshot, req.body, accounts?.authorize(req))
    if (result.error) return fail(res, result.status, result.error)
    staffResponse(req, res, result.state)
  })
}
app.post('/api/docs/:id/:action', async (req, res) => {
  const { id, action } = req.params
  const permission = action === 'publish' ? 'publish' : 'edit'
  if (!allowed(req, permission)) return fail(res, 403, 'forbidden')
  const result = await documents.staffEdit(id, action, req.body || {}, accounts?.authorize(req, permission))
  if (result.error) return fail(res, result.status, result.error)
  staffResponse(req, res, result.state)
})
app.use('/api', (req, res) => fail(res, 404, 'missing'))
app.get('/uploads/:name', serveUpload({ images, dir: up, logged: (req) => allowed(req, 'guide'), documents }))
if (dev) {
  const vite = await import('vite')
  const v = await vite.createServer({
    server: {
      middlewareMode: true,
      hmr: { server },
      fs: { deny: ['**/data/**', '**/tmp/**', '**/.env*', '**/*.sqlite*', '**/admin-setup.txt'] },
    },
    appType: 'spa',
  })
  app.use(v.middlewares)
} else if (hosted || pgMode) {
  const dist = join(root, platform ? assetsDirectory : pgMode ? 'dist/pilot' : 'dist')
  if (pgMode)
    app.use((req, res, next) => {
      let path
      try {
        path = decodeURIComponent(req.path)
      } catch {
        return res.sendStatus(400)
      }
      if (/(?:^|\/)map(?:\/|$)/i.test(path)) return res.sendStatus(404)
      next()
    })
  const html = platform ? readFileSync(new URL('./dist/index.html', import.meta.url), 'utf8') : null
  const images = new Set([
    '/images/logo.svg',
    '/images/logo-color.svg',
    ...(!pgMode ? ['/images/pajulahti.svg'] : []),
    ...seed(campus).media.map((item) => item.src),
  ])
  app.use('/assets', express.static(join(dist, 'assets'), { index: false, immutable: true, maxAge: '1y' }))
  app.get('/images/:name', (req, res) =>
    images.has(req.path)
      ? res.sendFile(join(pgMode && !platform ? join(root, 'dist') : dist, req.path))
      : res.sendStatus(404),
  )
  app.get('/mark.svg', (req, res) =>
    res.sendFile(join(pgMode && !platform ? join(root, 'dist') : dist, 'mark.svg')),
  )
  app.get(
    new RegExp(`^(?:/|/survey|/admin(?:/.*)?|/(?:preview/)?${campus}(?:/.*)?|/preview/?)$`),
    (req, res) =>
      platform
        ? res.set('Cache-Control', 'no-store').type('html').send(html)
        : res.sendFile(join(dist, 'index.html')),
  )
} else {
  app.use(express.static(join(root, 'dist'), { index: false }))
  app.get(/^(?:\/|\/survey|\/(?:admin|preview|pajulahti|kisakallio)(?:\/.*)?)$/, (req, res) =>
    res.sendFile(join(root, 'dist', 'index.html')),
  )
}
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err.name === 'ZodError') return fail(res, 422, 'validation')
  if (err.status === 413) return fail(res, 413, 'image')
  if (err.status === 404) return res.sendStatus(404)
  console.error(pgMode ? 'Private guide request failed' : err.message)
  fail(res, 400, 'request')
})
if (initialize) {
  const id = storage.finish()
  console.log('Initialized private Pajulahti storage. Set GUIDE_STORAGE_ID=' + id)
} else if (!platform) {
  if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
    lifecycle.handleSignals()
  server.listen(Number(demo ? process.env.SURVEY_DEMO_PORT || 4180 : process.env.PORT || 4173), host, () =>
    console.log('Guest guide http://' + host + ':' + server.address().port + (demo ? '/demo' : '')),
  )
}
export { server, db, guideStore }
export default app
