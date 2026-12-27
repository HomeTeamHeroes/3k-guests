import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { guestDate } from './src/guestDay.js'
import { address, answers, campaign, programme, readStays, activitySelection } from './surveyModel.js'
import { guestPlanner, validEntries } from './activityPlan.js'
import { installCoupons } from './coupons.js'
import { campuses, createQueue, digest, secret, smtp } from './surveyQueue.js'

const token = z.string().regex(/^[a-f0-9]{64}$/)
const access = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{12}$/)
export function installSurveys({
  app,
  db,
  server,
  logged,
  fail,
  transaction,
  demo = false,
  cookies,
  paused = false,
  campus = null,
}) {
  const cookie = cookies.options
  const visitCookie = cookies.prefix + 'visit'
  const visitPattern = new RegExp('(?:^|; *)' + visitCookie + '=([a-f0-9]{64})')
  const all = (q, ...args) => db.prepare(q).all(...args)
  const get = (q, ...args) => db.prepare(q).get(...args)
  const run = (q, ...args) => db.prepare(q).run(...args)
  const send = demo || paused ? null : smtp(process.env)
  const queue = createQueue(db, transaction, send, { paused, campus })
  const processDue = () => queue.tick().catch(() => console.error('Survey queue processing failed'))
  if (!paused) {
    const timer = setInterval(processDue, 30000)
    timer.unref()
    server.once('listening', processDue)
    server.once('close', () => clearInterval(timer))
  }

  const campusOnly = (req, res, next) =>
    Object.hasOwn(campuses, req.params.campus) && (!campus || campus === req.params.campus)
      ? next()
      : fail(res, 404, 'missing')
  const sessionKey = (req) => digest(req.headers.cookie?.match(visitPattern)?.[1] || '')
  const visit = '/api/visit/:campus'
  function currentVisit(req) {
    const info = get(
      `SELECT s.id,p.title,p.body,p.url,p.planner,s.checkIn,s.checkOut,a.entries FROM visit_sessions v
      JOIN stays s ON s.id=v.stay JOIN programmes p ON p.campus=s.campus AND p.code=s.code
      LEFT JOIN activity_plans a ON a.stay=s.id
      WHERE v.key=? AND v.expires>? AND s.campus=? AND p.visible=1 AND ? BETWEEN s.checkIn AND s.checkOut`,
      sessionKey(req),
      Date.now(),
      req.params.campus,
      guestDate(),
    )
    if (!info) return
    const { id, entries, planner, body, ...details } = info
    const config = JSON.parse(planner)
    return {
      id,
      config,
      ...details,
      body: JSON.parse(body),
      planner: guestPlanner(config, info, JSON.parse(entries || '[]'), digest),
    }
  }
  app.get(visit, campusOnly, (req, res) => {
    const { id, config, ...details } = currentVisit(req) || {}
    const enabled = !!get('SELECT 1 FROM programmes WHERE campus=? AND visible=1', req.params.campus)
    res.json({ enabled, programme: id ? details : undefined })
  })
  app.post(visit + '/plan', campusOnly, (req, res) => {
    const proposed = activitySelection.parse(req.body)
    transaction(() => {
      const current = currentVisit(req)
      if (!current?.planner) return fail(res, 403, 'unavailable')
      if (proposed.version !== current.planner.version) return fail(res, 409, 'changed')
      const entries = validEntries(proposed.entries, current.planner.activities, current)
      if (entries.length !== proposed.entries.length) return fail(res, 422, 'validation')
      run(
        'INSERT INTO activity_plans(stay,entries) VALUES (?,?) ON CONFLICT(stay) DO UPDATE SET entries=excluded.entries',
        current.id,
        JSON.stringify(entries),
      )
      res.json(guestPlanner(current.config, current, entries, digest))
    })
  })
  const attempts = new Map()
  app.post(visit, campusOnly, (req, res) => {
    const now = Date.now()
    const ip = req.socket.remoteAddress
    for (const [key, record] of attempts) if (record.until <= now) attempts.delete(key)
    const record = attempts.get(ip) || { count: 0, until: now + 300000 }
    if (record.count >= 12) return fail(res, 429, 'rate')
    attempts.set(ip, record)
    record.count++
    const input = z.object({ email: address, access }).safeParse(req.body)
    const stay =
      input.success &&
      get(
        `SELECT s.id FROM stays s
      JOIN programmes p ON p.campus=s.campus AND p.code=s.code
      WHERE s.campus=? AND s.email=? AND s.access=? AND p.visible=1 AND ? BETWEEN s.checkIn AND s.checkOut`,
        req.params.campus,
        input.data.email,
        input.data.access,
        guestDate(),
      )
    if (!stay) return fail(res, 403, 'unavailable')
    record.count--
    const key = secret()
    const duration = 24 * 3600000
    run('DELETE FROM visit_sessions WHERE key=?', sessionKey(req))
    run('INSERT INTO visit_sessions VALUES(?,?,?)', digest(key), stay.id, now + duration)
    res.cookie(visitCookie, key, { ...cookie, maxAge: duration }).json({ ok: true })
  })
  app.post(visit + '/close', campusOnly, (req, res) => {
    run('DELETE FROM visit_sessions WHERE key=?', sessionKey(req))
    res.clearCookie(visitCookie, cookie).json({ ok: true })
  })

  // Only the private fragment of a due invitation can open or submit this survey.
  app.post('/api/survey', (req, res) => {
    const input = z.object({ token, answers: answers.optional() }).parse(req.body)
    const now = Date.now()
    const row = get(
      `SELECT i.id, i.title, i.responded, c.campus FROM invitations i
      JOIN campaigns c ON c.id=i.campaign WHERE i.token=? AND i.expires>?
      AND i.status IN ('ready','sent') AND (? IS NULL OR c.campus=?)`,
      input.token,
      now,
      campus,
      campus,
    )
    if (!row) return fail(res, 404, 'unavailable')
    if (row.responded) return fail(res, 409, 'answered')
    if (!input.answers) return res.json({ campus: campuses[row.campus], title: row.title })
    const saved = run(
      `UPDATE invitations SET answers=?, responded=? WHERE id=? AND responded IS NULL
      AND token=? AND status IN ('ready','sent')`,
      JSON.stringify(input.answers),
      now,
      row.id,
      input.token,
    )
    if (!saved.changes) return fail(res, 409, 'answered')
    res.json({ ok: true })
  })

  const staff = '/api/surveys/:campus'
  app.use(staff, campusOnly, (req, res, next) => (logged(req) ? next() : fail(res, 401, 'login')))
  const couponData = installCoupons({ app, db, staff, currentVisit, campusOnly, fail, cookies, transaction })
  app.get(staff, (req, res) => {
    const { campus } = req.params
    const programmes = all('SELECT * FROM programmes WHERE campus=? ORDER BY title', campus).map((p) => ({
      ...p,
      visible: !!p.visible,
      body: JSON.parse(p.body),
      planner: JSON.parse(p.planner) || undefined,
    }))
    const stays = all(
      'SELECT id,name,email,checkIn,checkOut,code,t.tags FROM stays s LEFT JOIN stay_tags t ON t.stay=s.id WHERE campus=? ORDER BY checkOut DESC,id DESC',
      campus,
    ).map((p) => ({ ...p, tags: JSON.parse(p.tags || '[]') }))
    const campaigns = all(
      'SELECT id,settings,created FROM campaigns WHERE campus=? ORDER BY id DESC',
      campus,
    ).map((c) => ({ id: c.id, created: c.created, ...JSON.parse(c.settings) }))
    const invitations = all(
      `SELECT i.id,campaign,stay,code,checkOut,mode,due,status,processed,expires,answers,responded
      FROM invitations i JOIN campaigns c ON c.id=i.campaign WHERE c.campus=? ORDER BY i.due,i.id`,
      campus,
    ).map((i) => ({ ...i, answers: JSON.parse(i.answers) }))
    res.json({ programmes, stays, campaigns, invitations, smtp: !!send, ...couponData(campus) })
  })
  app.post(staff + '/programme', (req, res) => {
    const p = programme.parse(req.body)
    run(
      `INSERT INTO programmes(campus,code,title,body,url,visible,planner) VALUES(?,?,?,?,?,?,?) ON CONFLICT(campus,code) DO UPDATE SET
      title=excluded.title, body=excluded.body, url=excluded.url, visible=excluded.visible, planner=excluded.planner`,
      req.params.campus,
      p.code,
      p.title,
      JSON.stringify(p.body),
      p.url,
      Number(p.visible),
      JSON.stringify(p.planner || null),
    )
    res.json({ ok: true })
  })
  app.post(staff + '/import', (req, res) => {
    const { campus } = req.params
    const { csv, save } = z.object({ csv: z.string().max(2000000), save: z.boolean() }).parse(req.body)
    const { rows, error, row } = readStays(csv)
    if (error) return res.status(422).json({ error, row })
    const count = transaction(() => {
      const exists = db.prepare(
        'SELECT 1 FROM stays WHERE campus=? AND email=? AND checkIn=? AND checkOut=? AND code=?',
      )
      const seen = new Set()
      const insert = db.prepare(`INSERT INTO stays (campus,name,email,checkIn,checkOut,code,access)
        VALUES(?,?,?,?,?,?,?)`)
      let count = 0
      for (const p of rows) {
        const key = [campus, p.email, p.checkIn, p.checkOut, p.code]
        const id = JSON.stringify(key)
        if (seen.has(id) || exists.get(...key)) continue
        seen.add(id)
        if (save) {
          const created = insert.run(
            campus,
            p.name,
            p.email,
            p.checkIn,
            p.checkOut,
            p.code,
            randomBytes(6).toString('hex'),
          )
          if (p.tags?.length)
            run('INSERT INTO stay_tags VALUES(?,?)', created.lastInsertRowid, JSON.stringify(p.tags))
        }
        count++
      }
      return count
    })
    res.json({ count, skipped: rows.length - count, codes: [...new Set(rows.map((p) => p.code))] })
  })
  app.get(staff + '/access/:id', (req, res) => {
    const row = get('SELECT access FROM stays WHERE campus=? AND id=?', req.params.campus, req.params.id)
    if (!row) return fail(res, 404, 'missing')
    res.json(row)
  })
  app.post(staff + '/remove/:id', (req, res) => {
    const { campus, id } = req.params
    const removed = transaction(() => {
      if (
        !get('SELECT 1 FROM stays WHERE campus=? AND id=?', campus, id) ||
        get("SELECT 1 FROM invitations WHERE stay=? AND status='sending'", id)
      )
        return false
      run(
        `UPDATE invitations SET token=NULL, status=CASE WHEN status IN ('scheduled','failed')
        THEN 'cancelled' ELSE status END WHERE stay=?`,
        id,
      )
      run('DELETE FROM stays WHERE id=?', id)
      return true
    })
    if (!removed) return fail(res, 409, 'changed')
    res.json({ ok: true })
  })
  app.post(staff + '/campaign', (req, res) => {
    const { settings, confirmation } = z
      .object({ settings: campaign, confirmation: token.optional() })
      .parse(req.body)
    if (settings.mode === 'smtp' && !send) return fail(res, 422, 'disabled')
    const result = queue.schedule(req.params.campus, settings, confirmation)
    if (!result) return fail(res, 409, 'changed')
    if (confirmation) processDue()
    res.json(result)
  })
  app.post(staff + '/cancel/:id', (req, res) => {
    const { campus, id } = req.params
    const result = run(
      `UPDATE invitations SET status='cancelled',token=NULL
      WHERE campaign=? AND campaign IN (SELECT id FROM campaigns WHERE campus=?)
      AND status IN ('scheduled','ready','failed') AND responded IS NULL`,
      id,
      campus,
    )
    res.json({ count: result.changes })
  })
  app.post(staff + '/retry/:id', (req, res) => {
    const { campus, id } = req.params
    const result = run(
      `UPDATE invitations SET status='scheduled',token=NULL
      WHERE id=? AND campaign IN (SELECT id FROM campaigns WHERE campus=?) AND status='failed'`,
      id,
      campus,
    )
    if (!result.changes) return fail(res, 409, 'changed')
    processDue()
    res.json({ ok: true })
  })
  app.get(staff + '/outbox/:id', (req, res) => {
    const { campus, id } = req.params
    if (
      !get(
        `SELECT 1 FROM invitations i JOIN campaigns c ON c.id=i.campaign WHERE i.id=? AND c.campus=?
      AND i.status='ready' AND i.token IS NOT NULL AND i.expires>? AND i.responded IS NULL`,
        id,
        campus,
        Date.now(),
      )
    )
      return fail(res, 404, 'unavailable')
    res.json(queue.message(id))
  })
  return queue
}
