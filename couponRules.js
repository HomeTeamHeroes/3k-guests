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

// A tagged offer belongs to the qualifying member or stay, never an unrelated simultaneous login.
// A public listing is visible to everyone, but only a member can redeem it outside the sandbox.
export function availableCoupon(c, member, stay, now, fingerprint, { demo = false } = {}) {
  if (!c || status(c, now) !== 'active' || !eligible(c, member, stay)) return
  const { id, title, benefit, terms, code, until, ends } = c
  const browserOnly = demo && c.audience === 'public'
  if (c.audience === 'public' && !browserOnly && !member)
    return { offer: { id, title, benefit, until, ends, requiresLogin: true } }
  const forMember = !browserOnly && eligible(c, member, null)
  const memberId = forMember ? member.id : null
  const stayId = !browserOnly && !forMember ? stay.id : null
  // Only the allowlisted fields leave the server. Invalidate an open confirmation on edits or account changes.
  const offer = { id, title, benefit, terms, code, until, ends, browserOnly }
  if (fingerprint) offer.version = fingerprint(JSON.stringify([offer, memberId, stayId]))
  return { offer, memberId, stayId }
}

export function wallet(
  coupons,
  member,
  stay,
  clubEnabled,
  now = Date.now(),
  used = [],
  fingerprint,
  options,
) {
  const spent = new Set(used.map((item) => item.id))
  const offers = []
  for (const c of coupons) {
    if (spent.has(c.id)) continue
    const active = availableCoupon(c, member, stay, now, fingerprint, options)
    if (active) offers.push(active.offer)
  }
  return { offers, used, member: member ? { name: member.name } : null, clubEnabled, now }
}
