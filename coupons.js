import { rejected } from './guestRoutes.js'
import { loginLimiter } from './loginLimits.js'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { digest, secret } from './surveyQueue.js'
import { couponInput, memberInput, tags } from './couponModel.js'
import { availableCoupon, wallet } from './couponRules.js'
import { installKlubiEmail } from './klubiEmail.js'
import { installKlubiMembers } from './klubiMembers.js'

export function installCouponTables(db) {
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
    CREATE TABLE IF NOT EXISTS coupon_uses (
      campus TEXT NOT NULL, coupon INTEGER NOT NULL,
      member INTEGER REFERENCES klubi_members(id) ON DELETE CASCADE,
      stay INTEGER REFERENCES stays(id) ON DELETE CASCADE,
      used_at INTEGER NOT NULL, title TEXT NOT NULL, benefit TEXT NOT NULL,
      CHECK ((member IS NULL) <> (stay IS NULL)),
      UNIQUE(member,coupon), UNIQUE(stay,coupon)
    );
  `)
}

export function installCoupons({ app, db, staff, currentVisit, campusOnly, cookies, routes, demo, mail }) {
  const { read, write, update } = routes
  if (db) installCouponTables(db)

  const readCoupons = async (sql, campus) =>
    (await sql.all('SELECT id,rule FROM coupons WHERE campus=? ORDER BY id DESC', campus)).map(
      ({ id, rule }) => ({ ...JSON.parse(rule), id }),
    )
  const readMembers = async (sql) =>
    (await sql.all('SELECT id,email,tags FROM klubi_members ORDER BY email')).map((row) => ({
      ...row,
      tags: JSON.parse(row.tags),
    }))
  const path = '/api/offers/:campus'
  // Refresh outside transactions, including on cold starts during verification.
  if (mail?.refresh) app.use(path, campusOnly, async (_req, _res, next) => {
    await mail.refresh()
    next()
  })
  const cookie = cookies.prefix + 'klubi'
  const options = cookies.options
  const pattern = new RegExp('(?:^|; *)' + cookie + '=([a-f0-9]{64})')
  const session = (req, token = req.headers.cookie?.match(pattern)?.[1] || '') =>
    digest((mail?.shared ? req.params.campus + ':' : '') + token)
  const shared = routes.shared
  const accountDb = (sql) => (sql.accounts ? sql.accounts() : sql)
  const attempt = loginLimiter('klubi')
  if (mail?.inbox) {
    installKlubiEmail({ app, path, staff, ...shared, campusOnly, cookie, options, session, mail })
    installKlubiMembers({ app, path, staff, routes: shared, mail, campusOnly, session })
  }
  async function viewer(sql, req) {
    const member =
      pattern.test(req.headers.cookie || '') &&
      (await (
        await accountDb(sql)
      ).get(
        "SELECT m.id,'Klubi' AS name,m.tags,m.email FROM klubi_members m JOIN klubi_sessions s ON m.id=s.member WHERE s.key=? AND s.expires>?",
        session(req),
        Date.now(),
      ))
    if (member) member.tags = JSON.parse(member.tags)
    const visit = await currentVisit(sql, req)
    const stay =
      visit &&
      (await sql.get(
        'SELECT s.id,s.code,t.tags FROM stays s LEFT JOIN stay_tags t ON s.id=t.stay WHERE s.id=?',
        visit.id,
      ))
    if (stay) stay.tags = JSON.parse(stay.tags || '[]')
    return { member, stay }
  }
  // Keep the original display text even after an edit or expiry. Never retain the shared coupon code.
  async function history(sql, campus, member, stay, coupon) {
    if (!sql.accounts || !member) return historyRows(sql, campus, member, stay, coupon)
    const memberRows = await historyRows(await sql.accounts(), campus, member, null, coupon)
    const visitRows = stay ? await historyRows(sql, campus, null, stay, coupon) : []
    return [...memberRows, ...visitRows].sort((a, b) => b.usedAt - a.usedAt || b.id - a.id)
  }
  const historyRows = async (sql, campus, member, stay, coupon) =>
    (
      await sql.all(
        `SELECT coupon AS id,used_at AS "usedAt",title,benefit FROM coupon_uses
       WHERE campus=? AND (member=? OR stay=?)` +
          (coupon ? ' AND coupon=?' : ' ORDER BY used_at DESC, coupon DESC'),
        campus,
        member?.id ?? null,
        stay?.id ?? null,
        ...(coupon ? [coupon] : []),
      )
    ).map((row) => ({ ...row, title: JSON.parse(row.title) }))
  app.get(
    path,
    campusOnly,
    read(async (sql, req) => {
      const { member, stay } = await viewer(sql, req)
      const result = wallet(
        await readCoupons(sql, req.params.campus),
        member,
        stay,
        !!(await (await accountDb(sql)).get('SELECT 1 FROM klubi_members LIMIT 1')),
        Date.now(),
        member || stay ? await history(sql, req.params.campus, member, stay) : [],
        digest,
        { demo },
      )
      if (demo) result.demo = true
      if (mail) {
        result.clubEnabled = true
        if (sql.accounts) result.sharedKlubi = true
        result.klubiMail = mail.real ? 'pilot' : 'test'
        if (mail.service) result.klubiMailService = mail.service
        if (
          member &&
          mail.inbox &&
          (sql.accounts || mail.accepts(member.email) || mail.real?.accepts(member.email))
        ) {
          if (mail.accepts(member.email)) result.testAddress = member.email
          const db = await accountDb(sql)
          const row = await db.get(
            sql.accounts
              ? 'SELECT profile FROM klubi_members WHERE id=?'
              : `SELECT profile FROM klubi_members WHERE id=? AND "accessHash"='preview-email'`,
            member.id,
          )
          if (row)
            result.account = {
              id: member.id,
              firstName: row.profile.firstName || 'Klubi',
              ...(sql.accounts && {
                receipts: (
                  await db.all(
                    'SELECT campus,title,used_at FROM coupon_uses WHERE member=? ORDER BY used_at DESC',
                    member.id,
                  )
                ).map((r) => ({ campus: r.campus, title: JSON.parse(r.title), usedAt: r.used_at })),
              }),
              marketing: !!row.profile.marketing,
            }
        }
      }
      return result
    }),
  )
  app.post(
    path + '/use',
    campusOnly,
    write(async (sql, req) => {
      const { id, version } = z
        .object({
          id: z.number().int().positive(),
          version: z.string().length(64),
          cashier: z.literal(true),
        })
        .parse(req.body)
      const campus = req.params.campus
      // The campus lock serializes offer edits and local redemptions.
      const row = await sql.get('SELECT rule FROM coupons WHERE campus=? AND id=?' + sql.lock, campus, id)
      if (!row) return rejected(404, 'missing')
      const { member, stay } = await viewer(sql, req)
      const usedAt = Date.now()
      const rule = { ...JSON.parse(row.rule), id }
      const active = availableCoupon(rule, member, stay, usedAt, digest, { demo })
      if (active?.offer.requiresLogin) return rejected(401, 'login')
      if (!active || active.offer.version !== version) return rejected(409, 'changed')
      const { offer, memberId, stayId } = active
      const receipt = { id, title: offer.title, benefit: offer.benefit, usedAt }
      if (demo && offer.browserOnly) return receipt
      if (!memberId && !stayId) return rejected(401, 'login')
      const [previous] = await history(sql, campus, member, stay, id)
      if (previous) return { ...previous, alreadyUsed: true }
      const target = memberId ? await accountDb(sql) : sql
      const sharedMember = !!sql.accounts && memberId !== null
      const inserted = await target.run(
        'INSERT INTO coupon_uses(campus,coupon,member,stay,used_at,title,benefit) VALUES(?,?,?,?,?,?,?)' +
          (sharedMember ? ' ON CONFLICT (campus,member,coupon) DO NOTHING' : ''),
        campus,
        id,
        memberId,
        stayId,
        usedAt,
        JSON.stringify(offer.title),
        offer.benefit,
      )
      if (sharedMember && inserted === 0) {
        // The campus lock can be released before the winning shared transaction commits.
        // Recheck access after the wait and read its receipt in a new statement.
        const { member: current } = await viewer(sql, req)
        if (current?.id !== memberId) return rejected(401, 'login')
        if (availableCoupon(rule, current, null, Date.now(), digest)?.offer.version !== version)
          return rejected(409, 'changed')
        const [saved] = await historyRows(target, campus, current, null, id)
        return saved ? { ...saved, alreadyUsed: true } : rejected(409, 'changed')
      }
      return receipt
    }),
  )
  app.post(
    path + '/login',
    campusOnly,
    shared.write(async (sql, req) => {
      const now = Date.now()
      const { email, access } = z
        .object({
          email: z.string().trim().toLowerCase().max(254).email(),
          access: z.string().trim().toLowerCase().max(64),
        })
        .parse(req.body)

      const success = await attempt(sql, req, email, now)
      if (!success) return rejected(429, 'rate')
      const member = await sql.get(
        'SELECT id FROM klubi_members WHERE email=? AND "accessHash"=?' + sql.lock,
        email,
        digest(access),
      )
      if (!member) return rejected(403, 'unavailable')
      await success(sql)
      const key = secret()
      const duration = 86400000
      await sql.run('DELETE FROM klubi_sessions WHERE expires<=? OR key=?', now, session(req))
      await sql.run('INSERT INTO klubi_sessions VALUES(?,?,?)', session(req, key), member.id, now + duration)
      return (res) => res.cookie(cookie, key, { ...options, maxAge: duration }).json({ ok: true })
    }),
  )
  app.post(
    path + '/logout-all',
    campusOnly,
    shared.write(async (sql, req) => {
      const member = await sql.get(
        'SELECT member AS id FROM klubi_sessions WHERE key=? AND expires>?',
        session(req),
        Date.now(),
      )
      if (!member) return rejected(401, 'unavailable')
      await sql.run('DELETE FROM klubi_sessions WHERE member=?', member.id)
      return (res) => res.clearCookie(cookie, options).json({ ok: true })
    }),
  )
  app.post(
    path + '/logout',
    campusOnly,
    shared.write(async (sql, req) => {
      await sql.run('DELETE FROM klubi_sessions WHERE key=?', session(req))
      return (res) => res.clearCookie(cookie, options).json({ ok: true })
    }),
  )

  // Registered after the common staff-only guard in installSurveys.
  app.post(
    staff + '/tags/:id',
    update('reception', async (sql, req) => {
      const { tags: values } = z.strictObject({ tags }).parse(req.body)
      if (!(await sql.get('SELECT 1 FROM stays WHERE id=? AND campus=?', req.params.id, req.params.campus)))
        return rejected(404, 'missing')
      await sql.run(
        'INSERT INTO stay_tags VALUES(?,?) ON CONFLICT(stay) DO UPDATE SET tags=excluded.tags',
        req.params.id,
        JSON.stringify(values),
      )
      return { ok: true }
    }),
  )
  app.post(
    staff + '/member',
    shared.update('reception', async (sql, req) => {
      const { id, email, tags } = memberInput.parse(req.body)
      const existing = await sql.get('SELECT id FROM klubi_members WHERE email=?', email)
      if (existing && existing.id !== id) return rejected(409, 'duplicate')
      const values = JSON.stringify(tags)
      if (id) {
        if (!(await sql.run('UPDATE klubi_members SET tags=? WHERE id=? AND email=?', values, id, email)))
          return rejected(409, 'changed')
        return { id }
      }
      const access = randomBytes(8).toString('hex')
      const created = await sql.get(
        'INSERT INTO klubi_members(name,email,tags,"accessHash") VALUES(?,?,?,?) RETURNING id',
        '',
        email,
        values,
        digest(access),
      )
      return { id: created.id, access }
    }),
  )
  app.post(
    staff + '/rotate/:id',
    shared.update('reception', async (sql, req) => {
      const access = randomBytes(8).toString('hex')
      // Lock the member before invalidating sessions so a concurrent login cannot survive rotation.
      const changed = await sql.run(
        'UPDATE klubi_members SET "accessHash"=? WHERE id=?' +
          (mail?.inbox ? ` AND "accessHash"<>'preview-email'` : ''),
        digest(access),
        req.params.id,
      )
      if (!changed) return rejected(404, 'missing')
      await sql.run('DELETE FROM klubi_sessions WHERE member=?', req.params.id)
      return { access }
    }),
  )
  app.post(
    staff + '/remove-member/:id',
    update('reception', async (sql, req) => {
      // Reception removal is local only. A shared delete would cascade to both campuses' receipts.
      if (sql.accounts) return rejected(403, 'forbidden')
      if (
        mail?.inbox &&
        (await sql.get(
          `SELECT 1 FROM klubi_members WHERE id=? AND "accessHash"='preview-email' FOR UPDATE`,
          req.params.id,
        ))
      )
        return rejected(409, 'changed')
      await sql.run('DELETE FROM klubi_members WHERE id=?', req.params.id)
      return { ok: true }
    }),
  )
  app.post(
    staff + '/coupon',
    update('coupon-edit', async (sql, req) => {
      const { id, ...coupon } = couponInput.parse(req.body)
      if (!db && (coupon.enabled || (await active(sql, req.params.campus, id))))
        return rejected(403, 'forbidden')
      const values = JSON.stringify(coupon)
      if (!id)
        return sql.get('INSERT INTO coupons(campus,rule) VALUES(?,?) RETURNING id', req.params.campus, values)
      if (
        !(await sql.run('UPDATE coupons SET rule=? WHERE campus=? AND id=?', values, req.params.campus, id))
      )
        return rejected(409, 'changed')
      return { id }
    }),
  )
  app.post(
    staff + '/remove-coupon/:id',
    update('campaigns', async (sql, req) => {
      if (!db && (await active(sql, req.params.campus, req.params.id))) return rejected(403, 'forbidden')
      await sql.run('DELETE FROM coupons WHERE campus=? AND id=?', req.params.campus, req.params.id)
      return { ok: true }
    }),
  )
  async function active(sql, campus, id) {
    if (!id) return false
    const row = await sql.get('SELECT rule FROM coupons WHERE campus=? AND id=?', campus, id)
    return row && JSON.parse(row.rule).enabled
  }
  return {
    readCoupons,
    couponData: async (sql, campus) => ({
      coupons: await readCoupons(sql, campus),
      members: await readMembers(sql),
      publicRequiresLogin: !demo,
    }),
  }
}
