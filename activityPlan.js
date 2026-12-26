// Days and times are Helsinki wall-clock values. An activity may be offered once per day.
export const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const pad = (n) => String(n).padStart(2, '0')
export const endTime = (time, duration) => {
  const end = minutes(time) + duration
  return pad(Math.floor(end / 60)) + ':' + pad(end % 60)
}
export const byStart = (a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time)

export function issueFor(entry, other, activities, stay) {
  const { id, day, time } = entry
  const item = activities.find((a) => a.id === id)
  if (
    !item ||
    day < stay.checkIn ||
    day > stay.checkOut ||
    (item.date && item.date !== day) ||
    (!item.flexible && time !== item.time)
  )
    return 'unavailable'
  const start = minutes(time)
  const end = start + item.duration
  if (end > 1440) return 'midnight'
  for (const row of other) {
    if (row.day !== day) continue
    if (row.id === id) return 'duplicate'
    const next = minutes(row.time)
    if (next < end && next + activities.find((a) => a.id === row.id).duration > start) return 'overlap'
  }
}

// Reconcile saved entries with the current catalogue, for example after a staff cancellation.
// New writes are rejected in full on any conflict, never silently trimmed.
export function validEntries(entries, activities, stay) {
  const accepted = []
  for (const row of [...entries].sort(byStart)) {
    if (!issueFor(row, accepted, activities, stay)) accepted.push(row)
  }
  return accepted
}

export function guestPlanner(config, stay, entries, identify) {
  if (!config?.enabled) return
  const activities = config.activities.filter(
    (a) => !a.date || (a.date >= stay.checkIn && a.date <= stay.checkOut),
  )
  if (!activities.length) return
  const version = identify(JSON.stringify([stay.id, activities, entries]))
  return { activities, entries: validEntries(entries, activities, stay), version }
}
