import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import { rejected } from './guestRoutes.js'
import { digest } from './surveyQueue.js'
import { address } from './surveyModel.js'

const name = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\p{Cc}<>@]+$/u)
  .regex(/\p{L}/u)
export const names = z.strictObject({ firstName: name, lastName: name })
export const registration = names.extend({ terms: z.literal(true), marketing: z.boolean().default(false) })
const imported = names
  .extend({
    externalId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{1,64}$/),
    email: address,
    registeredAt: z.iso.datetime().optional(),
    marketing: z.enum(['granted', 'withdrawn']).optional(),
    marketingAt: z.iso.datetime().optional(),
    wording: z.string().trim().min(1).max(64).optional(),
  })
  .refine((row) => (row.marketing ? row.marketingAt && row.wording : !row.marketingAt && !row.wording))
const batch = z
  .strictObject({
    rows: z.array(z.unknown()).min(1).max(250).optional(),
    csv: z.string().max(200000).optional(),
    confirm: z.string().length(64).optional(),
  })
  .refine((d) => (d.rows === undefined) !== (d.csv === undefined))

export function consent(profile, granted, source, lang, at = Date.now(), wording = 'klubi-email-v1') {
  profile.marketing = granted
  ;(profile.consents ??= []).push({ granted, source, at, wording, lang })
}

export function record(profile, action, actor) {
  profile.revision = (profile.revision ?? 0) + 1
  ;(profile.audit ??= []).push({ at: Date.now(), action, actor })
}

export const identity = z.strictObject({
  id: z.number().int().positive(),
  revision: z.number().int().nonnegative(),
})
export async function locked(sql, { id, revision }) {
  const row = await sql.get(
    'SELECT id,email,profile,"accessHash" FROM klubi_members WHERE id=? FOR UPDATE',
    id,
  )
  return row && (row.profile.revision ?? 0) === revision ? row : null
}

async function importMembers(sql, req, mail) {
  const { rows, csv, confirm } = batch.parse(req.body)
  let input = rows
  if (!input) {
    try {
      input = parse(csv, {
        bom: true,
        trim: true,
        skip_empty_lines: true,
        columns: (headers) => {
          if (
            new Set(headers).size !== headers.length ||
            headers.some((k) => !Object.hasOwn(imported.shape, k))
          )
            throw Error('headers')
          return headers
        },
      })
      for (const row of input) for (const key of Object.keys(row)) if (!row[key]) delete row[key]
    } catch {
      return rejected(400, 'csv')
    }
  }
  if (!input.length || input.length > 250) return rejected(400, 'csv')
  const ids = new Set(),
    emails = new Set(),
    errors = [],
    additions = []
  let skipped = 0
  for (const [i, raw] of input.entries()) {
    const row = i + 1
    const { data } = imported.safeParse(raw)
    if (
      !data ||
      !mail.accepts(data.email) ||
      [data.registeredAt, data.marketingAt].some((t) => Date.parse(t) > Date.now())
    ) {
      errors.push({ row, reason: 'invalid' })
      continue
    }
    const { externalId, email } = data
    if (ids.has(externalId) || emails.has(email)) errors.push({ row, reason: 'duplicate' })
    ids.add(externalId)
    emails.add(email)
    additions.push({ row, data })
  }
  // Serialize against concurrent registrations and staff edits through commit.
  if (confirm) await sql.run('LOCK TABLE klubi_members IN SHARE ROW EXCLUSIVE MODE')
  const current = await sql.all(
    'SELECT email,external_id FROM klubi_members WHERE email=ANY(?::text[]) OR external_id=ANY(?::text[])',
    [...emails],
    [...ids],
  )
  const existing = new Map(current.map((m) => [m.email, m.external_id]))
  const external = new Set(current.map((m) => m.external_id))
  const fresh = []
  for (const { row, data } of additions) {
    if (existing.get(data.email) === data.externalId) skipped++
    else if (existing.has(data.email) || external.has(data.externalId))
      errors.push({ row, reason: 'conflict' })
    else fresh.push(data)
  }
  const source = rows ? 'api' : 'csv'
  const version = digest(JSON.stringify([req.params.campus, req.staff.username, source, input, fresh]))
  const result = { add: fresh.length, skipped, errors }
  if (!confirm) return errors.length ? result : { ...result, version }
  if (errors.length || confirm !== version) return rejected(409, 'changed')
  const values = fresh.map(
    ({ firstName, lastName, externalId, email, registeredAt, marketing, marketingAt, wording }) => {
      const profile = { firstName, lastName, registeredAt: registeredAt ? Date.parse(registeredAt) : null }
      if (marketing)
        consent(profile, marketing === 'granted', source, undefined, Date.parse(marketingAt), wording)
      record(profile, 'import-' + source, req.staff.username)
      return { email, external_id: externalId, profile }
    },
  )
  await sql.run(
    `INSERT INTO klubi_members(name,email,tags,"accessHash",external_id,profile)
    SELECT '',email,'[]'::json,'preview-email',external_id,profile
    FROM jsonb_to_recordset(?::jsonb) AS r(email text,external_id text,profile jsonb)`,
    JSON.stringify(values),
  )
  return { ...result, committed: true }
}

export function installKlubiMembers({ app, staff, routes, mail, path, campusOnly, session }) {
  const admin = staff + '/klubi'
  app.post(
    admin + '/import',
    routes.update('reception', (sql, req) => importMembers(sql, req, mail)),
  )
  app.post(
    admin + '/lookup',
    routes.inspect('reception', async (sql, req) => {
      const query = z
        .union([z.strictObject({ email: address }), z.strictObject({ id: identity.shape.id })])
        .parse(req.body)
      const member = await sql.get(
        `SELECT id,email,tags,external_id,profile,"accessHash"='preview-email' AS managed
      FROM klubi_members WHERE ` + (query.id ? 'id=?' : 'email=?'),
        query.id ?? query.email,
      )
      if (!member) return { members: [] }
      member.tags = JSON.parse(member.tags)
      member.receipts = (
        await sql.all(
          sql.sharedCampus
            ? 'SELECT campus,title,used_at FROM coupon_uses WHERE member=? ORDER BY used_at DESC'
            : 'SELECT title,used_at FROM coupon_uses WHERE member=? AND campus=? ORDER BY used_at DESC',
          member.id,
          ...(sql.sharedCampus ? [] : [req.params.campus]),
        )
      ).map((r) => ({ campus: r.campus, title: JSON.parse(r.title), usedAt: r.used_at }))
      return { members: [member] }
    }),
  )
  app.post(
    admin + '/edit',
    routes.update('reception', async (sql, req) => {
      const change = z
        .union([
          identity.extend(names.shape),
          identity.extend({ suspended: z.boolean() }),
          identity.extend({ revoke: z.literal(true) }),
        ])
        .parse(req.body)
      const member = await locked(sql, change)
      if (!member || member.accessHash !== 'preview-email') return rejected(409, 'changed')
      const { profile } = member
      let action = 'correct-name'
      if (change.firstName) {
        profile.firstName = change.firstName
        profile.lastName = change.lastName
      } else {
        action = change.revoke ? 'sign-out' : change.suspended ? 'suspend' : 'reactivate'
        if (!change.revoke) profile.suspended = change.suspended
        profile.securityVersion = (profile.securityVersion ?? 0) + 1
        await sql.run('DELETE FROM klubi_sessions WHERE member=?', member.id)
      }
      record(profile, action, req.staff.username)
      await sql.run('UPDATE klubi_members SET profile=? WHERE id=?', profile, member.id)
      return { ok: true }
    }),
  )
  app.post(
    path + '/marketing',
    campusOnly,
    routes.write(async (sql, req) => {
      const { marketing, lang } = z
        .strictObject({ marketing: z.boolean(), lang: z.enum(['fi', 'en', 'sv']) })
        .parse(req.body)
      const key = session(req)
      const member = await sql.get(
        `SELECT m.id,m.email,m.profile FROM klubi_members m JOIN klubi_sessions s ON s.member=m.id
      WHERE s.key=? AND s.expires>? AND m."accessHash"='preview-email' FOR UPDATE OF m`,
        key,
        Date.now(),
      )
      if (!member || !mail.accepts(member.email) || member.profile.suspended)
        return rejected(401, 'unavailable')
      // Only the member was locked. The join can still see a session revoked during the wait.
      // Read it again in a fresh statement, even for an unchanged preference.
      const active = await sql.get(
        'SELECT 1 FROM klubi_sessions WHERE key=? AND member=? AND expires>?',
        key,
        member.id,
        Date.now(),
      )
      if (!active) return rejected(401, 'unavailable')
      const { profile } = member
      if (marketing !== !!profile.marketing) {
        consent(profile, marketing, 'account', lang)
        profile.revision = (profile.revision ?? 0) + 1
        await sql.run('UPDATE klubi_members SET profile=? WHERE id=?', profile, member.id)
      }
      return { ok: true }
    }),
  )
}
