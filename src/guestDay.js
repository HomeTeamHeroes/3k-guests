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
  return row.exceptions?.[day] || row.times?.[index] || row.times?.[0]
}
export const guestLocale = (lang) => ({ fi: 'fi-FI', en: 'en-GB', sv: 'sv-FI' })[lang]
export function weekFrom(day, lang) {
  const dayName = new Intl.DateTimeFormat(guestLocale(lang), {
    weekday: 'short',
    timeZone: 'UTC',
  })
  const date = new Date(day + 'T12:00Z')
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
  return Array.from({ length: 7 }, () => {
    const record = { label: dayName.format(date), date: date.toISOString().slice(0, 10) }
    date.setUTCDate(date.getUTCDate() + 1)
    return record
  })
}
