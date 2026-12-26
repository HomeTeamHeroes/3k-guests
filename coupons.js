import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { digest, secret } from './surveyQueue.js'
import { couponInput, memberInput, tags } from './couponModel.js'
import { wallet } from './couponRules.js'

export function installCoupons({ app, db, staff, currentVisit, campusOnly, fail, demo, transaction }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS klubi_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      tags TEXT NOT NULL, accessHash TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS klubi_sessions (
      key TEXT PRIMARY KEY, member INTEGER REFERENCES klubi_members(id) ON DELETE CASCADE, expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stay_tags (
      stay INTEGER PRIMARY KEY REFERENCES stays(id) ON DELETE CASCADE, tags TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT, campus TEXT NOT NULL, rule TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS campus_coupons ON coupons(campus);
  `)
  const run = (q, ...args) => db.prepare(q).run(...args)
  const get = (q, ...args) => db.prepare(q).get(...args)
  const readCoupons = (campus) =>
    db
      .prepare('SELECT id,rule FROM coupons WHERE campus=? ORDER BY id DESC')
      .all(campus)
      .map(({ id, rule }) => ({ ...JSON.parse(rule), id }))
  const readMembers = () =>
    db
      .prepare('SELECT id,name,email,tags FROM klubi_members ORDER BY name')
      .all()
      .map((row) => ({ ...row, tags: JSON.parse(row.tags) }))
  const path = '/api/offers/:campus'
  const cookie = demo ? 'demo_klubi' : 'klubi'
  const options = { httpOnly: true, sameSite: 'strict', secure: !demo && process.env.SECURE_COOKIE === '1' }
  const pattern = new RegExp('(?:^|; *)' + cookie + '=([a-f0-9]{64})')
  const session = (req) => digest(req.headers.cookie?.match(pattern)?.[1] || '')
  const attempts = new Map()
  app.get(path, campusOnly, (req, res) => {
    const member = get(
      'SELECT m.name,m.tags FROM klubi_members m JOIN klubi_sessions s ON m.id=s.member WHERE s.key=? AND s.expires>?',
      session(req),
      Date.now(),
    )
    if (member) member.tags = JSON.parse(member.tags)
    const visit = currentVisit(req)
    const stay =
      visit &&
      get('SELECT s.code,t.tags FROM stays s LEFT JOIN stay_tags t ON s.id=t.stay WHERE s.id=?', visit.id)
    if (stay) stay.tags = JSON.parse(stay.tags || '[]')
    res.json(
      wallet(readCoupons(req.params.campus), member, stay, !!get('SELECT 1 FROM klubi_members LIMIT 1')),
    )
  })
  app.post(path + '/login', campusOnly, (req, res) => {
    const now = Date.now()
    const ip = req.socket.remoteAddress
    for (const [key, r] of attempts) if (r.until <= now) attempts.delete(key)
    const record = attempts.get(ip) || { count: 0, until: now + 300000 }
    if (record.count >= 12) return fail(res, 429, 'rate')
    const { email, access } = z
      .object({
        email: z.string().trim().toLowerCase().max(254).email(),
        access: z.string().trim().toLowerCase().max(64),
      })
      .parse(req.body)
    const member = get('SELECT id FROM klubi_members WHERE email=? AND accessHash=?', email, digest(access))
    if (!member) {
      record.count++
      attempts.set(ip, record)
      return fail(res, 403, 'unavailable')
    }
    const key = secret()
    const duration = 86400000
    run('DELETE FROM klubi_sessions WHERE expires<=? OR key=?', now, session(req))
    run('INSERT INTO klubi_sessions VALUES(?,?,?)', digest(key), member.id, now + duration)
    res.cookie(cookie, key, { ...options, maxAge: duration }).json({ ok: true })
  })
  app.post(path + '/logout', campusOnly, (req, res) => {
    run('DELETE FROM klubi_sessions WHERE key=?', session(req))
    res.clearCookie(cookie, options).json({ ok: true })
  })

  // These routes are registered after the common staff-only guard in installSurveys.
  app.post(staff + '/tags/:id', (req, res) => {
    const values = tags.parse(req.body.tags)
    if (!get('SELECT 1 FROM stays WHERE id=? AND campus=?', req.params.id, req.params.campus))
      return fail(res, 404, 'missing')
    run(
      'INSERT INTO stay_tags VALUES(?,?) ON CONFLICT(stay) DO UPDATE SET tags=excluded.tags',
      req.params.id,
      JSON.stringify(values),
    )
    res.json({ ok: true })
  })
  app.post(staff + '/member', (req, res) => {
    const { id, name, email, tags } = memberInput.parse(req.body)
    const existing = get('SELECT id FROM klubi_members WHERE email=?', email)
    if (existing && existing.id !== id) return fail(res, 409, 'duplicate')
    const values = JSON.stringify(tags)
    if (id) {
      // Changing an address requires a new membership and a fresh code.
      if (
        !run('UPDATE klubi_members SET name=?,tags=? WHERE id=? AND email=?', name, values, id, email).changes
      )
        return fail(res, 409, 'changed')
      return res.json({ id })
    }
    const access = randomBytes(8).toString('hex')
    const created = run(
      'INSERT INTO klubi_members(name,email,tags,accessHash) VALUES(?,?,?,?)',
      name,
      email,
      values,
      digest(access),
    )
    res.json({ id: created.lastInsertRowid, access })
  })
  app.post(staff + '/rotate/:id', (req, res) => {
    const access = randomBytes(8).toString('hex')
    const changed = transaction(() => {
      run('DELETE FROM klubi_sessions WHERE member=?', req.params.id)
      return run('UPDATE klubi_members SET accessHash=? WHERE id=?', digest(access), req.params.id).changes
    })
    if (!changed) return fail(res, 404, 'missing')
    res.json({ access })
  })
  app.post(staff + '/remove-member/:id', (req, res) => {
    run('DELETE FROM klubi_members WHERE id=?', req.params.id)
    res.json({ ok: true })
  })
  app.post(staff + '/coupon', (req, res) => {
    const { id, ...coupon } = couponInput.parse(req.body)
    const values = JSON.stringify(coupon)
    if (!id)
      return res.json({
        id: run('INSERT INTO coupons(campus,rule) VALUES(?,?)', req.params.campus, values).lastInsertRowid,
      })
    if (!run('UPDATE coupons SET rule=? WHERE campus=? AND id=?', values, req.params.campus, id).changes)
      return fail(res, 409, 'changed')
    res.json({ id })
  })
  app.post(staff + '/remove-coupon/:id', (req, res) => {
    run('DELETE FROM coupons WHERE campus=? AND id=?', req.params.campus, req.params.id)
    res.json({ ok: true })
  })
  return (campus) => ({ coupons: readCoupons(campus), members: readMembers() })
}
