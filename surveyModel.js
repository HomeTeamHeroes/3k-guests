import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import { guestDate, guestLocale, helsinkiClock } from './src/guestDay.js'
import { minutes } from './activityPlan.js'
import { tags } from './couponModel.js'
import { splitTags } from './couponRules.js'

export const address = z.string().trim().toLowerCase().max(254).email()
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,63}$/u)
const line = (length) =>
  z
    .string()
    .trim()
    .min(1)
    .max(length)
    .regex(/^[^\x00-\x1f\x7f]+$/)
const day = z.iso.date().refine((d) => d >= '2000-01-01' && d < '2100-01-01')
const text = z.string().trim().max(6000)
const translation = z.object({ fi: text, en: text, sv: text })
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const activityId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/)
const link = z.union([z.literal(''), z.url({ protocol: /^https$/ }).max(1024)])
const titleText = z.string().trim().max(100)
const activity = z
  .object({
    id: activityId,
    title: z.object({ fi: titleText, en: titleText, sv: titleText }).refine((t) => t.fi || t.en),
    detail: translation.default({ fi: '', en: '', sv: '' }),
    photo: z.string().max(128).default(''),
    url: link.default(''),
    date: day.or(z.literal('')).default(''),
    time: clockTime,
    duration: z.number().int().min(1).max(1440),
    flexible: z.boolean().default(false),
  })
  .refine((a) => minutes(a.time) + a.duration <= 1440)
const planner = z
  .object({
    enabled: z.boolean(),
    activities: z.array(activity).max(100),
  })
  .refine(
    (p) =>
      (!p.enabled || p.activities.length) &&
      new Set(p.activities.map((a) => a.id)).size === p.activities.length,
  )
export const activitySelection = z.object({
  version: z.string(),
  entries: z.array(z.object({ id: activityId, day, time: clockTime })).max(500),
})
export const programme = z.object({
  code,
  title: line(120),
  body: translation.refine((t) => t.fi || t.en),
  url: link,
  visible: z.boolean(),
  planner: planner.optional(),
})
const stay = z
  .object({
    name: line(120),
    email: address,
    checkIn: day,
    checkOut: day,
    code: code.or(z.literal('')),
    tags: z.string().transform(splitTags).pipe(tags).optional(),
  })
  .refine((r) => r.checkIn <= r.checkOut)

const headers = {
  name: ['name', 'fullname', 'nimi'],
  email: ['email', 'emailaddress', 'sähköposti', 'sähköpostiosoite'],
  checkIn: ['checkin', 'checkindate', 'saapuminen', 'saapumispäivä', 'tulopäivä'],
  checkOut: ['checkout', 'checkoutdate', 'lähtö', 'lähtöpäivä', 'poistuminen'],
  code: ['event', 'eventcode', 'code', 'tapahtumakoodi', 'koodi'],
  tags: ['tags', 'tunnisteet'],
}
function isoDate(value) {
  return value.replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, (_, d, m, y) =>
    [y, m.padStart(2, '0'), d.padStart(2, '0')].join('-'),
  )
}

// Reject the whole file on any bad row. Keep raw rows and parser errors out of logs.
export function readStays(csv) {
  let records
  try {
    const header = csv.trim().split(/[\r\n]/, 1)[0]
    const delimiter = ['\t', ';', ','].find((s) => header.includes(s))
    records = parse(csv, { delimiter, bom: true, skip_empty_lines: true, trim: true, max_record_size: 4096 })
  } catch (e) {
    return { error: 'csv', row: e.lines }
  }
  if (records.length < 2 || records.length > 5001) return { error: 'csv' }
  const keys = records
    .shift()
    .map((h) =>
      Object.keys(headers).find((key) => headers[key].includes(h.trim().toLowerCase().replace(/[-_ ]/g, ''))),
    )
  if (
    !['name', 'email', 'checkIn', 'checkOut'].every((key) => keys.includes(key)) ||
    keys.some((k, i) => k && keys.indexOf(k) !== i)
  )
    return { error: 'csv', row: 1 }
  const rows = []
  for (const [i, values] of records.entries()) {
    const entry = { code: '' }
    keys.forEach((key, index) => {
      if (key) entry[key] = values[index].trim()
    })
    const result = stay.safeParse({
      ...entry,
      checkIn: isoDate(entry.checkIn),
      checkOut: isoDate(entry.checkOut),
    })
    if (!result.success) return { error: 'csv', row: i + 2 }
    rows.push(result.data)
  }
  return { rows }
}

export const campaign = z
  .object({
    mode: z.enum(['local', 'smtp']),
    lang: z.enum(['fi', 'en', 'sv']),
    subject: line(180),
    body: text.min(1),
    code: code.or(z.literal('')).or(z.literal('*')),
    from: day.or(z.literal('')),
    until: day.or(z.literal('')),
    date: day.or(z.literal('')),
    offset: z.number().int().min(0).max(90),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  })
  .refine((c) => !c.until || c.from <= c.until)

export const localMinute = (now) => guestDate(now) + 'T' + helsinkiClock(now)
export function dueTime({ date, offset, time }, checkOut) {
  // Compare wall-clock minutes in Helsinki. Spring gaps run on the next tick.
  const day = new Date(checkOut + 'T12:00Z')
  day.setUTCDate(day.getUTCDate() + offset)
  return (date || day.toISOString().slice(0, 10)) + 'T' + time
}

export function renderMail(c, person, campus, title) {
  const format = (day) =>
    new Date(day + 'T12:00Z').toLocaleDateString(guestLocale(c.lang), { timeZone: 'UTC' })
  const fields = {
    name: person.name,
    campus,
    event: title || person.code || campus,
    checkIn: format(person.checkIn),
    checkOut: format(person.checkOut),
  }
  const fill = (s) => s.replace(/\{(name|campus|event|checkIn|checkOut)\}/g, (_, key) => fields[key])
  const cta = { fi: 'Vastaa kyselyyn', en: 'Take the survey', sv: 'Besvara enkäten' }[c.lang]
  return { subject: fill(c.subject), body: fill(c.body) + '\n\n' + cta + '\n' }
}

const score = z.number().int().min(1).max(5)
export const answers = z
  .object({
    overall: score,
    service: score.optional(),
    dining: score.optional(),
    facilities: score.optional(),
    recommend: z.number().int().min(0).max(10),
    comment: z.string().trim().max(2000).default(''),
  })
  .strict()

// Use the same due dates, message sample and confirmation rules in both outboxes.
export function campaignPlan(people, settings, now, campus, campusName, identify) {
  const audience = people
    .filter((p) => !p.previous)
    .map((p) => ({
      ...p,
      due: dueTime(settings, p.checkOut),
    }))
  const first = audience[0]
  const minute = localMinute(now)
  const immediate = audience.filter((p) => p.due <= minute).length
  const fingerprint = identify(
    JSON.stringify([campus, settings, audience.map((p) => [p.id, p.title]), immediate]),
  )
  return {
    audience,
    preview: {
      count: audience.length,
      skipped: people.length - audience.length,
      immediate,
      fingerprint,
      first: first?.due,
      last: audience.at(-1)?.due,
      sample: first && {
        email: first.email,
        ...renderMail(settings, first, campusName, first.title),
      },
    },
  }
}
