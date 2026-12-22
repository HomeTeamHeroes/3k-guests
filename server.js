import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import sharp from 'sharp'
import { seed } from './seed.js'
import { upgradeArrivalDirections } from './guestbook.js'
import { published, validate, ready, validEventLinks } from './model.js'
import { addSwedish } from './scripts/localize.js'

const root = dirname(fileURLToPath(import.meta.url))
const data = resolve(process.env.DATA_DIR || join(root, 'data'))
const up = join(data, 'uploads')
mkdirSync(up, { recursive: true })
const db = new DatabaseSync(join(data, 'guide.sqlite'))
db.exec(`PRAGMA journal_mode=WAL;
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
const scopes = ['shared', 'pajulahti', 'kisakallio']
for (const id of scopes)
  if (!get('SELECT id FROM docs WHERE id=?', id)) {
    const doc = validate(id, seed(id))
    const raw = JSON.stringify(doc)
    transaction(() => {
      sql('INSERT INTO docs(id,draft,live) VALUES (?,?,?)', id, raw, JSON.stringify(published(doc)))
      sql('INSERT INTO history(doc,created,content) VALUES (?,?,?)', id, new Date().toISOString(), raw)
    })
  }
// Upgrade untouched guides once. An existing edit must never be replaced by sample content.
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
const reset = process.argv.includes('--admin')
if (reset || !get('SELECT id FROM auth')) {
  const token = secret()
  writeFileSync(tokenFile, token + '\n', { mode: 0o600 })
  transaction(() => {
    sql('INSERT OR REPLACE INTO auth(id,setup) VALUES(1,?)', digest(token))
    sql('DELETE FROM sessions')
  })
}
if (get('SELECT setup FROM auth').setup)
  console.log('First login at /admin with the one-time setup code in ' + tokenFile)
if (reset) process.exit(0)

const app = express(),
  server = createServer(app)
const dev = process.argv.includes('--dev')
const host = process.env.HOST || '127.0.0.1'
// Starter photography is available for local review. External hosting needs explicit clearance.
const localOnly = ['127.0.0.1', 'localhost', '::1'].includes(host)
const allowPhotos = (req) =>
  process.env.PHOTO_REUSE_CONFIRMED === '1' ||
  (localOnly &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(req.hostname) &&
    !req.headers['x-forwarded-host'])
app.use('/images', (req, res, next) =>
  /\.webp$/i.test(req.path) && !allowPhotos(req) && !logged(req) ? res.sendStatus(404) : next(),
)
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('Referrer-Policy', 'same-origin')
  res.set('X-Frame-Options', 'SAMEORIGIN')
  if (!dev)
    res.set(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'; form-action 'self'; object-src 'none'; base-uri 'none'",
    )
  next()
})
const fail = (res, status, error) => res.status(status).json({ error })
const keyOf = (req) => digest(req.headers.cookie?.match(/(?:^|; *)guide=([a-f0-9]{64})/)?.[1] || '')
const logged = (req) => !!get('SELECT 1 FROM sessions WHERE key=? AND expires>?', keyOf(req), Date.now())
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (req.method !== 'GET') {
    if (
      req.headers['x-guide'] !== 'staff' ||
      (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
    )
      return fail(res, 403, 'origin')
  }
  next()
})
app.get('/api/guide', (req, res) => {
  const preview = req.query.preview === '1'
  const showStarterPhotos = allowPhotos(req)
  if (preview && !logged(req)) return fail(res, 401, 'login')
  const rows = db.prepare('SELECT id,' + (preview ? 'draft' : 'live') + ' as doc FROM docs').all()
  const result = {}
  for (const { id, doc } of rows) {
    const record = upgradeArrivalDirections(JSON.parse(doc))
    if (!showStarterPhotos && record.media)
      record.media = record.media.filter((m) => !m.src.startsWith('/images/'))
    result[id] = preview || !showStarterPhotos ? published(record) : record
  }
  addSwedish(result)
  res.json(result)
})
app.get('/api/session', (req, res) =>
  res.json({ logged: logged(req), setup: !!get('SELECT setup FROM auth').setup }),
)
app.use('/api', express.json({ limit: '3mb' }))
const attempts = new Map()
app.post('/api/login', (req, res) => {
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
    const salt = secret()
    sql(
      'UPDATE auth SET hash=?,salt=?,setup=NULL WHERE id=1',
      scryptSync(password, salt, 64).toString('hex'),
      salt,
    )
    if (existsSync(tokenFile)) unlinkSync(tokenFile)
  } else if (!timingSafeEqual(scryptSync(password, user.salt, 64), Buffer.from(user.hash, 'hex')))
    return fail(res, 401, 'incorrect')
  attempts.delete(ip)
  const session = secret(),
    duration = 8 * 3600 * 1000
  sql('DELETE FROM sessions WHERE expires<? OR key=?', now, keyOf(req))
  sql('INSERT INTO sessions VALUES (?,?)', digest(session), now + duration)
  res
    .cookie('guide', session, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.SECURE_COOKIE === '1',
      maxAge: duration,
    })
    .json({ ok: true })
})
app.use('/api', (req, res, next) => (logged(req) ? next() : fail(res, 401, 'login')))
app.post('/api/logout', (req, res) => {
  sql('DELETE FROM sessions WHERE key=?', keyOf(req))
  res.clearCookie('guide').json({ ok: true })
})
app.post(
  '/api/upload',
  express.raw({ type: ['image/jpeg', 'image/webp', 'image/png', 'image/avif'], limit: '16mb' }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body)) return fail(res, 415, 'image')
    try {
      const name = randomUUID() + '.webp'
      const img = sharp(req.body, { limitInputPixels: 50000000 })
      if (!['png', 'jpeg', 'webp', 'heif'].includes((await img.metadata()).format))
        return fail(res, 415, 'image')
      await img
        .rotate()
        .resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 90 })
        .toFile(join(up, name))
      res.json({ src: '/uploads/' + name })
    } catch {
      return fail(res, 400, 'image')
    }
  },
)
app.use('/api/docs/:id', (req, res, next) =>
  scopes.includes(req.params.id) ? next() : fail(res, 404, 'missing'),
)
function state(id) {
  const row = get('SELECT draft,version FROM docs WHERE id=?', id)
  return {
    draft: upgradeArrivalDirections(JSON.parse(row.draft)),
    version: row.version,
    history: db.prepare('SELECT rev,created FROM history WHERE doc=? ORDER BY rev DESC').all(id),
  }
}
app.get('/api/docs/:id', (req, res) => res.json(state(req.params.id)))
app.post('/api/docs/:id/:action', (req, res) => {
  const { id, action } = req.params,
    { version, rev, draft } = req.body || {}
  if (!['save', 'publish', 'restore'].includes(action)) return fail(res, 404, 'missing')
  const old = get('SELECT version FROM docs WHERE id=?', id)
  if (version !== old.version) return fail(res, 409, 'conflict')
  const raw =
    action === 'restore' ? get('SELECT content FROM history WHERE doc=? AND rev=?', id, rev)?.content : null
  if (action === 'restore' && !raw) return fail(res, 404, 'missing')
  const parsed = validate(id, raw ? JSON.parse(raw) : draft)
  if (action === 'publish' && !validEventLinks(parsed)) return fail(res, 422, 'eventLink')
  if (action === 'publish' && !ready(parsed)) return fail(res, 422, 'structure')
  const json = JSON.stringify(parsed)
  transaction(() => {
    sql('UPDATE docs SET draft=?,version=version+1 WHERE id=?', json, id)
    if (action === 'publish') {
      sql('UPDATE docs SET live=? WHERE id=?', JSON.stringify(published(parsed)), id)
      sql('INSERT INTO history(doc,created,content) VALUES(?,?,?)', id, new Date().toISOString(), json)
    }
  })
  res.json(state(id))
})
app.use('/api', (req, res) => fail(res, 404, 'missing'))
app.get('/uploads/:name', (req, res) => {
  if (!/^[a-f0-9-]+\.webp$/.test(req.params.name)) return res.sendStatus(404)
  if (!logged(req) && !get('SELECT 1 FROM docs WHERE instr(live,?)>0', req.path)) return res.sendStatus(404)
  res.set('Cache-Control', 'private, no-store').sendFile(join(up, req.params.name))
})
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
} else {
  app.use(express.static(join(root, 'dist'), { index: false }))
  app.get(/^(?:\/|\/(?:admin|preview|pajulahti|kisakallio)(?:\/.*)?)$/, (req, res) =>
    res.sendFile(join(root, 'dist', 'index.html')),
  )
}
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err.name === 'ZodError') return fail(res, 422, 'validation')
  if (err.status === 413) return fail(res, 413, 'image')
  if (err.status === 404) return res.sendStatus(404)
  console.error(err.message)
  fail(res, 400, 'request')
})
server.listen(Number(process.env.PORT || 4173), host, () =>
  console.log('Guest guide http://' + host + ':' + server.address().port),
)
export { server, db }
