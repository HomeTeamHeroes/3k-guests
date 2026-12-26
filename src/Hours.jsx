import React from 'react'
import { onDate, timeOnDay, weekdayFormat, weekFrom, weekRange, weeklyHours } from './guestDay'
import { activityDescriptions } from './activityDescriptions'
import { Icon, useGuide } from './common'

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

export function ExceptionLabel({ today = false }) {
  const { t } = useGuide()
  return (
    <span className="exception-label">
      <Icon name="AlertCircle" size={15} />
      {today
        ? t({ fi: 'Poikkeus tänään', en: 'Exception today', sv: 'Avvikelse i dag' })
        : t({ fi: 'Poikkeus', en: 'Exception', sv: 'Avvikelse' })}
    </span>
  )
}

function WeekFlags({ current, exception }) {
  const { u } = useGuide()
  if (!current && !exception) return null
  return (
    <span className="week-flags">
      {current && <span>{u('today')}</span>}
      {exception && <ExceptionLabel />}
    </span>
  )
}

export function WeekPeriods({ row, week, dayFormat, t }) {
  return weeklyHours(row, week, t).map(({ date, first, last, value, current, exception }) => {
    const { time, note } = parts(value)
    return (
      <span
        key={date}
        className={exception ? 'week-period week-exception' : 'week-period'}
        aria-current={current ? 'date' : undefined}
      >
        <WeekFlags current={current} exception={exception} />
        {current || exception ? (
          <time className="hours-label" dateTime={date}>
            {dayFormat.format(new Date(date))}
          </time>
        ) : (
          <span className="hours-label">{last ? first + '–' + last : first}</span>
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

// A one-line booking instruction is useful as a hint, not as seven identical days.
export function hasActivityWeek(item, t) {
  if (!item.times?.length) return false
  return (
    item.times.some((entry) => parts(t(entry)).time) ||
    new Set(item.times.map(t)).size > 1 ||
    Object.keys(item.exceptions || {}).length > 0
  )
}

function ActivityDays({ item, week }) {
  const { lang, t } = useGuide()
  const format = weekdayFormat(lang)
  const days = week.map(({ date, current }) => {
    const visible = onDate([item], date).length > 0
    const value = visible && t(timeOnDay(item, date))
    return {
      date,
      current,
      exception: visible && !!item.exceptions?.[date],
      value: value || t({ fi: 'Ei ilmoitettu', en: 'Not listed', sv: 'Ingen uppgift' }),
      ...parts(value || ''),
    }
  })
  // Keep different restrictions on their day. A shared room-key or booking
  // requirement only needs to be read once.
  const timed = days.filter((day) => day.time)
  const commonNote = timed.length > 1 && timed.every((day) => day.note === timed[0].note) && timed[0].note
  return (
    <>
      <ol className="activity-days">
        {days.map(({ date, value, time, current, exception }) => (
          <li
            key={date}
            className={exception ? 'is-exception' : undefined}
            aria-current={current ? 'date' : undefined}
          >
            <WeekFlags current={current} exception={exception} />
            <HoursRow
              label={<time dateTime={date}>{format.format(new Date(date))}</time>}
              value={commonNote && time ? time : value}
            />
          </li>
        ))}
      </ol>
      {commonNote && <span className="hours-note">{commonNote}</span>}
    </>
  )
}

export function ActivityWeek({ item, open, setWeek }) {
  const { date, lang, t, scroller } = useGuide()
  const week = weekFrom(date, lang)
  function toggle(event) {
    event.preventDefault()
    const panel = event.currentTarget.parentElement
    const top = panel.getBoundingClientRect().top
    setWeek(open ? null : item.id)
    requestAnimationFrame(() => {
      if (!panel.isConnected) return
      // The carousel shares spare height with its photo. Keep the summary
      // under the user's finger as the photo resizes, then reveal the rows.
      const surface = scroller.current
      surface.scrollTop += panel.getBoundingClientRect().top - top
      if (!open) panel.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    })
  }
  return (
    <details className="activity-week" open={open}>
      <summary onClick={toggle}>
        <Icon name="CalendarDays" size={17} />
        <span>
          <b>{t({ fi: 'Viikon aukioloajat', en: 'Weekly opening hours', sv: 'Veckans öppettider' })}</b>
          <span className="sr-only"> · {t(item.title)}</span>
          <small>{weekRange(week, lang)}</small>
          {item.exceptions?.[date] && <ExceptionLabel today />}
        </span>
        <Icon name="ChevronDown" size={18} />
      </summary>
      {open && <ActivityDays item={item} week={week} />}
    </details>
  )
}

export function ActivityDescription({ item, body, weekly }) {
  const { t, lang } = useGuide()
  const original = activityDescriptions[item.id]
  // Swedish guest copy is generated from the English field.
  const field = lang === 'sv' ? 'en' : lang
  if (!item.times?.length || !original || item.body?.[field] !== original[field]) return <p>{body}</p>
  // The private sauna lists enquiry hours only. They are not sauna sessions.
  if (item.id === 'sauna')
    return (
      <>
        <div className="regular-hours">
          <b>{t({ fi: 'Tiedustelut', en: 'Booking enquiries', sv: 'Bokningsförfrågningar' })}</b>
          <HoursRow
            label={t({ fi: 'Ma–pe', en: 'Mon–Fri', sv: 'Mån–fre' })}
            value={t({ fi: '9.00–16.00', en: '09:00–16:00', sv: '09.00–16.00' })}
          />
        </div>
        <p>{t(notes.sauna)}</p>
      </>
    )
  return <p>{weekly ? t(notes[item.id]) : body}</p>
}
