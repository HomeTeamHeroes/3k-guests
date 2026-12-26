const fiDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Helsinki',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
export function guestDate(date = new Date()) {
  return fiDate.format(date)
}
export function onDate(items, day) {
  return items.filter((i) => (!i.from || i.from <= day) && (!i.until || i.until >= day))
}
export function timeOnDay(row, day) {
  const index = (new Date(day + 'T12:00Z').getUTCDay() + 6) % 7
  const value = row.exceptions?.[day] || row.times?.[index] || row.times?.[0]
  // Pad both ends for English display only, leaving the published rows intact.
  if (!value?.en || !/^\d{1,2}:\d{2}\s*[–-]\s*\d{1,2}:\d{2}$/.test(value.en)) return value
  const en = value.en.replace(/\b(\d):/g, '0$1:')
  return en === value.en ? value : { ...value, en }
}
export function helsinkiClock(now) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Helsinki',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now)
}

// Keep closures and untimed descriptions in the full agenda. Retain the
// entire access note on any activity we feature, including booking conditions.
export function dayHighlight({ events, activities }, date, clock, t) {
  if (events.length) return { card: events[0], topic: 'events', detail: t(events[0].body) }
  let next
  for (const card of activities) {
    const detail = t(timeOnDay(card, date))
    const range = detail.match(/^(\d{1,2})[.:](\d{2})\s*[–-]\s*(\d{1,2})[.:](\d{2})(?:\s*·|$)/)
    if (!range) continue
    const [, h, m, endH, endM] = range
    const start = h.padStart(2, '0') + ':' + m
    const end = endH.padStart(2, '0') + ':' + endM
    if (end !== '00:00' && end <= clock) continue
    const entry = { card, topic: 'activities', detail, start }
    if (start <= clock) return entry
    if (!next || start < next.start) next = entry
  }
  return next
}
// Publication dates control visibility in the carousel. Only events with an
// explicit start belong to a visitor's daily programme.
export function dayPlan(campus, date, t) {
  const sections = campus.pages.find((p) => p.id === 'home')?.sections || []
  const visible = (s) => onDate(s?.items || [], date)
  const cards = (id) =>
    visible(sections.find((s) => s.id === id && ['carousel', 'features'].includes(s.layout)))
  const activities = cards('activities').filter((i) => i.times?.length && t(timeOnDay(i, date)))
  const events = cards('events').filter(
    (i) => i.eventStart && i.eventStart <= date && date <= (i.until || i.eventStart),
  )
  const reception = visible(sections.find((s) => s.layout === 'stay')).find((i) => i.id === 'call')
  return { activities, events, reception }
}
export const guestLocale = (lang) => ({ fi: 'fi-FI', en: 'en-GB', sv: 'sv-FI' })[lang]
export function weekdayFormat(lang) {
  return new Intl.DateTimeFormat(guestLocale(lang), {
    weekday: 'short',
    day: 'numeric',
    month: lang === 'fi' ? 'numeric' : 'short',
    timeZone: 'UTC',
  })
}
export function weekRange(week, lang) {
  return new Intl.DateTimeFormat(guestLocale(lang), {
    day: 'numeric',
    month: lang === 'fi' ? 'numeric' : 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(new Date(week[0].date), new Date(week[6].date))
}
export function weekFrom(day, lang) {
  const dayName = new Intl.DateTimeFormat(guestLocale(lang), {
    weekday: 'short',
    timeZone: 'UTC',
  })
  const date = new Date(day + 'T12:00Z')
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  return Array.from({ length: 7 }, () => {
    const iso = date.toISOString().slice(0, 10)
    const record = { label: dayName.format(date), date: iso, current: iso === day }
    date.setUTCDate(date.getUTCDate() + 1)
    return record
  })
}

export function weeklyHours(row, week, t) {
  const groups = []
  for (const { date, label, current } of week) {
    const value = t(timeOnDay(row, date))
    const exception = Boolean(row.exceptions?.[date])
    const last = groups.at(-1)
    // Both today and dated overrides need their own row, even when the hours match.
    if (last && !current && !exception && !last.current && !last.exception && last.value === value)
      last.last = label
    else groups.push({ first: label, date, value, current, exception })
  }
  return groups
}
