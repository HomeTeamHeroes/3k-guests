import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Action, Photo, Icon, useGuide, guestLink } from './common'
import CampusWordmark from './CampusWordmark'
import {
  dayHighlight,
  dayPlan,
  guestLocale,
  helsinkiClock,
  onDate,
  timeOnDay,
  weekdayFormat,
  weekFrom,
  weekRange,
} from './guestDay'
import {
  ActivityDescription,
  ActivityWeek,
  ExceptionLabel,
  hasActivityWeek,
  HoursRow,
  WeekPeriods,
} from './Hours'
import { finnishGyms } from './activityDescriptions'
import { storyPhotos } from './storyPhotos'
import { cardAnswer } from './guideSearch'
import './guestbook.css'

function Backdrop({ id, priority = false }) {
  const { photo } = useGuide()
  const img = photo(id)
  return img ? <Photo image={img} priority={priority} alt="" /> : null
}
function Buttons({ items, shortcuts = false }) {
  const { t, u, lang } = useGuide()
  if (!items.length) return null
  return (
    <div className={shortcuts ? 'shortcuts' : 'book-buttons'}>
      {items.map((i) => {
        const { link, badge, language } = guestLink(i.target, lang)
        return (
          <Action
            key={i.id}
            {...link}
            aria-label={t(i.title)}
            aria-description={[t(i.body), language].filter(Boolean).join(' · ') || undefined}
          >
            <span>
              <Icon name={i.icon} size={shortcuts ? 28 : 21} strokeWidth={1.65} />
            </span>
            {shortcuts && i.target === 'page:map' && t(i.title) === 'Avaa kartta' ? u('map') : t(i.title)}
            {badge}
          </Action>
        )
      })}
    </div>
  )
}

function stayItems(s, date, compact) {
  const items = onDate(s.items, date)
  const buttons = items.filter((i) => i.format === 'button')
  const rows = items.filter((i) => !i.format || i.format === 'row')
  const wifi = compact && rows.find((i) => i.target === 'page:wifi')
  return {
    times: items.filter((i) => i.format === 'time'),
    rows: rows.filter((i) => i !== wifi),
    buttons: wifi ? [...buttons, wifi] : buttons,
  }
}

export function Stay({ s, integrated }) {
  const { t, date } = useGuide()
  const { times, rows, buttons } = integrated || stayItems(s, date, false)
  if (!times.length && !rows.length && !t(s.body) && (integrated || !buttons.length)) return null
  return (
    <section className="stay-card" aria-label={t(s.title)}>
      <Backdrop id={s.photo} />
      <h2 className={integrated ? 'sr-only' : undefined}>{t(s.title)}</h2>
      {t(s.body) && <p>{t(s.body)}</p>}
      {times.length > 0 && (
        <div className="stay-times">
          {times.map((i) => (
            <Action key={i.id} target={i.target}>
              <span>{t(i.title)}</span>
              <strong>{t(i.body)}</strong>
            </Action>
          ))}
        </div>
      )}
      <div className="stay-rows">
        {rows.map((i) => (
          <Action key={i.id} target={i.target}>
            <Icon name={i.icon} size={21} />
            <b>{t(i.title)}</b>
            <span>{t(i.body)}</span>
            {i.target && <Icon name="ChevronRight" size={17} />}
          </Action>
        ))}
      </div>
      {!integrated && <Buttons items={buttons} />}
    </section>
  )
}

function Welcome({ page, stay, programme }) {
  const { c, t, u, date, design, openSelector } = useGuide()
  const CampusName = openSelector ? 'button' : 'span'
  const glass = design !== 'paper'
  const info = stay && stayItems(stay, date, design === 'glass')
  // The hybrid keeps Wi-Fi in the stay panel and offers events as a shortcut.
  if (
    design === 'hybrid' &&
    info &&
    page.sections.some((s) => s.id === 'events' && onDate(s.items, date).length)
  ) {
    info.buttons.push({
      id: 'events',
      icon: 'CalendarDays',
      target: 'topic:events',
      title: { fi: 'Tapahtumat', en: 'Events', sv: 'Evenemang' },
    })
  }
  const club = c.pages.find((p) => p.id === 'oma-klubi')
  if (design === 'hybrid' && info && club) {
    info.buttons.push({ id: 'club', icon: 'Star', target: 'page:oma-klubi', title: club.title })
  }
  const title = t(page.title)
  const greeting = title.match(
    /^(Tervetuloa|Welcome to|Välkommen till) (Pajulahteen|Pajulahti|Kisakallioon|Kisakallio)$/i,
  )
  const heading = greeting ? t(c.name) : title
  const event =
    programme &&
    page.sections
      .find((s) => s.id === 'events')
      ?.items.find((item) => Object.values(item.title).includes(programme.title))
  return (
    <>
      <div className="welcome" id={programme ? 'topic-programme' : undefined}>
        <Backdrop id={event?.photo || page.photo || c.hero} priority />
        <div className="welcome-inner wrap">
          <div className="welcome-copy">
            {programme ? (
              <>
                <CampusName
                  className="greeting programme-campus"
                  onClick={openSelector}
                  aria-label={openSelector ? u('switch') + ' · ' + t(c.name) : undefined}
                >
                  {t(c.name)} {openSelector && <Icon name="ChevronDown" size={18} />}
                </CampusName>
                <h1 className="campus-title programme-title">{programme.title}</h1>
              </>
            ) : (
              <>
                <h1 className="sr-only">{title}</h1>
                {greeting && (
                  <span className="greeting" aria-hidden="true">
                    {greeting[1].toLowerCase() === 'tervetuloa' ? 'Tervetuloa!' : greeting[1]}
                  </span>
                )}
                <CampusName
                  className="campus-title"
                  onClick={openSelector}
                  aria-label={openSelector ? u('switch') + ' · ' + t(c.name) : undefined}
                >
                  <CampusWordmark name={heading} />
                  {openSelector && <Icon name="ChevronDown" size={24} strokeWidth={2.25} />}
                </CampusName>
              </>
            )}
            {!glass && info && <Buttons items={info.buttons} />}
          </div>
          {stay && (
            <div className="welcome-info" tabIndex="-1" id={'topic-' + stay.id}>
              <Stay s={stay} integrated={info} />
            </div>
          )}
        </div>
      </div>
      {glass && info && <Buttons items={info.buttons} shortcuts />}
    </>
  )
}

// Only promote a service whose closing time is known. Free text and closures
// remain in the full schedule, as do staff-entered exceptions.
const mealRange = /^(\d{1,2})[.:](\d{2})\s*[–-]\s*(\d{1,2})[.:](\d{2})$/
function mealForNow(times, date, clock, t) {
  const available = []
  for (const row of times) {
    const range = t(timeOnDay(row, date)).match(mealRange)
    if (!range) continue
    const [, fromHour, fromMinute, toHour, toMinute] = range
    if (clock < toHour.padStart(2, '0') + ':' + toMinute) {
      available.push({ meal: row, open: clock >= fromHour.padStart(2, '0') + ':' + fromMinute })
    }
  }
  const meals = available.filter(({ meal }) => meal.id !== 'cafe')
  const current = meals.find((entry) => entry.open) || meals[0] || available[0]
  const next = meals.find((entry) => entry !== current && !entry.open)
  const cafe = available.find((entry) => entry.meal.id === 'cafe' && entry.open)
  return { ...current, extra: next || (cafe !== current ? cafe : undefined) }
}

function nextOpening(source, date, t) {
  const tomorrow = new Date(date + 'T12:00Z')
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const day = tomorrow.toISOString().slice(0, 10)
  const openings = onDate(source.items, day).flatMap((meal) => {
    if (!meal.times?.length) return []
    const time = t(timeOnDay(meal, day))
    const range = time.match(mealRange)
    if (!range) return []
    return [{ meal, time: time.split(/[–-]/)[0].trim(), minutes: Number(range[1]) * 60 + Number(range[2]) }]
  })
  return openings.sort((a, b) => a.minutes - b.minutes)[0]
}

function MealStatus({ open }) {
  const { t } = useGuide()
  return (
    <em className={'meal-status' + (open ? ' is-open' : '')}>
      {open
        ? t({ fi: 'Avoinna', en: 'Open now', sv: 'Öppet nu' })
        : t({ fi: 'Seuraavaksi', en: 'Next', sv: 'Nästa' })}
    </em>
  )
}

const tomorrowLabel = { fi: 'huomenna', en: 'tomorrow', sv: 'i morgon' }

function MealPreview({ meal, source, tomorrow, open }) {
  const { t, c, date, photo, design } = useGuide()
  const restaurant = c.pages.find((p) => p.id === 'dining')
  const img = photo(meal?.photo || tomorrow?.meal?.photo || restaurant?.photo)
  const target = meal ? meal.target : restaurant && 'page:dining'
  return (
    <Action className="meal-preview" target={target}>
      {img ? (
        <Photo image={img} priority alt="" />
      ) : (
        <span className="meal-icon">
          <Icon name={meal?.icon || 'Utensils'} size={26} />
        </span>
      )}
      <span className="meal-caption">
        <b>
          {tomorrow ? t(tomorrow.meal.title) + ' ' + t(tomorrowLabel) : t(meal?.title || source.title)}
          {design === 'hybrid' && meal && <MealStatus open={open} />}
        </b>
        <span>{t(source.body)}</span>
      </span>
      {meal && <strong>{t(timeOnDay(meal, date))}</strong>}
      {tomorrow && (
        <strong>
          {t({ fi: 'Alkaa klo', en: 'Opens at', sv: 'Öppnar kl.' })} {tomorrow.time}
        </strong>
      )}
      {target && <Icon name="ChevronRight" size={19} />}
    </Action>
  )
}

function Notice({ item }) {
  const { t } = useGuide()
  const change = item.icon === 'AlertCircle'
  let title = t(item.title)
  let body = t(item.body)
  // Promote the actual change on legacy notices. Keep custom staff titles intact.
  if (item.title.en === 'Schedule change' && item.title.fi === 'Poikkeus tänään' && body) {
    const [lead, ...rest] = body.split(/(?<=\.)\s+/)
    title = lead.replace(/\.$/, '')
    if (item.body.fi === body && /^(Ei päivällistä|Ei aamiaista)$/.test(title)) title += ' tänään'
    body = rest.join(' ')
  }
  return (
    <Action className={'meal-note' + (change ? ' is-exception' : '')} target={item.target}>
      <Icon name={item.icon || 'Info'} size={19} />
      <span>
        <b>{title}</b>
        {body && ' ' + body}
      </span>
      {item.target && <Icon name="ChevronRight" size={16} />}
    </Action>
  )
}

function DayAgenda({ source, schedule, buttons, extra, defaultOpen, plan, clock }) {
  const { date, t } = useGuide()
  const { activities, events, reception } = plan
  const highlight = dayHighlight(plan, date, clock, t)
  const [initiallyOpen] = useState(() => history.state?.position?.dayOpen ?? defaultOpen)
  const hasDay = Boolean(schedule || activities.length || events.length || reception)
  function revealDay(e) {
    const summary = e.currentTarget
    // Let the browser toggle the disclosure before measuring its new position.
    requestAnimationFrame(() => {
      if (summary.parentElement?.open) {
        summary.scrollIntoView({
          block: 'start',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        })
      }
    })
  }
  const groups = [
    {
      id: 'events',
      title: { fi: 'Tapahtumat tänään', en: 'Events today', sv: 'Evenemang i dag' },
      rows: events,
    },
    {
      id: 'activities',
      title: {
        fi: 'Aktiviteetit ja palvelut',
        en: 'Activities and services',
        sv: 'Aktiviteter och tjänster',
      },
      rows: activities,
    },
  ]
  return (
    <>
      <div className="dining-actions">
        {hasDay && (
          <details className="day-details" open={initiallyOpen}>
            <summary onClick={revealDay}>
              <span className="show-day">
                {t({ fi: 'Näytä koko päivä', en: 'Today’s schedule', sv: 'Dagens schema' })}
              </span>
              <span className="hide-day">
                {t({ fi: 'Näytä vähemmän', en: 'Hide schedule', sv: 'Dölj schemat' })}
              </span>
              <Icon name="ChevronDown" size={16} />
            </summary>
            <div className="day-agenda">
              {schedule && (
                <>
                  <h3>{t(source.title)}</h3>
                  {schedule}
                </>
              )}
              {groups.map(
                ({ id, title, rows }) =>
                  rows.length > 0 && (
                    <React.Fragment key={id}>
                      <h3>{t(title)}</h3>
                      <div className="day-list">
                        {rows.map((card) => (
                          <Action key={card.id} target={'topic:' + id + '/' + card.id}>
                            <Icon name={card.icon || 'CalendarDays'} size={20} />
                            <AgendaItem card={card} topic={id} />
                            <Icon name="ChevronRight" size={17} />
                          </Action>
                        ))}
                      </div>
                    </React.Fragment>
                  ),
              )}
              {reception && (
                <Action className="day-reception" target={reception.target}>
                  <Icon name={reception.icon} size={18} />
                  <span>{t(reception.title)}</span>
                  <b>{t(reception.body)}</b>
                </Action>
              )}
            </div>
          </details>
        )}
        <Buttons items={buttons} />
      </div>
      {highlight ? (
        <Action className="day-highlight" target={'topic:' + highlight.topic + '/' + highlight.card.id}>
          <Icon name={highlight.card.icon || 'CalendarDays'} size={21} />
          <AgendaItem card={highlight.card} topic={highlight.topic} />
          <Icon name="ChevronRight" size={17} />
        </Action>
      ) : (
        extra && (
          <Action className="day-next" target={extra.meal.target}>
            <Icon name={extra.meal.icon} size={17} />
            <span>
              {extra.open
                ? t(extra.meal.title)
                : t(
                    extra.later
                      ? { fi: 'Myöhemmin', en: 'Later', sv: 'Senare' }
                      : { fi: 'Seuraavaksi', en: 'Next', sv: 'Nästa' },
                  ) +
                  ' · ' +
                  t(extra.meal.title)}
            </span>
            <b>{t(timeOnDay(extra.meal, date))}</b>
          </Action>
        )
      )}
    </>
  )
}

function AgendaItem({ card, topic }) {
  const { t, date } = useGuide()
  if (topic === 'activities') {
    return <HoursRow agenda label={t(card.title)} value={t(timeOnDay(card, date))} />
  }
  return (
    <span>
      <b>{t(card.title)}</b>
      {t(card.body) && <small>{t(card.body)}</small>}
    </span>
  )
}

// Direct dining services at Iso-Kukkanen and Sport, independent of reception.
const restaurantCalls = {
  pajulahti: 'tel:+358447755370',
  kisakallio: 'tel:+358505296514',
}

export function Dining({ s }) {
  const { date, now, lang, t, c, u, design, style, scope } = useGuide()
  const expanded = s.layout === 'schedule'
  const source = expanded
    ? c.pages.find((p) => p.id === 'home')?.sections.find((i) => i.layout === 'today')
    : s
  if (!source) return null
  const items = onDate(source.items, date)
  const times = items.filter((i) => i.format !== 'button' && i.times?.length)
  const notices = items.filter((i) => !i.times?.length && i.format !== 'button')
  const hybrid = design === 'hybrid'
  const dayFormat = weekdayFormat(lang)
  const day = dayFormat.format(new Date(date + 'T12:00Z'))
  const buttons = items.filter((i) => i.format === 'button')
  const restaurantCall = restaurantCalls[scope]
  const clock = helsinkiClock(now)
  const { meal, open, extra } = mealForNow(times, date, clock, t)
  const tomorrow = hybrid && !meal ? nextOpening(source, date, t) : undefined
  const schedule = (
    <div className="dining-list">
      {times.map((i) => (
        <Action className="dining-line" key={i.id} target={expanded ? '' : i.target}>
          <Icon name={i.icon} size={20} />
          <span className="meal-label">
            {t(i.title)}
            {hybrid && meal === i && <MealStatus open={open} />}
          </span>
          <b>{t(timeOnDay(i, date))}</b>
          {!expanded && i.target && <Icon name="ChevronRight" size={17} />}
        </Action>
      ))}
    </div>
  )
  return (
    <section className="book-dining">
      {expanded && (
        <>
          <h2>{t(s.title)}</h2>
          <p>{t(s.body)}</p>
        </>
      )}
      <div className="dining-panel">
        <div className="dining-head">
          {expanded ? <h3>{u('today')}</h3> : <h2>{u('today')}</h2>}
          <span>
            {style === 'glass' && <Icon name="CalendarDays" size={18} />}
            {day}
          </span>
        </div>
        {notices.map((i) => (
          <Notice key={i.id} item={i} />
        ))}
        {expanded ? (
          <>
            {tomorrow && (
              <p className="next-opening">
                <HoursRow label={t(tomorrow.meal.title) + ' ' + t(tomorrowLabel)} value={tomorrow.time} />
              </p>
            )}
            {schedule}
          </>
        ) : (
          <>
            {times.length > 0 && <MealPreview meal={meal} source={source} tomorrow={tomorrow} open={open} />}
            <DayAgenda
              plan={dayPlan(c, date, t)}
              clock={clock}
              source={source}
              schedule={times.length ? schedule : null}
              buttons={buttons}
              extra={extra && { ...extra, later: !open }}
              defaultOpen={!meal && !tomorrow}
            />
          </>
        )}
      </div>
      {expanded && hybrid && <Buttons items={buttons} />}
      {expanded && <WeeklyDining times={times} dayFormat={dayFormat} />}
      {expanded && restaurantCall && (
        <Action className="dining-help" target={restaurantCall}>
          <Icon name="Phone" size={18} />
          {t({
            fi: 'Kysy ruokailusta ravintolasta',
            en: 'Ask the restaurant about meals',
            sv: 'Fråga restaurangen om måltider',
          })}
        </Action>
      )}
    </section>
  )
}

function WeeklyDining({ times, dayFormat }) {
  const { date, lang, t, u, design } = useGuide()
  const week = weekFrom(date, lang)
  const hybrid = design === 'hybrid'
  const Panel = hybrid ? 'details' : 'div'
  const Heading = hybrid ? 'summary' : 'h3'
  return (
    <Panel className="week-panel">
      <Heading>
        <span>
          {u('week')}
          <small>{weekRange(week, lang)}</small>
          {hybrid && times.some((row) => row.exceptions?.[date]) && <ExceptionLabel today />}
        </span>
        {hybrid && <Icon name="ChevronDown" size={18} />}
      </Heading>
      <div className="week-schedule">
        {times.map((row) => (
          <div key={row.id} className="week-meal">
            <b>{t(row.title)}</b>
            <WeekPeriods row={row} week={week} dayFormat={dayFormat} t={t} />
          </div>
        ))}
      </div>
    </Panel>
  )
}

// Parse only a recognized date prefix. Leave staff-written prose intact.
function eventDate(body, lang) {
  const compact = body.match(/^(\d+(?:–\d+)?) ([a-zåäö]+)\.? (\d{4}) · /i)
  if (compact) return { prefix: compact[0], days: compact[1], month: compact[2], year: compact[3] }
  const numeric = body.match(/^(\d+)\.(?:–(\d+)\.)?(\d{1,2})\.(\d{4}) · /)
  if (!numeric || +numeric[3] < 1 || +numeric[3] > 12) return
  const [, start, end, month, year] = numeric
  return {
    prefix: numeric[0],
    days: end ? start + '–' + end : start,
    month: new Intl.DateTimeFormat(guestLocale(lang), { month: 'short', timeZone: 'UTC' })
      .format(new Date(Date.UTC(+year, +month - 1, 1)))
      .replace(/\.$/, ''),
    year,
  }
}

function GlassCaption({ children }) {
  return <div className="glass-caption">{children}</div>
}

function Story({ item, image, event, weekOpen, setWeek }) {
  const { t, u, design, lang, scope, date: today, style } = useGuide()
  const Caption = style === 'glass' && image ? GlassCaption : React.Fragment
  const { link, badge: languageBadge } = guestLink(item.target, lang)
  const daily = item.times?.length ? t(timeOnDay(item, today)) : ''
  const hybridEvent = event && design === 'hybrid'
  const gymCopy = item.id === 'gym' && lang === 'fi' && daily && finnishGyms[scope]
  const body = gymCopy && t(item.body) === gymCopy.original ? gymCopy.caption : t(item.body)
  // Two venue paragraphs, each with a heading and an access note. Ordinary
  // staff-authored prose still renders as a single description.
  const gyms =
    scope === 'pajulahti' && item.id === 'gym' && body.match(/^([^\n]+)\n([^\n]+)\n\n([^\n]+)\n([^\n]+)$/)
  const hours = gyms
    ? daily.replace(
        / · (?:Combat Arena, room key required|Kamppailuareena, (?:ta med rumsnyckeln|huonekortilla))$/,
        '',
      )
    : daily
  const time = hours && (
    <span className="activity-time">
      <Icon name="Clock" size={16} />
      <HoursRow label={u('today')} value={hours} />
    </span>
  )
  const weekly = setWeek && hasActivityWeek(item, t) && (
    <ActivityWeek item={item} open={weekOpen} setWeek={setWeek} />
  )
  const date = hybridEvent && eventDate(body, lang)
  const badge = date && (
    <span className="story-icon event-date" aria-hidden="true">
      <strong>{date.days}</strong>
      {date.month} {date.year}
    </span>
  )
  return (
    <article
      data-card={item.id}
      className={
        'story' +
        (image ? ' scenic' : '') +
        (item.icon === 'AlertCircle' && (!image || style === 'glass') ? ' notice' : '')
      }
    >
      {image ? (
        <Photo image={image} alt="">
          {badge}
          {item.backdrop && (
            <span className="story-symbol">
              <Icon name={item.icon} size={44} strokeWidth={1.6} />
            </span>
          )}
        </Photo>
      ) : (
        badge
      )}
      {!date && !(image && item.backdrop) && (
        <span className="story-icon">
          <Icon name={item.icon} size={25} />
        </span>
      )}
      <Caption>
        <h3>{t(item.title)}</h3>
        {gyms ? (
          <dl className="gym-access">
            <dt>{gyms[1]}</dt>
            <dd>
              {time}
              {gyms[2]}
              {weekly}
            </dd>
            <dt>{gyms[3]}</dt>
            <dd>{gyms[4]}</dd>
          </dl>
        ) : (
          <>
            {time}
            {weekly}
          </>
        )}
        {!gyms && body && !date && <ActivityDescription item={item} body={body} weekly={!!weekly} />}
        {date && (
          <p>
            <span className="sr-only">{date.prefix}</span>
            {body.slice(date.prefix.length)}
          </p>
        )}
        {item.target && (
          <Action className="story-link" {...link}>
            {t(item.cta) || u('more')}
            {gyms && <span className="sr-only"> · {gyms[3]}</span>}
            {hybridEvent && <span className="sr-only"> · {t(item.title)}</span>}
            {languageBadge}
            <Icon size={16} name={item.target.startsWith('http') ? 'ArrowUpRight' : 'ArrowRight'} />
          </Action>
        )}
      </Caption>
    </article>
  )
}

function StoryList({ section, items, images, close, select }) {
  const { date, lang, t, u } = useGuide()
  const dialog = useRef(null)
  const events = section.id === 'events'
  useLayoutEffect(() => {
    const sheet = dialog.current
    sheet.showModal()
    // Back can change the home page topic without unmounting its carousels.
    window.addEventListener('popstate', close)
    return () => {
      window.removeEventListener('popstate', close)
      sheet.close()
    }
  }, [close])
  return (
    <dialog
      className={events ? 'story-list event-list' : 'story-list'}
      ref={dialog}
      aria-label={t(section.title)}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <header>
        <h2>{t(section.title)}</h2>
        <button type="button" className="circle" aria-label={u('close')} onClick={close}>
          <Icon name="X" />
        </button>
      </header>
      <ul>
        {items.map((item, index) => {
          const image = images.get(item.id)
          const body = t(item.body)
          const badge = events && eventDate(body, lang)
          const { answer, hours } = events
            ? { answer: body.slice(badge?.prefix.length || 0) }
            : cardAnswer(item, date, t)
          const external = events && item.target?.startsWith('http')
          const destination = guestLink(item.target, lang)
          const content = (
            <>
              {badge ? (
                <span className="event-date" aria-hidden="true">
                  <strong>{badge.days}</strong>
                  {badge.month} {badge.year}
                </span>
              ) : !events && image && !item.backdrop ? (
                <Photo image={image} alt="" />
              ) : (
                <span className="list-icon">
                  <Icon name={item.icon || 'CalendarDays'} />
                </span>
              )}
              <span>
                <b>{t(item.title)}</b>
                {badge && <span className="sr-only">{badge.prefix}</span>}
                {answer && <small>{hours ? <HoursRow {...hours} /> : answer}</small>}
              </span>
              <span className="list-direction">
                {external && destination.badge}
                <Icon name={external ? 'ArrowUpRight' : 'ChevronRight'} size={18} />
              </span>
            </>
          )
          return (
            <li key={item.id}>
              {external ? (
                <Action {...destination.link}>{content}</Action>
              ) : (
                <button type="button" onClick={() => select(index)}>
                  {content}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </dialog>
  )
}

export function Stories({ s, selectedCard }) {
  const { t, u, date, lang, scope, c, design, style } = useGuide()
  const items = onDate(s.items, date)
  const images = storyPhotos(scope, c, s, items, style)
  const rail = useRef(null)
  const [listOpen, setListOpen] = useState(false)
  const [week, setWeek] = useState(null)
  const closeList = useCallback(() => setListOpen(false), [])
  const [index, setIndex] = useState(0)
  const current = useRef(0)
  const cardIndex = items.findIndex((i) => i.id === selectedCard)
  const slider = items.length > 1 && s.layout === 'carousel'
  const hasList = slider && (s.id === 'activities' || s.id === 'events')
  // Keep the disclosure on language and style changes, but never let a
  // previous slide's expanded week dictate the height of the next card.
  useLayoutEffect(() => {
    setWeek(null)
  }, [index])
  function selectCard(i) {
    setListOpen(false)
    move(i, 'instant')
    rail.current.closest('.stories').scrollIntoView({ block: 'start' })
    requestAnimationFrame(() => rail.current?.focus({ preventScroll: true }))
  }
  function position(i) {
    const track = rail.current
    return track.children[i].offsetLeft - track.children[0].offsetLeft
  }
  function move(i, behavior = 'smooth') {
    const track = rail.current
    const to = (i + items.length) % items.length
    if (!track?.children[to]) return
    track.scrollTo({
      left: position(to),
      behavior:
        Math.abs(to - current.current) > 1 || matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : behavior,
    })
  }
  useLayoutEffect(() => {
    current.current = cardIndex >= 0 ? cardIndex : slider ? Math.min(items.length - 1, current.current) : 0
    setIndex(current.current)
  }, [slider, items.length, cardIndex])
  // A fresh scroll container cancels any in-flight touch momentum. Keep the
  // chosen card in the parent and line it up before the first translated frame.
  useLayoutEffect(() => {
    const track = rail.current
    if (!slider) return
    let width = track.clientWidth
    move(current.current, 'instant')
    const observer = new ResizeObserver(() => {
      if (width === track.clientWidth) return
      width = track.clientWidth
      move(current.current, 'instant')
    })
    observer.observe(track)
    return () => observer.disconnect()
  }, [slider, items.length, cardIndex, lang])
  function sync() {
    const el = rail.current
    if (!el?.children[1]) return
    const nearest = Math.min(items.length - 1, Math.max(0, Math.round(el.scrollLeft / position(1))))
    current.current = nearest
    setIndex(nearest)
  }
  if (!items.length) return null
  return (
    <section className={'stories ' + s.layout + (slider ? ' sliding' : '')} aria-label={t(s.title)}>
      <div className={'stories-title' + (hasList ? ' with-list' : '')}>
        <h2>{t(s.title)}</h2>
        {hasList && (
          <button
            type="button"
            className="show-stories"
            aria-haspopup="dialog"
            onClick={() => setListOpen(true)}
          >
            <Icon name="List" size={18} />
            {t({ fi: 'Näytä kaikki', en: 'Show all', sv: 'Visa alla' })}
            <span className="sr-only"> · {t(s.title)}</span>
          </button>
        )}
        {slider && (
          <button aria-label={u('previousCard') + ' · ' + t(s.title)} onClick={() => move(index - 1)}>
            <Icon name="ChevronLeft" />
          </button>
        )}
        {slider && design === 'hybrid' && (
          <span className="story-count" aria-live="polite" aria-atomic="true">
            {index + 1} / {items.length}
          </span>
        )}
        {slider && (
          <button aria-label={u('nextCard') + ' · ' + t(s.title)} onClick={() => move(index + 1)}>
            <Icon name="ChevronRight" />
          </button>
        )}
      </div>
      {hasList && listOpen && (
        <StoryList section={s} items={items} images={images} close={closeList} select={selectCard} />
      )}
      {t(s.body) && <p>{t(s.body)}</p>}
      {slider && (
        <div className="story-dots">
          {items.map((i, n) => (
            <button
              type="button"
              key={i.id}
              onClick={() => move(n)}
              data-slide={i.id}
              aria-label={t(i.title)}
              aria-current={index === n ? 'true' : undefined}
            />
          ))}
        </div>
      )}
      <div
        className="story-rail"
        key={lang}
        ref={rail}
        onScroll={slider ? sync : undefined}
        tabIndex={slider ? 0 : undefined}
        onKeyDown={(e) => {
          if (slider && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
            e.preventDefault()
            move(index + (e.key === 'ArrowRight' ? 1 : -1))
          }
        }}
      >
        {items.map((i) => (
          <Story
            key={i.id}
            item={i}
            image={images.get(i.id)}
            event={s.id === 'events'}
            weekOpen={week === i.id}
            setWeek={s.id === 'activities' ? setWeek : null}
          />
        ))}
      </div>
    </section>
  )
}

export function Guestbook({ page, Section, topic, programme, children, hasOffers }) {
  const { date, t } = useGuide()
  const stay = page.sections[0]?.layout === 'stay' ? page.sections[0] : null
  const [sectionId, cardId] = topic.split('/')
  const savedSlides = history.state?.position?.slides
  return (
    <>
      <Welcome page={page} stay={stay} programme={programme} />
      <div className="book-grid wrap">
        {children}
        {page.sections.map((s) => {
          if (s === stay) return null
          if (['carousel', 'features'].includes(s.layout) && !onDate(s.items, date).length) return null
          return (
            <div className={'book-slot layout-' + s.layout} key={s.id} id={'topic-' + s.id} tabIndex="-1">
              {s.id === 'club' && hasOffers && import.meta.env.MODE !== 'phone' && (
                <Action className="secondary" target="topic:coupons">
                  <Icon name="Ticket" size={18} />
                  {t({ fi: 'Klubi ja kupongit', en: 'Klubi and coupons', sv: 'Klubben och kuponger' })}
                </Action>
              )}
              <Section
                s={s}
                selectedCard={savedSlides?.['topic-' + s.id] || (sectionId === s.id ? cardId : undefined)}
              />
            </div>
          )
        })}
      </div>
      {t(page.body) && <p className="sign-off wrap">{t(page.body)}</p>}
    </>
  )
}
