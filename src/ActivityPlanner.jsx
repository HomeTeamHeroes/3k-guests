import React, { useLayoutEffect, useRef, useState } from 'react'
import { Icon, Photo, request, useGuide } from './common'
import { guestLocale } from './guestDay'
import { endTime, issueFor } from '../activityPlan.js'
import { exportCalendar } from './activityCalendar'
import './activityPlanner.css'

const shift = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
const languages = (lang) => (fi, en, sv) => ({ fi, en, sv })[lang]
const range = (time, activity) => time + '–' + endTime(time, activity.duration)

export default function ActivityPlanner({ programme, onSave, refresh }) {
  const { lang, photo } = useGuide()
  const l = languages(lang)
  const [open, setOpen] = useState(false)
  const { activities, entries } = programme.planner
  const images = [...new Set(activities.map((a) => photo(a.photo)).filter(Boolean))].slice(0, 3)
  return (
    <>
      <button className="book-slot planner-launch" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="planner-emblem">
          <Icon name="CalendarDays" size={25} />
        </span>
        <span>
          <strong>{l('Suunnittele päiväsi', 'Plan your day', 'Planera din dag')}</strong>
          <small>
            {entries.length
              ? l('Omassa suunnitelmassa', 'In my plan', 'I min plan') + ' · ' + entries.length
              : l('Valitse omat aktiviteetit', 'Choose your activities', 'Välj dina aktiviteter')}
          </small>
        </span>
        <span className="planner-images">
          {images.map((i) => (
            <Photo key={i.id} image={i} alt="" />
          ))}
        </span>
        <Icon name="ChevronRight" />
      </button>
      {open && <Planner {...{ programme, onSave, refresh }} close={() => setOpen(false)} />}
    </>
  )
}

function Planner({ programme: p, onSave, refresh, close }) {
  const { lang, t, photo, date, scope } = useGuide()
  const l = languages(lang)
  const { activities, entries, version } = p.planner
  const dialog = useRef(null)
  const list = useRef(null)
  const [day, changeDay] = useState(date >= p.checkIn && date <= p.checkOut ? date : p.checkIn)
  const [agenda, showAgenda] = useState(false)
  const [query, search] = useState('')
  const [editing, edit] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, notify] = useState('')
  const [error, report] = useState('')
  const locale = guestLocale(lang)
  const format = (day, options) =>
    new Date(day + 'T12:00Z').toLocaleDateString(locale, { timeZone: 'UTC', ...options })
  const longDay = (day) => format(day, { weekday: 'long', month: 'short', day: 'numeric' })
  const length = (Date.parse(p.checkOut) - Date.parse(p.checkIn)) / 86400000 + 1
  const days = Array.from({ length: Math.min(length, 14) }, (_, i) => shift(p.checkIn, i))
  const selectedToday = new Map(entries.filter((e) => e.day === day).map((e) => [e.id, e]))
  const current = editing?.item
  const name = l('Oma suunnitelma', 'My plan', 'Min plan')
  const browse = l('Aktiviteetit', 'Activities', 'Aktiviteter')
  const closeLabel = l('Sulje', 'Close', 'Stäng')
  const back = l('Takaisin', 'Back', 'Tillbaka')
  const before = useRef(0)
  useLayoutEffect(() => {
    const node = dialog.current
    node.showModal()
    return () => node.close()
  }, [])
  useLayoutEffect(() => {
    if (editing) return
    const rail = dialog.current.querySelector('.plan-days')
    const selected = rail?.querySelector('[aria-pressed=true]')
    if (selected) rail.scrollLeft = selected.offsetLeft - (rail.clientWidth - selected.offsetWidth) / 2
    list.current.scrollTop = before.current
  }, [agenda, day, !!editing])
  function switchView(show, selected = day) {
    before.current = 0
    notify('')
    report('')
    search('')
    edit(null)
    changeDay(selected)
    showAgenda(show)
  }
  function details(item, row) {
    before.current = list.current.scrollTop
    report('')
    notify('')
    edit({ item, original: row, day: row?.day || day, time: row?.time || item.time, version })
  }
  function leave() {
    report('')
    if (editing) edit(null)
    else close()
  }
  const descriptions = {
    duplicate: l(
      'Tämä aktiviteetti on jo päivän suunnitelmassa.',
      'Already in your plan for this day.',
      'Aktiviteten finns redan i dagens plan.',
    ),
    midnight: l(
      'Valitse aika, jolloin aktiviteetti päättyy viimeistään keskiyöllä.',
      'Choose a start time that ends by midnight.',
      'Välj en tid så att aktiviteten slutar senast vid midnatt.',
    ),
    overlap: l(
      'Ajankohta on päällekkäinen toisen valintasi kanssa.',
      'This overlaps another activity in your plan.',
      'Tiden överlappar en annan aktivitet i din plan.',
    ),
    unavailable: l(
      'Valitse vierailuusi kuuluva päivä ja aika.',
      'Choose a valid day and time during your stay.',
      'Välj en giltig tid under vistelsen.',
    ),
  }
  const other = entries.filter(
    (e) => !editing?.original || e.id !== editing.original.id || e.day !== editing.original.day,
  )
  const issue =
    editing &&
    (!editing.time || !editing.day
      ? 'unavailable'
      : issueFor({ id: current.id, day: editing.day, time: editing.time }, other, activities, p))

  async function save(item, remove = false) {
    if (saving) return
    const row = { id: item.id, day: editing?.day || day, time: editing?.time || item.time }
    if (!remove && issueFor(row, other, activities, p)) {
      if (!editing) details(item)
      return
    }
    setSaving(true)
    report('')
    notify('')
    try {
      const updated = await request('visit/' + scope + '/plan', {
        entries: remove ? other : [...other, row],
        version: editing?.version || version,
      })
      onSave(updated)
      if (!remove && !agenda) changeDay(row.day)
      edit(null)
      notify(
        t(item.title) +
          ' · ' +
          (remove ? l('Poistettu', 'Removed', 'Borttagen') : l('Tallennettu', 'Saved', 'Sparad')),
      )
    } catch (e) {
      if (['changed', 'unavailable'].includes(e.message)) {
        edit(null)
        refresh()
        report(
          l(
            'Ohjelma muuttui. Tarkista valintasi uudelleen.',
            'The programme changed. Please review your plan.',
            'Programmet ändrades. Kontrollera din plan.',
          ),
        )
      } else
        report(
          l(
            'Tallennus epäonnistui. Yritä uudelleen.',
            'Could not save. Try again.',
            'Kunde inte spara. Försök igen.',
          ),
        )
    } finally {
      setSaving(false)
    }
  }
  const choices = activities
    .filter(
      (a) =>
        (!a.date || a.date === day) &&
        (t(a.title) + ' ' + t(a.detail))
          .toLocaleLowerCase(locale)
          .includes(query.trim().toLocaleLowerCase(locale)),
    )
    .map((item) => ({ ...item, time: selectedToday.get(item.id)?.time || item.time }))
    .sort((a, b) => a.time.localeCompare(b.time))
  const periods = [
    ['Sun', l('Aamupäivä', 'Morning', 'Förmiddag'), '00:00', '12:00'],
    ['CloudSun', l('Iltapäivä', 'Afternoon', 'Eftermiddag'), '12:00', '18:00'],
    ['Moon', l('Ilta', 'Evening', 'Kväll'), '18:00', '24:00'],
  ]
  function card(item, row) {
    const image = photo(item.photo)
    const title = t(item.title)
    const action = row ? l('Muokkaa', 'Edit', 'Redigera') : l('Lisää', 'Add', 'Lägg till')
    return (
      <article className="plan-card" data-selected={!!row} key={item.id}>
        <button className="plan-description" onClick={() => details(item, row)} disabled={saving}>
          {image ? (
            <Photo image={image} alt="" />
          ) : (
            <span className="plan-symbol">
              <Icon name="CalendarDays" />
            </span>
          )}
          <span>
            <strong>{title}</strong>
            <small>{range(row?.time || item.time, item)}</small>
            {item.flexible && <em>{l('Vapaa aloitusaika', 'Flexible start', 'Valfri starttid')}</em>}
          </span>
        </button>
        <button
          className="plan-action"
          disabled={saving}
          aria-label={action + ' · ' + title}
          onClick={() => (row ? details(item, row) : save(item))}
        >
          <Icon name={row ? (agenda ? 'SquarePen' : 'Check') : 'Plus'} size={22} />
        </button>
      </article>
    )
  }
  return (
    <dialog
      className="activity-planner"
      ref={dialog}
      aria-labelledby="plan-heading"
      onCancel={(e) => {
        e.preventDefault()
        if (!saving) leave()
      }}
    >
      <div className="plan-shell">
        <div className="plan-head">
          {editing && (
            <button aria-label={back} onClick={leave} disabled={saving}>
              <Icon name="ArrowLeft" />
            </button>
          )}
          <div>
            <small>{p.title}</small>
            <h2 id="plan-heading">
              {editing ? t(current.title) : l('Suunnittele päiväsi', 'Plan your day', 'Planera din dag')}
            </h2>
          </div>
          <button aria-label={closeLabel} disabled={saving} onClick={close}>
            <Icon name="X" />
          </button>
        </div>
        {!editing && (
          <div className="plan-switch">
            <button aria-pressed={!agenda} onClick={() => switchView(false)}>
              {browse}
            </button>
            <button aria-pressed={agenda} onClick={() => switchView(true)}>
              {name} <span>{entries.length}</span>
            </button>
          </div>
        )}
        <div className="plan-scroll" key={editing ? 'editor' : 'list'} ref={list}>
          {editing ? (
            <div className="plan-detail">
              {photo(current.photo) && <Photo image={photo(current.photo)} alt="" />}
              {t(current.detail) && <p>{t(current.detail)}</p>}
              <div className="plan-fields">
                <label>
                  {l('Päivä', 'Day', 'Dag')}
                  <input
                    type="date"
                    min={p.checkIn}
                    max={p.checkOut}
                    disabled={!!current.date}
                    value={editing.day}
                    onChange={(e) => edit({ ...editing, day: e.target.value })}
                  />
                </label>
                <label>
                  {l('Aloitusaika', 'Start time', 'Starttid')}
                  <input
                    type="time"
                    value={editing.time}
                    disabled={!current.flexible}
                    onChange={(e) => edit({ ...editing, time: e.target.value })}
                  />
                </label>
              </div>
              <small>
                <Icon name="Clock" size={17} />
                {current.duration} min · {l('Suomen aika', 'Helsinki time', 'Finsk tid')}
              </small>
              {issue && <p role="alert">{descriptions[issue]}</p>}
              {current.url && (
                <a target="_blank" rel="noreferrer" href={current.url}>
                  {l('Lisätiedot', 'Activity details', 'Mer information')}{' '}
                  <Icon name="ArrowUpRight" size={17} />
                </a>
              )}
              {editing.original && (
                <button className="plan-remove" disabled={saving} onClick={() => save(current, true)}>
                  <Icon name="Trash2" size={18} />
                  {l('Poista suunnitelmasta', 'Remove from plan', 'Ta bort från planen')}
                </button>
              )}
            </div>
          ) : agenda ? (
            <>
              {!entries.length && (
                <div className="plan-empty">
                  <Icon name="CalendarDays" size={36} />
                  <h3>{l('Suunnitelmasi on vielä tyhjä', 'Your plan is empty', 'Din plan är tom')}</h3>
                  <button className="secondary" onClick={() => switchView(false)}>
                    {browse} <Icon name="ArrowRight" />
                  </button>
                </div>
              )}
              {[...new Set(entries.map((e) => e.day))].map((d) => (
                <section key={d} className="plan-period">
                  <h3>
                    <Icon name="CalendarDays" size={19} />
                    {longDay(d)}
                  </h3>
                  {entries
                    .filter((e) => e.day === d)
                    .map((row) =>
                      card(
                        activities.find((a) => a.id === row.id),
                        row,
                      ),
                    )}
                  <button className="plan-more" onClick={() => switchView(false, d)}>
                    <Icon name="Plus" size={18} />
                    {l('Lisää tekemistä', 'Add activities', 'Lägg till aktiviteter')}
                  </button>
                </section>
              ))}
            </>
          ) : (
            <>
              <div className="plan-date">
                <strong>{longDay(day)}</strong>
                <span>
                  {selectedToday.size} {l('valittu', 'selected', 'valda')}
                </span>
              </div>
              {length > 14 ? (
                <input
                  type="date"
                  aria-label={l('Päivä', 'Day', 'Dag')}
                  min={p.checkIn}
                  max={p.checkOut}
                  value={day}
                  onChange={(e) => {
                    if (e.target.value && e.target.validity.valid) switchView(false, e.target.value)
                  }}
                />
              ) : (
                <div className="plan-days">
                  {days.map((d) => (
                    <button
                      key={d}
                      aria-pressed={day === d}
                      aria-label={longDay(d)}
                      onClick={() => switchView(false, d)}
                    >
                      <small>{format(d, { weekday: 'short' })}</small>
                      <b>{Number(d.slice(-2))}</b>
                      <i data-active={entries.some((e) => e.day === d)} />
                    </button>
                  ))}
                </div>
              )}
              {activities.length > 8 && (
                <label className="plan-search">
                  <Icon name="Search" size={19} />
                  <input
                    type="search"
                    aria-label={l('Hae', 'Search', 'Sök')}
                    placeholder={l('Hae aktiviteetteja', 'Find activities', 'Sök aktiviteter')}
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </label>
              )}
              {!choices.length && (
                <p className="plan-empty">
                  {l(
                    'Ei aktiviteetteja. Kokeile toista päivää tai hakua.',
                    'No activities. Try another day or search.',
                    'Inga aktiviteter. Prova en annan dag eller sökning.',
                  )}
                </p>
              )}
              {periods.map(([icon, label, start, end]) => {
                const group = choices.filter((a) => a.time >= start && a.time < end)
                return group.length ? (
                  <section key={icon} className="plan-period">
                    <h3>
                      <Icon name={icon} size={19} />
                      {label}
                    </h3>
                    {group.map((a) => card(a, selectedToday.get(a.id)))}
                  </section>
                ) : null
              })}
            </>
          )}
        </div>
        <div className="plan-bottom">
          {error && <p role="alert">{error}</p>}
          <div role="status">
            {saving
              ? l('Tallennetaan…', 'Saving…', 'Sparar…')
              : message ||
                l(
                  'Oma suunnitelma ei ole varaus.',
                  'Your plan does not reserve a place.',
                  'Din plan är ingen bokning.',
                )}
          </div>
          {editing ? (
            <button className="primary" disabled={saving || !!issue} onClick={() => save(current)}>
              <Icon name="Check" />
              {editing.original
                ? l('Tallenna muutokset', 'Save changes', 'Spara ändringar')
                : l('Lisää suunnitelmaan', 'Add to plan', 'Lägg till i planen')}
            </button>
          ) : agenda ? (
            !!entries.length && (
              <button className="primary" onClick={() => exportCalendar(p.planner, t, p.title)}>
                <Icon name="CalendarDays" />
                {l('Vie kalenteriin', 'Export to calendar', 'Exportera till kalender')} (.ics)
              </button>
            )
          ) : (
            <button className="primary" disabled={saving} onClick={() => switchView(true)}>
              {l('Katso suunnitelma', 'View my plan', 'Visa min plan')} · {entries.length}{' '}
              <Icon name="ArrowRight" />
            </button>
          )}
        </div>
      </div>
    </dialog>
  )
}
