import React, { useLayoutEffect, useRef, useState } from 'react'
import { Action, Photo, Icon, useGuide } from './common'
import { guestLocale, onDate, timeOnDay, weekFrom } from './guestDay'
import { storyPhotos } from './storyPhotos'
import './guestbook.css'

function Backdrop({ id, priority = false }) {
  const { photo } = useGuide()
  const img = photo(id)
  return img ? <Photo image={img} priority={priority} alt="" /> : null
}
function Buttons({ items, shortcuts = false }) {
  const { t, u } = useGuide()
  if (!items.length) return null
  return (
    <div className={shortcuts ? 'shortcuts' : 'book-buttons'}>
      {items.map((i) => (
        <Action
          key={i.id}
          target={i.target}
          aria-label={t(i.title)}
          aria-description={t(i.body) || undefined}
        >
          <span>
            <Icon name={i.icon} size={shortcuts ? 28 : 21} strokeWidth={1.65} />
          </span>
          {shortcuts && i.target === 'page:map' && t(i.title) === 'Avaa kartta' ? u('map') : t(i.title)}
        </Action>
      ))}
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

function Welcome({ page, stay }) {
  const { c, t, u, date, design, openSelector } = useGuide()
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
      title: { sv: 'Evenemang' },
    })
  }
  if (design === 'hybrid' && info && c.pages.some((p) => p.id === 'oma-klubi')) {
    info.buttons.push({ id: 'club', icon: 'Star', target: 'page:oma-klubi', title: { sv: 'Oma Klubi' } })
  }
  const title = t(page.title)
  const greeting = title.match(
    /^(Tervetuloa|Welcome to|Välkommen till) (Pajulahteen|Pajulahti|Kisakallioon|Kisakallio)$/i,
  )
  const heading = greeting ? t(c.name) : title
  return (
    <>
      <div className="welcome">
        <Backdrop id={page.photo || c.hero} priority />
        <div className="welcome-inner wrap">
          <div className="welcome-copy">
            <h1 className="sr-only">{title}</h1>
            {greeting && (
              <span className="greeting" aria-hidden="true">
                {greeting[1]}
              </span>
            )}
            <button
              className="campus-title"
              onClick={openSelector}
              aria-label={u('switch') + ' · ' + t(c.name)}
            >
              <span>{heading}</span>
              <Icon name="ChevronDown" size={24} strokeWidth={2.25} />
            </button>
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
function mealForNow(times, date, now, t) {
  const clock = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Helsinki',
    hour: '2-digit',
    minute: '2-digit',
  }).format(now)
  const available = []
  for (const row of times) {
    const range = t(timeOnDay(row, date)).match(/^(\d{1,2})[.:](\d{2})\s*[–-]\s*(\d{1,2})[.:](\d{2})$/)
    if (!range) continue
    const [, fromHour, fromMinute, toHour, toMinute] = range
    if (clock < toHour.padStart(2, '0') + ':' + toMinute) {
      available.push({ meal: row, open: clock >= fromHour.padStart(2, '0') + ':' + fromMinute })
    }
  }
  return available.find(({ meal }) => meal.id !== 'cafe') || available[0] || {}
}

function nextOpening(source, date, t) {
  const tomorrow = new Date(date + 'T12:00Z')
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const day = tomorrow.toISOString().slice(0, 10)
  const openings = onDate(source.items, day).flatMap((meal) => {
    if (!meal.times?.length) return []
    const time = t(timeOnDay(meal, day))
    return /^\d{2}\.\d{2}–/.test(time) ? [{ meal, time: time.slice(0, 5) }] : []
  })
  return openings.sort((a, b) => a.time.localeCompare(b.time))[0]
}

function MealPreview({ meal, source, tomorrow, open }) {
  const { t, c, date, photo, lang } = useGuide()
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
          {tomorrow ? t(tomorrow.meal.title) + ' i morgon' : t(meal?.title || source.title)}
          {lang === 'sv' && meal && (
            <em className={'meal-status' + (open ? ' is-open' : '')}>{open ? 'Öppet nu' : 'Nästa'}</em>
          )}
        </b>
        <span>{t(source.body)}</span>
      </span>
      {meal && <strong>{t(timeOnDay(meal, date))}</strong>}
      {tomorrow && <strong>Öppnar kl. {tomorrow.time}</strong>}
      {target && <Icon name="ChevronRight" size={19} />}
    </Action>
  )
}

export function Dining({ s }) {
  const { date, now, lang, t, c, u } = useGuide()
  const expanded = s.layout === 'schedule'
  const source = expanded
    ? c.pages.find((p) => p.id === 'home')?.sections.find((i) => i.layout === 'today')
    : s
  if (!source) return null
  const items = onDate(source.items, date)
  const times = items.filter((i) => i.format !== 'button' && i.times?.length)
  const notices = items.filter((i) => !i.times?.length && i.format !== 'button')
  const hybrid = lang === 'sv'
  const day = new Intl.DateTimeFormat(guestLocale(lang), {
    weekday: 'short',
    day: 'numeric',
    month: lang === 'fi' ? 'numeric' : 'short',
    timeZone: 'UTC',
  }).format(new Date(date + 'T12:00Z'))
  const buttons = items.filter((i) => i.format === 'button')
  const week = weekFrom(date, lang)
  const { meal, open } = mealForNow(times, date, now, t)
  const tomorrow = hybrid && !meal ? nextOpening(source, date, t) : undefined
  const WeekPanel = hybrid ? 'details' : 'div'
  const schedule = (
    <div className="dining-list">
      {times.map((i) => (
        <Action className="dining-line" key={i.id} target={expanded ? '' : i.target}>
          <Icon name={i.icon} size={19} />
          <span>{t(i.title)}</span>
          {hybrid && meal === i && <em className="meal-status">{open ? 'Öppet nu' : 'Nästa'}</em>}
          <b>{t(timeOnDay(i, date))}</b>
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
          <span>{day}</span>
        </div>
        {notices.map((i) => (
          <Action className="meal-note" key={i.id} target={i.target}>
            <Icon name={i.icon} />
            <span>
              <b>{t(i.title)}</b> {t(i.body)}
            </span>
          </Action>
        ))}
        {expanded ? (
          <>
            {tomorrow && (
              <p className="next-opening">
                {t(tomorrow.meal.title)} i morgon kl. {tomorrow.time}
              </p>
            )}
            {schedule}
          </>
        ) : (
          <>
            {times.length > 0 && <MealPreview meal={meal} source={source} tomorrow={tomorrow} open={open} />}
            <div className="dining-actions">
              {times.length > 0 && (
                <details open={!meal && !tomorrow}>
                  <summary>
                    {t(source.title)}
                    <Icon name="ChevronDown" size={16} />
                  </summary>
                  {schedule}
                </details>
              )}
              <Buttons items={buttons} />
            </div>
          </>
        )}
      </div>
      {expanded && hybrid && <Buttons items={buttons} />}
      {expanded && (
        <WeekPanel className="week-panel">
          {hybrid ? (
            <summary>
              {u('week')}
              <Icon name="ChevronDown" size={18} />
            </summary>
          ) : (
            <h3>{u('week')}</h3>
          )}
          {times.map((i) => {
            const groups = []
            for (const d of week) {
              const value = t(timeOnDay(i, d.date))
              const last = groups.at(-1)
              if (last?.value === value) last.last = d.label
              else groups.push({ first: d.label, value })
            }
            return (
              <div key={i.id}>
                <b>{t(i.title)}</b>
                <div>
                  {groups.map((g) => (
                    <span key={g.first}>
                      {g.first}
                      {g.last ? '–' + g.last : ''} <strong>{g.value}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )
          })}
        </WeekPanel>
      )}
    </section>
  )
}

function Story({ item, image, event }) {
  const { t, u, design } = useGuide()
  const hybridEvent = event && design === 'hybrid'
  const body = t(item.body)
  const date = hybridEvent && body.match(/^(\d+(?:–\d+)?) ([a-zåäö]+)\.? (\d{4}) · /i)
  const badge = date && (
    <span className="story-icon event-date" aria-hidden="true">
      <strong>{date[1]}</strong>
      {date[2]} {date[3]}
    </span>
  )
  return (
    <article
      data-card={item.id}
      className={'story' + (image ? ' scenic' : item.icon === 'AlertCircle' ? ' notice' : '')}
    >
      {image ? (
        <Photo image={image} alt="">
          {badge}
        </Photo>
      ) : (
        badge
      )}
      {!date && (
        <span className="story-icon">
          <Icon name={item.icon} size={25} />
        </span>
      )}
      <h3>{t(item.title)}</h3>
      {body && (
        <p>
          {date ? (
            <>
              <span className="sr-only">{date[0]}</span>
              {body.slice(date[0].length)}
            </>
          ) : (
            body
          )}
        </p>
      )}
      {item.target && (
        <Action className="story-link" target={item.target}>
          {t(item.cta) || u('more')}
          {hybridEvent && <span className="sr-only"> · {t(item.title)}</span>}
          {hybridEvent && item.target.includes('/fi/') && (
            <>
              <span className="link-language" aria-hidden="true">
                FI
              </span>
              <span className="sr-only">på finska</span>
            </>
          )}
          <Icon size={16} name={item.target.startsWith('http') ? 'ArrowUpRight' : 'ArrowRight'} />
        </Action>
      )}
    </article>
  )
}
export function Stories({ s, selectedCard }) {
  const { t, u, date, lang, scope, c } = useGuide()
  const items = onDate(s.items, date)
  const images = storyPhotos(scope, c, s, items)
  const rail = useRef(null)
  const [index, setIndex] = useState(0)
  const current = useRef(0)
  const cardIndex = items.findIndex((i) => i.id === selectedCard)
  const slider = items.length > 1 && s.layout === 'carousel'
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
      <div className="stories-title">
        {slider && (
          <button aria-label={u('previousCard') + ' · ' + t(s.title)} onClick={() => move(index - 1)}>
            <Icon name="ChevronLeft" />
          </button>
        )}
        <h2>{t(s.title)}</h2>
        {slider && lang === 'sv' && (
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
          <Story key={i.id} item={i} image={images.get(i.id)} event={s.id === 'events'} />
        ))}
      </div>
    </section>
  )
}

export function Guestbook({ page, Section, topic }) {
  const { date, t } = useGuide()
  const stay = page.sections[0]?.layout === 'stay' ? page.sections[0] : null
  const [sectionId, cardId] = topic.split('/')
  const savedSlides = history.state?.position?.slides
  return (
    <>
      <Welcome page={page} stay={stay} />
      <div className="book-grid wrap">
        {page.sections.map((s) => {
          if (s === stay) return null
          if (['carousel', 'features'].includes(s.layout) && !onDate(s.items, date).length) return null
          return (
            <div className={'book-slot layout-' + s.layout} key={s.id} id={'topic-' + s.id} tabIndex="-1">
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
