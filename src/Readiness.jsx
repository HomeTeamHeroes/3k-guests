import React, { useEffect, useState } from 'react'
import {
  ChevronRight,
  CalendarDays,
  Image,
  Languages,
  Link2,
  ListChecks,
  ScanSearch,
  Check,
  Search,
} from 'lucide-react'
import { readiness, categories } from './contentReadiness'
import { guestDate } from './guestDay'
import { describe as describeField } from './Translations'
import './readiness.css'

const icons = [Link2, CalendarDays, Image, Languages, ScanSearch, ListChecks]

export default function Readiness({ doc, report, pending, a, t, open, edit, scope, filters, setFilters }) {
  const [day, setDay] = useState(guestDate)
  useEffect(() => {
    const timer = setInterval(() => setDay(guestDate()), 60000)
    return () => clearInterval(timer)
  }, [])
  const { tasks, external } = React.useMemo(
    () =>
      readiness({
        doc,
        report,
        pending,
        today: day,
        pilot: import.meta.env.MODE === 'pilot',
      }),
    [doc, report, pending, day],
  )
  const labels = {
    links: a('Linkit ja yhteystiedot', 'Links & contacts'),
    dates: a('Ajankohtaisuus', 'Dates & hours'),
    photos: a('Kuvat', 'Photos'),
    missing: a('Puuttuvat käännökset', 'Missing translations'),
    quality: a('Laatuvaroitukset', 'Quality warnings'),
    review: a('Tarkistettavat', 'Staff review'),
  }
  const reasons = {
    email: a('Tarkista vastaanoton sähköposti', 'Check reception email'),
    phone: a('Tarkista vastaanoton puhelinnumero', 'Check reception phone'),
    badEmail: a('Virheellinen sähköpostilinkki', 'Invalid email link'),
    badPhone: a('Virheellinen puhelinlinkki', 'Invalid phone link'),
    badLink: a('Virheellinen linkki', 'Invalid link'),
    destination: a('Linkin kohde puuttuu tai on piilotettu', 'Destination missing or hidden'),
    eventLink: a('Lisää tapahtumasivun verkkolinkki', 'Add an event web page'),
    home: a('Etusivu puuttuu tai on piilotettu', 'Home page missing or hidden'),
    menu: a('Valikossa ei ole näkyviä linkkejä', 'No visible menu links'),
    expired: a('Näkyvyys päättynyt', 'Display ended'),
    past: a('Tarkista päättymispäivä', 'Review end date'),
    range: a('Tarkista päivämäärät', 'Check date order'),
    exceptions: a('Mennyt poikkeusaika', 'Past schedule exception'),
    photo: a('Oma kuva puuttuu', 'No dedicated photo'),
    brokenPhoto: a('Kuva puuttuu tai on piilotettu', 'Photo missing or hidden'),
    placeholder: a('Vaihda paikkamerkki', 'Replace placeholder'),
    translation: a('Käännös puuttuu', 'Missing copy'),
    changed: a('Suomi muuttunut', 'Finnish changed'),
    warning: a('Tarkista käännöksen laatu', 'Check translation quality'),
    assistant: a('Avustajan muutokset', 'Assistant edits'),
    profile: a('Tarkista käännösasetukset', 'Check translation settings'),
  }
  const { group = '', query = '', lang = '', page = 0 } = filters
  const update = (patch) => setFilters({ ...filters, page: 0, ...patch })
  const describe = (task) => {
    const row = task.row
    const name = row
      ? row.text.fi || row.text.en || row.text.sv
      : t(task.title) ||
        task.card ||
        task.block ||
        task.page ||
        task.place ||
        t(doc.name) ||
        a('Opas', 'Guide')
    return { name, context: row ? describeField(row, t, a) : t(task.parent) }
  }
  const results = tasks.filter(
    (x) =>
      (!group || x.group === group) &&
      (!lang || x.langs?.includes(lang)) &&
      (!query.trim() ||
        [...Object.values(describe(x)), reasons[x.reason], ...Object.values(x.row?.text || {})]
          .join(' ')
          .toLowerCase()
          .includes(query.trim().toLowerCase())),
  )
  const size = 10,
    last = Math.max(0, Math.ceil(results.length / size) - 1),
    current = Math.min(page, last)
  const reset = () => setFilters({})
  return (
    <section className="readiness">
      <div className="rd-heading">
        <div>
          <small>
            {scope === 'shared' ? a('Yhteinen sisältö', 'Shared content') : t(doc.name)} ·{' '}
            {day.split('-').reverse().join('.')}
          </small>
          <h2>{a('Sisällön tarkistus', 'Content readiness')}</h2>
        </div>
        <button className="rd-total" onClick={reset} aria-pressed={!group && !query && !lang}>
          {a('Kaikki', 'All')} · {tasks.length}
        </button>
      </div>
      <p>
        {a(
          'Valitse ryhmä ja tarkista luonnoksen tiedot ennen julkaisua.',
          'Choose a category to review the draft before publishing.',
        )}
      </p>
      <div className="rd-grid">
        {categories.map((id, i) => {
          if (scope === 'shared' && i < 3) return null
          const Symbol = icons[i],
            count = tasks.filter((x) => x.group === id).length
          return (
            <button
              key={id}
              aria-pressed={group === id}
              onClick={() => update({ group: group === id ? '' : id, lang: '', query: '' })}
            >
              <span>
                <Symbol size={20} aria-hidden="true" />
                <strong>{count}</strong>
              </span>
              {labels[id]}
            </button>
          )
        })}
      </div>
      <div className="rd-tools">
        <label>
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            aria-label={a('Hae tehtävistä', 'Search tasks')}
            placeholder={a('Hae tehtävistä', 'Search tasks')}
            value={query}
            onChange={(e) => update({ query: e.target.value })}
          />
        </label>
        <select
          aria-label={a('Kieli', 'Language')}
          value={lang}
          onChange={(e) => update({ lang: e.target.value })}
        >
          <option value="">{a('Kaikki kielet', 'All languages')}</option>
          {['fi', 'en', 'sv'].map((l) => (
            <option key={l} value={l}>
              {l.toUpperCase()}
            </option>
          ))}
        </select>
      </div>
      <div className="rd-line">
        <h3 aria-live="polite">
          {group ? labels[group] : a('Tehtävät', 'Tasks')} · {results.length}
        </h3>
        {(lang || query || group) && <button onClick={reset}>{a('Tyhjennä rajaus', 'Clear filters')}</button>}
      </div>
      {!results.length && (
        <div className="rd-empty">
          <Check size={19} />
          {tasks.length
            ? a('Ei osumia tällä rajauksella.', 'No tasks match these filters.')
            : a('Tarkistus ei löytänyt huomautettavaa.', 'No issues found by these checks.')}
        </div>
      )}
      {results.slice(current * size, (current + 1) * size).map((task, i) => {
        const { name, context } = describe(task)
        const action = edit || !!task.row || task.section === 'assistant'
        const Tag = action ? 'button' : 'div'
        return (
          <Tag className="rd-row" key={i} onClick={action ? () => open(task) : undefined}>
            <span className="rd-text">
              <span className={'rd-kind rd-' + task.group}>
                {reasons[task.reason]}{' '}
                {task.group === 'dates' ? task.detail?.split('-').reverse().join('.') : task.detail}{' '}
                {task.langs?.join(' · ').toUpperCase()}
              </span>
              <b>{name}</b>
              {(context || task.hidden) && (
                <small>
                  {task.hidden ? a('Piilotettu · ', 'Hidden · ') : ''}
                  {context}
                </small>
              )}
            </span>
            {action && <ChevronRight size={19} aria-hidden="true" />}
          </Tag>
        )
      })}
      {last > 0 && (
        <div className="rd-line">
          <button disabled={!current} onClick={() => update({ page: current - 1 })}>
            {a('Edellinen', 'Previous')}
          </button>
          {current + 1} / {last + 1}
          <button disabled={current === last} onClick={() => update({ page: current + 1 })}>
            {a('Seuraava', 'Next')}
          </button>
        </div>
      )}
      {external.length > 0 && (!group || group === 'links') && (
        <details className="rd-external">
          <summary>
            {a('Tarkista verkkolinkit', 'Verify external links')} · {external.length}
          </summary>
          <p>
            {a(
              'Avaa linkki ja varmista, että se vie oikealle sivulle.',
              'Open each link to confirm the destination is available and correct.',
            )}
          </p>
          {external.map((link, index) => (
            <div key={index} className="rd-line">
              <a target="_blank" rel="noopener noreferrer" href={link.url}>
                {describe(link).name} ↗<small>{new URL(link.url).hostname}</small>
              </a>
              {edit && <button onClick={() => open(link)}>{a('Muokkaa', 'Edit')}</button>}
            </div>
          ))}
        </details>
      )}
      <details>
        <summary>{a('Mitä tarkistetaan?', 'What gets checked?')}</summary>
        <p>
          {a(
            'Kielitarkistus kattaa myös piilotetut luonnokset. Muut tarkistukset koskevat näkyviksi merkittyjä kohteita. Kuvakortissa voi näkyä automaattinen kuva. Tarkista ulkoisten linkkien toimivuus, kuvaoikeudet ja tietojen ajantasaisuus itse.',
            'Language checks include hidden drafts. Other checks cover items marked visible. Cards can inherit a photo. Verify external website availability, image rights and factual accuracy separately.',
          )}
        </p>
      </details>
    </section>
  )
}
