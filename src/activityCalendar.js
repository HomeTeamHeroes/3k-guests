import { endTime } from '../activityPlan.js'

const text = (value) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, '\\$&')
// Fold iCalendar lines by UTF-8 bytes without breaking a code point.
function fold(line) {
  const encoder = new TextEncoder()
  let result = '',
    length = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (length + bytes > 75) {
      result += '\r\n '
      length = 1
    }
    result += char
    length += bytes
  }
  return result
}
function stamp(day, time) {
  if (time === '24:00') {
    day = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10)
    time = '00:00'
  }
  return day.replaceAll('-', '') + 'T' + time.replace(':', '') + '00'
}

export function calendarText({ entries, activities }, t, event) {
  const now = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//3K//Guest Guide//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE',
    'TZID:Europe/Helsinki',
    'BEGIN:DAYLIGHT',
    'DTSTART:19960331T030000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0300',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'DTSTART:19961027T040000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'TZOFFSETFROM:+0300',
    'TZOFFSETTO:+0200',
    'END:STANDARD',
    'END:VTIMEZONE',
  ]
  for (const { id, day, time } of entries) {
    const activity = activities.find((a) => a.id === id)
    lines.push(
      'BEGIN:VEVENT',
      'UID:' + id + '-' + day + '@guestguide.3k',
      'DTSTAMP:' + now,
      'DTSTART;TZID=Europe/Helsinki:' + stamp(day, time),
      'DTEND;TZID=Europe/Helsinki:' + stamp(day, endTime(time, activity.duration)),
      'SUMMARY:' + text(t(activity.title)),
      'DESCRIPTION:' + text([event, t(activity.detail), activity.url].filter(Boolean).join('\n')),
      'END:VEVENT',
    )
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n'
}

export function exportCalendar(...args) {
  const href = URL.createObjectURL(new Blob([calendarText(...args)], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.download = '3k-activities.ics'
  link.href = href
  link.click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
