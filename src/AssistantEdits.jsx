import React, { useEffect, useState } from 'react'
import { Icon, request } from './common'
import './assistantEdits.css'

// Check for a newer saved version without replacing anything the editor is typing.
export function useSnapshots(version, viewing, scope) {
  const path = 'docs/' + scope + '/snapshots'
  const [index, setIndex] = useState(null)
  const [revision, update] = useState(0)
  useEffect(() => {
    if (!version) {
      setIndex(null)
      return
    }
    let sequence = 0
    async function check() {
      const current = ++sequence
      try {
        const data = await request(path)
        if (sequence === current) setIndex(data)
      } catch {
        if (sequence === current) setIndex({ failed: true })
      }
    }
    check()
    const timer = setInterval(() => {
      if (!document.hidden) check()
    }, 20000)
    window.addEventListener('focus', check)
    return () => {
      ++sequence
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [path, version, viewing, revision])
  const pending = index?.snapshots?.filter((item) => item.status === 'pending') || []
  return { path, index, pending, revision, refresh: () => update((n) => n + 1) }
}

function time(value, lang) {
  return new Date(value).toLocaleString(lang === 'fi' ? 'fi-FI' : 'en-GB', {
    timeZone: 'Europe/Helsinki',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function fieldName({ field, date, day }, a) {
  const names = {
    title: a('Otsikko', 'Title'),
    body: a('Teksti', 'Text'),
    cta: a('Painikkeen teksti', 'Button label'),
    from: a('Näkyy alkaen', 'Show from'),
    until: a('Näkyy asti', 'Show through'),
    eventStart: a('Tapahtuma alkaa', 'Event starts'),
    times: a('Aukioloajat', 'Opening hours'),
    exceptions: a('Poikkeus', 'Date override'),
  }
  const days = {
    daily: a('Joka päivä', 'Every day'),
    mon: a('Maanantai', 'Monday'),
    tue: a('Tiistai', 'Tuesday'),
    wed: a('Keskiviikko', 'Wednesday'),
    thu: a('Torstai', 'Thursday'),
    fri: a('Perjantai', 'Friday'),
    sat: a('Lauantai', 'Saturday'),
    sun: a('Sunnuntai', 'Sunday'),
  }
  return [names[field], date || days[day]].filter(Boolean).join(' · ')
}

function Change({ change, lang, a }) {
  const location = change.trail.map(({ title, id }) => title[lang] || title.fi || title.en || id)
  const value = (text) => text || <em>{text === null ? a('Ei asetettu', 'Not set') : a('Tyhjä', 'Empty')}</em>
  return (
    <section className="draft-change">
      <p>{location.join(' › ')}</p>
      <h3>{fieldName(change, a)}</h3>
      {change.values.map((row) => {
        const suffix = row.lang ? ' · ' + row.lang.toUpperCase() : ''
        return (
          <dl key={row.lang || 'date'} className="draft-values">
            <div>
              <dt>
                {a('Ennen', 'Before')}
                {suffix}
              </dt>
              <dd lang={row.lang}>{value(row.before)}</dd>
            </div>
            <div className="draft-after">
              <dt>
                {a('Avustajan muutos', 'After')}
                {suffix}
              </dt>
              <dd lang={row.lang}>{value(row.after)}</dd>
            </div>
            {'current' in row && (
              <div className="draft-current">
                <dt>
                  {a('Nykyinen luonnos', 'Current draft')}
                  {suffix}
                </dt>
                <dd lang={row.lang}>{value(row.current)}</dd>
              </div>
            )}
          </dl>
        )
      })}
    </section>
  )
}

function Comparison({ path, id, version, dirty, undo, lang, a, labels }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let current = true
    request(path + '/' + id)
      .then((r) => {
        if (current) setData(r)
      })
      .catch(() => {
        if (current) setData({ failed: true })
      })
    return () => {
      current = false
    }
  }, [id, path])
  if (!data) return <p role="status">{a('Ladataan vertailua…', 'Loading comparison…')}</p>
  if (data.failed) return <p role="alert">{a('Vertailua ei voitu ladata.', 'Unable to load comparison.')}</p>
  const { snapshot, changes, blocked } = data
  const reasons = {
    overlap: a(
      'Samaa tietoa on muokattu myöhemmin tai kohde on poistettu. Tarkista nykyinen luonnos ennen käsin tehtäviä muutoksia.',
      'A later edit changed or removed one of these fields. Review the current draft and make any corrections manually.',
    ),
    incompatible: a(
      'Kumoaminen tekisi luonnoksesta virheellisen. Tarkista muutokset ja korjaa luonnos käsin.',
      'Undoing this batch would make the draft invalid. Review the changes and correct the draft manually.',
    ),
  }
  const warning =
    data.version !== version
      ? a('Lataa uusin luonnos ennen kumoamista.', 'Reload the latest draft before undoing.')
      : reasons[blocked] ||
        (dirty &&
          !blocked &&
          a('Tallenna omat muutoksesi ennen kumoamista.', 'Save your own changes before undoing.'))
  return (
    <>
      <div className="batch-summary">
        <div>
          <strong>{snapshot.author}</strong>
          <p>
            {time(snapshot.created, lang)} · {a('Luonnos', 'Draft')} {snapshot.version - 1} →{' '}
            {snapshot.version}
          </p>
          <p>
            {a('Muokattuja kenttiä', 'Fields changed')} · {snapshot.changeCount}
          </p>
        </div>
        <div className="batch-state">
          <strong>{labels[snapshot.status]}</strong>
          {snapshot.closedAt && (
            <p>
              {time(snapshot.closedAt, lang)} · v{snapshot.closedVersion}
            </p>
          )}
        </div>
      </div>
      {changes.map((change, i) => (
        <Change key={i} {...{ change, a, lang }} />
      ))}
      {undo && snapshot.status === 'pending' && (
        <div className="batch-actions">
          <p className={warning ? 'warn' : ''}>
            {warning ||
              a(
                'Kumoaminen palauttaa vain yllä olevat tiedot. Julkinen opas ei muutu.',
                'Undo restores only the fields above. The live guide stays unchanged.',
              )}
          </p>
          <button className="secondary" disabled={!!blocked || !!warning} onClick={() => undo(snapshot)}>
            <Icon name="RotateCcw" size={17} />
            {a('Kumoa muutokset', 'Undo changes')}
          </button>
        </div>
      )}
    </>
  )
}

export default function AssistantEdits({ feed, version, dirty, undo, lang, a }) {
  const [selected, select] = useState(null)
  const { index, refresh, revision } = feed
  const list = index?.snapshots || []
  const current = list.find((s) => s.id === selected) || feed.pending[0] || list[0]
  const labels = {
    pending: a('Luonnoksessa', 'In draft'),
    published: a('Luonnos julkaistu', 'Draft published'),
    restored: a('Luonnos korvattu', 'Draft replaced'),
    undone: a('Kumottu', 'Undone'),
  }
  return (
    <>
      <div className="between">
        <h2>{a('Avustajan muutokset', 'Assistant edits')}</h2>
        <button className="secondary" onClick={refresh}>
          <Icon name="RotateCcw" size={16} />
          {a('Päivitä', 'Refresh')}
        </button>
      </div>
      {!index ? (
        <p role="status">{a('Ladataan…', 'Loading…')}</p>
      ) : index.failed ? (
        <p role="alert">{a('Muutoksia ei voitu ladata.', 'Unable to load assistant edits.')}</p>
      ) : !current ? (
        <p>{a('Avustaja ei ole vielä muokannut tätä opasta.', 'No assistant edits yet for this guide.')}</p>
      ) : (
        <>
          {list.length > 1 && (
            <label className="field">
              {a('Vertailtava muutos', 'Edit to review')}
              <select value={current.id} onChange={(e) => select(Number(e.target.value))}>
                {list.map((s) => (
                  <option key={s.id} value={s.id}>
                    v{s.version} · {labels[s.status]} · {s.author}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Comparison
            path={feed.path}
            key={[current.id, version, index.version, revision].join('-')}
            id={current.id}
            {...{ version, dirty, undo, lang, a, labels }}
          />
        </>
      )}
    </>
  )
}
