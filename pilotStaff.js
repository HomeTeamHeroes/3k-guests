import { z } from 'zod'
import { address, answers, programme } from './surveyModel.js'
import { digest } from './surveyQueue.js'
import { rejected } from './guestRoutes.js'
import { summarize } from './src/surveyStats.js'
import { neutralTags } from './couponRules.js'
import { couponInput } from './couponModel.js'

const lookup = z.strictObject({ email: address })
const released = "i.status IN ('ready','sent')"
const campaignId = z.number().int().positive()
const ratings = answers.strip()
export function structuredAnswers(raw) {
  // Historical records remain intact. Never return an open-ended field, even on restore.
  const result = ratings.safeParse(JSON.parse(raw))
  return result.success ? result.data : null
}
const allowedTags = (raw) => JSON.parse(raw || '[]').filter((t) => neutralTags.includes(t))
const readProgrammes = async (sql, campus) =>
  (
    await sql.all(
      'SELECT code,title,body,url,visible,planner FROM programmes WHERE campus=? ORDER BY title',
      campus,
    )
  ).map((p) => ({
    ...p,
    visible: !!p.visible,
    body: JSON.parse(p.body),
    planner: JSON.parse(p.planner) || undefined,
  }))

// No role receives the local demo's joined roster and invitation data.
export async function pilotDashboard(sql, req, readCoupons) {
  const { campus } = req.params
  if (req.staff.role === 'reception') return {}
  const campaigns = await sql.all('SELECT id,settings FROM campaigns WHERE campus=? ORDER BY id DESC', campus)
  const rows = await sql.all(
    `SELECT campaign,status,answers FROM invitations i JOIN campaigns c ON c.id=i.campaign
    WHERE c.campus=?`,
    campus,
  )
  const grouped = Map.groupBy(rows, (r) => r.campaign)
  const reports = campaigns.map(({ id, settings }) => {
    const { mode, code, subject } = JSON.parse(settings)
    const batch = grouped.get(id) || []
    const { responses, ...summary } = summarize(
      batch.map((i) => ({ status: i.status, answers: structuredAnswers(i.answers) })),
    )
    const statuses = Object.fromEntries(
      Object.entries(Object.groupBy(batch, (i) => i.status)).map(([k, v]) => [k, v.length]),
    )
    return { id, mode, code, subject, summary, statuses }
  })
  if (req.staff.role === 'export-lead')
    return { campaigns: reports.map(({ id, mode, summary }) => ({ id, mode, count: summary.count })) }
  if (req.staff.role !== 'marketing') return rejected(403, 'forbidden')
  return {
    campaigns: reports,
    publicRequiresLogin: true,
    programmes: await readProgrammes(sql, campus),
    coupons: await readCoupons(sql, campus),
    codes: (await sql.all('SELECT DISTINCT code FROM stays WHERE campus=?', campus)).map((r) => r.code),
  }
}

// The approval binds to the displayed record even if marketing saves a new version while it is under review.
function reviewItem(type, item) {
  return { type, item, version: digest(JSON.stringify([type, item])) }
}
async function releases(sql, campus, readCoupons) {
  const programmes = await readProgrammes(sql, campus)
  const coupons = await readCoupons(sql, campus)
  return [
    ...programmes.map((p) => reviewItem('programme', p)),
    ...coupons.map((c) => reviewItem('coupon', c)),
  ]
}

export function installPilotStaff(app, staff, { inspect, update }, readCoupons) {
  app.post(
    staff + '/lookup',
    inspect('reception', async (sql, req) => {
      const { email, area } = lookup
        .extend({ area: z.enum(['stays', 'members']).default('stays') })
        .parse(req.body)
      if (area === 'members') {
        const members = await (sql.accounts ? await sql.accounts() : sql).all(
          'SELECT id,email,tags FROM klubi_members WHERE email=?',
          email,
        )
        return { members: members.map((m) => ({ ...m, tags: allowedTags(m.tags) })) }
      }
      const stays = await sql.all(
        `SELECT s.id,email,"checkIn","checkOut",code,t.tags FROM stays s
      LEFT JOIN stay_tags t ON t.stay=s.id WHERE campus=? AND email=? ORDER BY "checkOut" DESC`,
        req.params.campus,
        email,
      )
      return {
        stays: stays.map((s) => ({ ...s, tags: allowedTags(s.tags) })),
      }
    }),
  )
  app.post(
    staff + '/access/:id',
    inspect('reception', async (sql, req) => {
      const { email } = lookup.parse(req.body)
      return (
        (await sql.get(
          'SELECT access FROM stays WHERE campus=? AND id=? AND email=?',
          req.params.campus,
          req.params.id,
          email,
        )) || rejected(404, 'missing')
      )
    }),
  )
  // Only an individually looked-up, unexpired fictional invitation can be opened.
  app.post(
    staff + '/invitation/:id',
    inspect('reception', async (sql, req) => {
      const { email } = lookup.parse(req.body)
      const row = await sql.get(
        `SELECT i.token,c.settings FROM invitations i JOIN campaigns c ON c.id=i.campaign JOIN stays s ON s.id=i.stay
      WHERE s.campus=? AND c.campus=s.campus AND s.id=? AND s.email=? AND i.mode='local' AND i.status='ready'
      AND i.token IS NOT NULL AND i.expires>? AND i.responded IS NULL`,
        req.params.campus,
        req.params.id,
        email,
        Date.now(),
      )
      return row
        ? { path: '/survey?lang=' + JSON.parse(row.settings).lang + '#' + row.token }
        : rejected(404, 'unavailable')
    }),
  )
  app.post(
    staff + '/export',
    inspect('export', async (sql, req) => {
      const { campaign } = z.strictObject({ campaign: campaignId }).parse(req.body)
      const rows = await sql.all(
        `SELECT i.answers FROM invitations i JOIN campaigns c ON c.id=i.campaign
      WHERE c.campus=? AND c.id=? AND ${released} AND i.responded IS NOT NULL ORDER BY i.id`,
        req.params.campus,
        campaign,
      )
      const keys = Object.keys(answers.shape)
      const values = rows.map((r) => structuredAnswers(r.answers)).filter(Boolean)
      if (!values.length) return rejected(404, 'missing')
      // Numeric ratings only. No linkage to invitations, guests, dates, or older free text.
      return {
        csv:
          '\uFEFF' +
          [keys.join(','), ...values.map((v) => keys.map((k) => v[k] ?? '').join(','))].join('\r\n'),
      }
    }),
  )
  app.get(
    staff + '/releases',
    inspect('publish', async (sql, req) => ({ items: await releases(sql, req.params.campus, readCoupons) })),
  )
  app.post(
    staff + '/release',
    update('publish', async (sql, req) => {
      const { version, enabled } = z
        .strictObject({ version: z.string().regex(/^[a-f0-9]{64}$/), enabled: z.boolean() })
        .parse(req.body)
      const campus = req.params.campus
      const record = (await releases(sql, campus, readCoupons)).find((r) => r.version === version)
      if (!record) return rejected(409, 'changed')
      const { item, type } = record
      if (type === 'programme') {
        if (enabled) programme.parse(item)
        await sql.run(
          'UPDATE programmes SET visible=? WHERE campus=? AND code=?',
          Number(enabled),
          campus,
          item.code,
        )
      } else {
        const { id, ...rule } = item
        const next = enabled ? couponInput.parse({ ...rule, enabled }) : { ...rule, enabled }
        await sql.run('UPDATE coupons SET rule=? WHERE campus=? AND id=?', JSON.stringify(next), campus, id)
      }
      return { ok: true }
    }),
  )
}
