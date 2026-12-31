import { installPilotStaff, pilotDashboard, structuredAnswers } from './pilotStaff.js'
import { guestRoutes, rejected } from './guestRoutes.js'
import { loginLimiter } from './loginLimits.js'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { guestDate } from './src/guestDay.js'
import { address, answers, campaign, programme, readStays, activitySelection } from './surveyModel.js'
import { immediate } from './postgres/outbox.js'
import { permits } from './postgres/staff.js'
import { guestPlanner, validEntries } from './activityPlan.js'
import { installCoupons } from './coupons.js'
import {
  campuses,
  createQueue,
  digest,
  secret,
  smtp,
  scheduleInvitations,
  invitationMessage,
  messageQuery,
} from './surveyQueue.js'

const token = z.string().regex(/^[a-f0-9]{64}$/)
const access = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-f0-9]{12}$/)
export function installSurveys({
  mail,
  app,
  db,
  server,
  logged,
  fail,
  transaction,
  store,
  authorize,
  demo = false,
  cookies,
  paused = false,
  campus = null,
}) {
  const cookie = cookies.options
  const visitCookie = cookies.prefix + 'visit'
  const visitPattern = new RegExp('(?:^|; *)' + visitCookie + '=([a-f0-9]{64})')
  const routes = guestRoutes(store, fail, authorize)
  const { read, write, update, inspect } = routes
  const send = !db || demo || paused ? null : smtp(process.env)
  const clearClaim = db ? '' : ',claim_id=NULL,claim_until=NULL'
  const queue = db ? createQueue(db, transaction, send, { paused, campus }) : { stop() {} }
  const processDue = () => queue.tick().catch(() => console.error('Survey queue processing failed'))
  if (db && !paused) {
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
  async function currentVisit(sql, req) {
    if (!visitPattern.test(req.headers.cookie || '')) return
    const info = await sql.get(
      `SELECT s.id,p.title,p.body,p.url,p.planner,s."checkIn",s."checkOut",a.entries FROM visit_sessions v
      JOIN stays s ON s.id=v.stay JOIN programmes p ON p.campus=s.campus AND p.code=s.code
      LEFT JOIN activity_plans a ON a.stay=s.id
      WHERE v.key=? AND v.expires>? AND s.campus=? AND p.visible=1 AND ? BETWEEN s."checkIn" AND s."checkOut"`,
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

  app.get(
    visit,
    campusOnly,
    read(async (sql, req) => {
      const { id, config, ...details } = (await currentVisit(sql, req)) || {}
      const enabled = !!(await sql.get(
        'SELECT 1 FROM programmes WHERE campus=? AND visible=1',
        req.params.campus,
      ))
      return { enabled, programme: id ? details : undefined }
    }),
  )
  app.post(
    visit + '/plan',
    campusOnly,
    write(async (sql, req) => {
      const proposed = activitySelection.parse(req.body)
      // Lock the stay before reading the plan, including the first insert when there is no plan row.
      if (sql.lock)
        await sql.get(
          `SELECT s.id FROM stays s JOIN visit_sessions v ON v.stay=s.id
      JOIN programmes p ON p.campus=s.campus AND p.code=s.code WHERE v.key=? AND s.campus=? FOR UPDATE OF s FOR SHARE OF p`,
          sessionKey(req),
          req.params.campus,
        )
      const current = await currentVisit(sql, req)
      if (!current?.planner) return rejected(403, 'unavailable')
      if (proposed.version !== current.planner.version) return rejected(409, 'changed')
      const entries = validEntries(proposed.entries, current.planner.activities, current)
      if (entries.length !== proposed.entries.length) return rejected(422, 'validation')
      await sql.run(
        'INSERT INTO activity_plans(stay,entries) VALUES (?,?) ON CONFLICT(stay) DO UPDATE SET entries=excluded.entries',
        current.id,
        JSON.stringify(entries),
      )
      return guestPlanner(current.config, current, entries, digest)
    }),
  )
  const attempt = loginLimiter('visit')
  app.post(
    visit,
    campusOnly,
    write(async (sql, req) => {
      const now = Date.now()
      const input = z.strictObject({ email: address, access }).safeParse(req.body)
      const success = await attempt(sql, req, input.data?.email || 'invalid', now)
      if (!success) return rejected(429, 'rate')
      const stay =
        input.success &&
        (await sql.get(
          `SELECT s.id FROM stays s
      JOIN programmes p ON p.campus=s.campus AND p.code=s.code
      WHERE s.campus=? AND s.email=? AND s.access=? AND p.visible=1 AND ? BETWEEN s."checkIn" AND s."checkOut"` +
            sql.lock,
          req.params.campus,
          input.data.email,
          input.data.access,
          guestDate(),
        ))
      if (!stay) return rejected(403, 'unavailable')
      await success(sql)
      const key = secret()
      const duration = 24 * 3600000
      await sql.run('DELETE FROM visit_sessions WHERE key=?', sessionKey(req))
      await sql.run('INSERT INTO visit_sessions VALUES(?,?,?)', digest(key), stay.id, now + duration)
      return (res) => res.cookie(visitCookie, key, { ...cookie, maxAge: duration }).json({ ok: true })
    }),
  )
  app.post(
    visit + '/close',
    campusOnly,
    write(async (sql, req) => {
      await sql.run('DELETE FROM visit_sessions WHERE key=?', sessionKey(req))
      return (res) => res.clearCookie(visitCookie, cookie).json({ ok: true })
    }),
  )

  app.post(
    '/api/survey',
    write(async (sql, req) => {
      const input = z.strictObject({ token, answers: answers.optional() }).parse(req.body)
      const now = Date.now()
      const row = await sql.get(
        `SELECT i.id,i.title,i.responded,c.campus FROM invitations i JOIN campaigns c ON c.id=i.campaign
      WHERE i.token=? AND i.expires>? AND i.status IN ('ready','sent') AND (CAST(? AS TEXT) IS NULL OR c.campus=?)`,
        input.token,
        now,
        campus,
        campus,
      )
      if (!row) return rejected(404, 'unavailable')
      if (row.responded) return rejected(409, 'answered')
      if (!input.answers) return { campus: campuses[row.campus], title: row.title }
      const saved = await sql.run(
        `UPDATE invitations SET answers=?, responded=? WHERE id=? AND responded IS NULL
      AND token=? AND status IN ('ready','sent')`,
        JSON.stringify(input.answers),
        now,
        row.id,
        input.token,
      )
      return saved ? { ok: true } : rejected(409, 'answered')
    }),
  )

  const staff = '/api/surveys/:campus'
  app.use(staff, campusOnly, (req, res, next) => (logged(req) ? next() : fail(res, 401, 'login')))
  const { couponData, readCoupons } = installCoupons({
    mail,
    app,
    db,
    staff,
    currentVisit,
    campusOnly,
    cookies,
    routes,
    demo,
  })
  if (!db) installPilotStaff(app, staff, routes, readCoupons)
  app.get(
    staff,
    inspect('dashboard', async (sql, req) => {
      if (!db) {
        if ((sql.accounts || mail?.inbox) && ['reception', 'staging-admin'].includes(req.staff.role)) {
          const dashboard = { ...(mail?.inbox && { klubiPreview: true }), ...(sql.accounts && { sharedKlubi: true }) }
          if (!sql.accounts || !permits(req.staff, 'coupon-edit')) return dashboard
          const { campus } = req.params
          return {
            ...dashboard,
            couponEditor: true,
            publicRequiresLogin: true,
            coupons: await readCoupons(sql, campus),
            codes: (await sql.all(
              'SELECT code FROM stays WHERE campus=? UNION SELECT code FROM programmes WHERE campus=?',
              campus, campus,
            )).map((r) => r.code),
          }
        }
        return pilotDashboard(sql, req, readCoupons)
      }
      const { campus } = req.params
      const programmes = (
        await sql.all('SELECT * FROM programmes WHERE campus=? ORDER BY title', campus)
      ).map((p) => ({
        ...p,
        visible: !!p.visible,
        body: JSON.parse(p.body),
        planner: JSON.parse(p.planner) || undefined,
      }))
      const stays = (
        await sql.all(
          'SELECT id,name,email,"checkIn","checkOut",code,t.tags FROM stays s LEFT JOIN stay_tags t ON t.stay=s.id WHERE campus=? ORDER BY "checkOut" DESC,id DESC',
          campus,
        )
      ).map((p) => ({ ...p, name: demo ? p.name : undefined, tags: JSON.parse(p.tags || '[]') }))
      const campaigns = (
        await sql.all('SELECT id,settings,created FROM campaigns WHERE campus=? ORDER BY id DESC', campus)
      ).map((c) => ({ id: c.id, created: c.created, ...JSON.parse(c.settings) }))
      const invitations = (
        await sql.all(
          `SELECT i.id,campaign,stay,code,"checkOut",mode,due,status,processed,expires,answers,responded
      FROM invitations i JOIN campaigns c ON c.id=i.campaign WHERE c.campus=? ORDER BY i.due,i.id`,
          campus,
        )
      ).map((i) => ({ ...i, answers: structuredAnswers(i.answers) }))
      return { programmes, stays, campaigns, invitations, smtp: !!send, ...(await couponData(sql, campus)) }
    }),
  )
  app.post(
    staff + '/programme',
    update('campaigns', async (sql, req) => {
      const p = programme.parse(req.body)
      if (
        !db &&
        (p.visible ||
          (await sql.get(
            'SELECT 1 FROM programmes WHERE campus=? AND code=? AND visible=1',
            req.params.campus,
            p.code,
          )))
      )
        return rejected(403, 'forbidden')
      await sql.run(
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

      return { ok: true }
    }),
  )
  app.post(
    staff + '/import',
    update('reception', async (sql, req) => {
      const { campus } = req.params
      const { csv, save } = z
        .strictObject({ csv: z.string().max(2000000), save: z.boolean() })
        .parse(req.body)
      const { rows, error, row } = readStays(csv)
      if (error) return (res) => res.status(422).json({ error, row })
      const count = await importStays(sql, campus, rows, save)
      return { count, skipped: rows.length - count, codes: [...new Set(rows.map((p) => p.code))] }
    }),
  )
  app.get(
    staff + '/access/:id',
    inspect('local', async (sql, req) => {
      return (
        (await sql.get(
          'SELECT access FROM stays WHERE campus=? AND id=?',
          req.params.campus,
          req.params.id,
        )) || rejected(404, 'missing')
      )
    }),
  )
  app.post(
    staff + '/remove/:id',
    update('reception', async (sql, req) => {
      const { campus, id } = req.params
      if (
        !(await sql.get('SELECT 1 FROM stays WHERE campus=? AND id=?' + sql.lock, campus, id)) ||
        (await sql.get("SELECT 1 FROM invitations WHERE stay=? AND status='sending'", id))
      )
        return rejected(409, 'changed')
      await sql.run(
        `UPDATE invitations SET token=NULL,status=CASE WHEN status IN ('scheduled','failed')
        THEN 'cancelled' ELSE status END${clearClaim} WHERE stay=?`,
        id,
      )
      await sql.run('DELETE FROM stays WHERE id=?', id)
      return { ok: true }
    }),
  )
  app.post(
    staff + '/campaign',
    update('campaigns', async (sql, req) => {
      const { settings, confirmation } = z
        .strictObject({ settings: campaign, confirmation: token.optional() })
        .parse(req.body)
      if (settings.mode === 'smtp' && !send) return rejected(422, 'disabled')
      const result = await scheduleInvitations(sql, req.params.campus, settings, confirmation)
      if (!result) return rejected(409, 'changed')
      if (!confirmation) {
        if (db) return result
        const { count, skipped, immediate, fingerprint } = result
        return { count, skipped, immediate, fingerprint }
      }
      if (!db && !paused) await immediate(sql, result.id, new Date())
      return (res) => {
        if (db) processDue()
        res.json(result)
      }
    }),
  )
  app.post(
    staff + '/cancel/:id',
    update('campaigns', async (sql, req) => {
      const count = await sql.run(
        `UPDATE invitations SET status='cancelled',token=NULL${clearClaim}
      WHERE campaign=? AND campaign IN (SELECT id FROM campaigns WHERE campus=?)
      AND status IN ('scheduled','ready','failed') AND responded IS NULL`,
        req.params.id,
        req.params.campus,
      )
      return { count }
    }),
  )
  app.post(
    staff + '/retry/:id',
    update('campaigns', async (sql, req) => {
      const changed = await sql.run(
        `UPDATE invitations SET status='scheduled',token=NULL
      WHERE id=? AND campaign IN (SELECT id FROM campaigns WHERE campus=?) AND status='failed'
      AND (mode='local' OR ?=1)`,
        req.params.id,
        req.params.campus,
        Number(!!db),
      )
      if (!changed) return rejected(409, 'changed')
      return (res) => {
        if (db) processDue()
        res.json({ ok: true })
      }
    }),
  )
  app.get(
    staff + '/outbox/:id',
    inspect('local', async (sql, req) => {
      const row = await sql.get(
        messageQuery +
          ` AND c.campus=? AND i.status='ready' AND i.token IS NOT NULL AND i.expires>? AND i.responded IS NULL`,
        req.params.id,
        req.params.campus,
        Date.now(),
      )
      return row ? invitationMessage(row) : rejected(404, 'unavailable')
    }),
  )
  return queue
}

async function importStays(sql, campus, rows, save) {
  const identity = (p) => JSON.stringify([p.email, p.checkIn, p.checkOut, p.code])
  const unique = new Map()
  for (const p of rows) if (!unique.has(identity(p))) unique.set(identity(p), p)
  const records = [...unique.values()]
  let count = 0
  for (let offset = 0; offset < records.length; offset += 250) {
    const group = records.slice(offset, offset + 250)
    if (!save) {
      const existing = await sql.all(
        `SELECT email,"checkIn","checkOut",code FROM stays WHERE campus=? AND email IN (${group.map(() => '?').join(',')})`,
        campus,
        ...group.map((p) => p.email),
      )
      const known = new Set(existing.map(identity))
      count += group.filter((p) => !known.has(identity(p))).length
      continue
    }
    const created = await sql.all(
      `INSERT INTO stays(campus,name,email,"checkIn","checkOut",code,access)
      VALUES ${group.map(() => '(?,?,?,?,?,?,?)').join(',')}
      ON CONFLICT(campus,email,"checkIn","checkOut",code) DO NOTHING RETURNING id,email,"checkIn","checkOut",code`,
      ...group.flatMap((p) => [
        campus,
        '',
        p.email,
        p.checkIn,
        p.checkOut,
        p.code,
        randomBytes(6).toString('hex'),
      ]),
    )
    count += created.length
    const tags = created
      .map((p) => [p.id, unique.get(identity(p)).tags])
      .filter(([, values]) => values?.length)
    if (tags.length)
      await sql.run(
        `INSERT INTO stay_tags(stay,tags) VALUES ${tags.map(() => '(?,?)').join(',')}`,
        ...tags.flatMap(([id, values]) => [id, JSON.stringify(values)]),
      )
  }
  return count
}
