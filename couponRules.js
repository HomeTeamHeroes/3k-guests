export const neutralTags = ['vip', 'business', 'staff', 'group-a', 'group-b']
import { guestDate, helsinkiClock } from './src/guestDay.js'

export const helsinkiMinute = (now) => guestDate(now) + 'T' + helsinkiClock(now)
export const splitTags = (s) => [
  ...new Set(
    s
      .split(/[,;|]/)
      .map((t) => t.trim().normalize('NFC').toLowerCase())
      .filter(Boolean),
  ),
]

// The earlier instance wins when Helsinki repeats a minute in autumn.
// No matching instant means the local time is invalid (e.g. the spring clock change).
export function instant(local) {
  const utc = Date.parse(local + 'Z')
  for (const hours of [3, 2]) {
    const value = utc - hours * 3600000
    if (Number.isFinite(value) && helsinkiMinute(new Date(value)) === local) return value
  }
  return NaN
}
export function status(c, now = Date.now()) {
  if (!c.enabled) return 'paused'
  if (now < c.starts) return 'scheduled'
  return c.ends !== null && now >= c.ends ? 'ended' : 'active'
}
export function eligible(rule, member, stay) {
  const matches = (person) =>
    person && (!rule.tags.length || rule.tags.some((tag) => person.tags?.includes(tag)))
  switch (rule.audience) {
    case 'public':
      return !rule.tags.length
    case 'member':
      return !!matches(member)
    case 'event':
      return !!(matches(stay) && (rule.event === '*' || rule.event === stay.code))
    case 'tagged':
      return !!(rule.tags.length && (matches(member) || matches(stay)))
    default:
      return false
  }
}

// Explicit allowlist. Do not send internal labels, matching criteria, future content or codes to other viewers.
export function wallet(coupons, member, stay, clubEnabled, now = Date.now()) {
  const offers = []
  for (const c of coupons) {
    if (status(c, now) !== 'active' || !eligible(c, member, stay)) continue
    const { id, title, benefit, terms, code, until, ends } = c
    offers.push({ id, title, benefit, terms, code, until, ends })
  }
  return { offers, member: member ? { name: member.name } : null, clubEnabled, now }
}
