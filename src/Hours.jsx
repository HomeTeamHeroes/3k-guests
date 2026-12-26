import React from 'react'
import { weekFrom, weeklyHours } from './guestDay'
import { activityDescriptions } from './activityDescriptions'
import { useGuide } from './common'

// Only separate an access note from an actual time. Keep staff-written
// closures and booking instructions (including any middle dots) intact.
const clock = /^(\d{1,2}[.:]\d{2}(?:\s*[–-]\s*\d{1,2}[.:]\d{2})?)(?:\s*·\s*(.+))?$/s
function parts(value) {
  const match = value.trim().match(clock)
  return match ? { time: match[1], note: match[2] } : {}
}

export function HoursRow({ label, value, agenda = false }) {
  const { time, note } = parts(value)
  if (agenda && !time) {
    return (
      <span>
        <b>{label}</b>
        <small>{value}</small>
      </span>
    )
  }
  const Label = agenda ? 'b' : 'span'
  const Value = agenda ? 'small' : 'span'
  return (
    <span className="hours-row">
      <Label className="hours-label">{label}</Label>
      <Value className={time ? 'hours-value' : 'hours-status'}>{time || value}</Value>
      {note && <span className="hours-note">{note}</span>}
    </span>
  )
}

// Reception and map entries have a free-text hours field. Only turn complete
// day + time lines into columns, leaving ordinary descriptions unmodified.
export function OpeningHours({ title, value, heading: Heading = 'strong' }) {
  const rows = value
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const match = line.match(/^(.+?)\s+(\d{1,2}[.:]\d{2}.*)$/)
      if (match && parts(match[2]).time) return { label: match[1], value: match[2] }
    })
  return (
    <div className="opening-hours">
      <Heading>{title}</Heading>
      {rows.every(Boolean) ? (
        rows.map((row, index) => <HoursRow key={index} {...row} />)
      ) : (
        <span className="hours-status">{value}</span>
      )}
    </div>
  )
}

export function WeekPeriods({ row, week, dayFormat, t }) {
  return weeklyHours(row, week, t).map(({ date, first, last, value, exception }) => {
    const { time, note } = parts(value)
    return (
      <span key={date} className={exception ? 'week-period week-exception' : 'week-period'}>
        {exception ? (
          <time dateTime={date}>{dayFormat.format(new Date(date))}</time>
        ) : (
          <span>{last ? first + '–' + last : first}</span>
        )}
        <strong className={time ? 'hours-value' : 'hours-status'}>{time || value}</strong>
        {note && <span className="hours-note">{note}</span>}
      </span>
    )
  })
}

const notes = {
  swim: {
    fi: 'Altaasta poistutaan puoli tuntia ennen sulkemista.',
    en: 'Swimming ends 30 minutes before closing.',
    sv: 'Simtiden slutar 30 minuter före stängning.',
  },
  saunas: {
    fi: 'Talvikaudella majoittujat saunovat maksutta. Tarkista juhlapyhien vuorot vastaanotosta.',
    en: 'In winter, overnight guests can use the sauna free. Check holiday times at reception.',
    sv: 'På vintern kan du som övernattar bada bastu gratis. Fråga i receptionen om helgtiderna.',
  },
  winter: {
    fi: 'Kausi päättyy 28.3.2027.',
    en: 'Season ends 28 March 2027.',
    sv: 'Säsongen slutar den 28 mars 2027.',
  },
  sauna: {
    fi: 'Varaa oma saunavuoro Lohjanjärven rannalta.',
    en: 'Book a private sauna by Lake Lohjanjärvi.',
    sv: 'Boka en egen bastutur vid Lojo sjö.',
  },
}

// These are the recurring slots described in the card, separate from today's
// date-specific opening or closure. Group equal slots, e.g. Tue, Thu and Sat.
function regularSlots(times, date, lang, t) {
  const slots = new Map()
  for (const { first, last, value } of weeklyHours({ times }, weekFrom(date, lang), t)) {
    if (!parts(value).time) continue
    if (!slots.has(value)) slots.set(value, [])
    slots.get(value).push(last ? first + '–' + last : first)
  }
  return Array.from(slots, ([value, days]) => ({ value, label: days.join(', ') }))
}

export function ActivityDescription({ item, body }) {
  const { t, date, lang } = useGuide()
  const original = activityDescriptions[item.id]
  // Swedish guest copy is generated from the English field.
  const field = lang === 'sv' ? 'en' : lang
  if (!item.times?.length || !original || item.body?.[field] !== original[field]) return <p>{body}</p>
  const booking = item.id === 'sauna'
  const slots = booking
    ? [
        {
          label: t({ fi: 'Ma–pe', en: 'Mon–Fri', sv: 'Mån–fre' }),
          value: t({ fi: '9.00–16.00', en: '09:00–16:00', sv: '09.00–16.00' }),
        },
      ]
    : regularSlots(item.times, date, lang, t)
  if (!slots.length) return <p>{body}</p>
  return (
    <>
      <div className="regular-hours">
        <b>
          {booking
            ? t({ fi: 'Tiedustelut', en: 'Booking enquiries', sv: 'Bokningsförfrågningar' })
            : t({ fi: 'Vakiovuorot', en: 'Regular sessions', sv: 'Ordinarie tider' })}
        </b>
        {slots.map((slot) => (
          <HoursRow key={slot.label} {...slot} />
        ))}
      </div>
      <p>{t(notes[item.id])}</p>
    </>
  )
}
