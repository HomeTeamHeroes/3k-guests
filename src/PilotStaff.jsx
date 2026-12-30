import React, { useEffect, useState } from 'react'
import { request } from './common'
import { Field } from './Editors'
import { ratings } from './surveyLabels'

export function Lookup({ a, run, clear, member }) {
  const [email, setEmail] = useState('')
  return (
    <form
      className="editor-body"
      onSubmit={(e) => {
        e.preventDefault()
        run('/lookup', member && /^\d+$/.test(email.trim()) ? { id: Number(email) } : { email })
      }}
    >
      <h2>{member ? a('Hae jäsentä', 'Find a member') : a('Hae sähköpostilla', 'Look up by email')}</h2>
      <div className="between">
        <Field
          label={
            member
              ? a('Sähköposti tai jäsennumero', 'Email or member ID')
              : a('Koko sähköpostiosoite', 'Exact email address')
          }
          type={member ? 'text' : 'email'}
          autoComplete="off"
          value={email}
          required
          onChange={(v) => {
            setEmail(v)
            clear()
          }}
        />
        <button className="primary">{a('Hae', 'Look up')}</button>
        <button
          type="button"
          onClick={() => {
            setEmail('')
            clear()
          }}
        >
          {a('Tyhjennä', 'Clear')}
        </button>
      </div>
    </form>
  )
}

export function Campaigns({ a, data, run, tab, scope }) {
  const [id, choose] = useState('')
  const current = data.campaigns.find((c) => String(c.id) === id) || data.campaigns[0]
  if (!current)
    return (
      <div className="editor-body">
        <h2>{a('Ei kampanjoita', 'No campaigns')}</h2>
      </div>
    )
  const exporting = data.role === 'export-lead'
  const { summary, statuses } = current
  const labels = {
    ready: a('Testi valmis', 'Test ready'),
    scheduled: a('Ajastettu', 'Scheduled'),
    sent: a('Lähetetty', 'Sent'),
    failed: a('Epäonnistunut', 'Failed'),
    cancelled: a('Peruttu', 'Cancelled'),
    sending: a('Lähetetään', 'Sending'),
  }
  async function download() {
    const result = await run('/export', { campaign: current.id })
    if (!result) return
    const url = URL.createObjectURL(new Blob([result.csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = scope + '-' + current.id + '-ratings.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="editor-body">
      <Field
        label={a('Kampanja', 'Campaign')}
        value={String(current.id)}
        onChange={choose}
        options={data.campaigns.map((c) => [c.id, '#' + c.id + ' · ' + (c.subject || c.mode)])}
      />
      {exporting ? (
        <>
          <h2>
            {a('Arvosanojen vienti', 'Export ratings')} · {current.count}
          </h2>
          <p>
            {a(
              'Tiedostoon tallennetaan vain valitun kampanjan arvosanat. Säilytä tiedosto suojatussa paikassa.',
              'The file contains only ratings from this campaign. Store it in an approved location.',
            )}
          </p>
          <button className="primary" disabled={!current.count} onClick={download}>
            {a('Vie vastaukset (CSV)', 'Export responses (CSV)')}
          </button>
        </>
      ) : tab === 'outbox' ? (
        <>
          <h2>
            {a('Lähtevät', 'Outbox')} · {current.code}
          </h2>
          <div className="survey-metrics">
            {Object.entries(statuses).map(([k, n]) => (
              <div key={k}>
                <span>{labels[k]}</span>
                <b>{n}</b>
              </div>
            ))}
          </div>
          <p>
            {a(
              'Vastaanotto voi avata yksittäisen testikutsun vieraan sähköpostiosoitteella.',
              'Reception can open an individual test invitation using the guest’s email address.',
            )}
          </p>
          {(statuses.scheduled || statuses.failed || statuses.ready > summary.count) && (
            <button
              className="secondary"
              onClick={() => {
                if (confirm(a('Perutaanko avoimet kutsut?', 'Cancel pending invitations?')))
                  run('/cancel/' + current.id, {}, true)
              }}
            >
              {a('Peru kutsut', 'Cancel invitations')}
            </button>
          )}
        </>
      ) : (
        <>
          <h2>
            {a('Kyselyn tulokset', 'Survey results')} · {current.code}
          </h2>
          <div className="survey-metrics">
            {[
              [a('Kutsut', 'Invitations'), summary.invited],
              [a('Vastauksia', 'Responses'), summary.count],
              [a('Vastausaste', 'Response rate'), summary.responseRate],
              ['NPS', summary.nps],
              [a('Tyytyväisiä', 'Satisfied'), summary.satisfied],
            ].map(([k, n]) => (
              <div key={k}>
                <span>{k}</span>
                <b>{n}</b>
              </div>
            ))}
          </div>
          {Object.entries(summary.scores).map(([key, v]) => (
            <p key={key}>
              {a(...ratings[key])} · {v.average} / 5 · n = {v.count}
            </p>
          ))}
        </>
      )}
    </div>
  )
}

export function Releases({ a, scope, expired }) {
  const [items, setItems] = useState([])
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  async function load(change) {
    setBusy(true)
    setError(false)
    try {
      const path = 'surveys/' + scope
      if (change) await request(path + '/release', change)
      setItems((await request(path + '/releases')).items)
    } catch (e) {
      if (e.message === 'login' || e.message === 'forbidden') return expired()
      setError(true)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    load()
  }, [scope])
  return (
    <div className="editor-body">
      <div className="between">
        <h1>{a('Ohjelmat ja kupongit', 'Programmes and coupons')}</h1>
        <button className="secondary" onClick={() => load()} disabled={busy}>
          {a('Päivitä', 'Refresh')}
        </button>
      </div>
      {error && (
        <p role="alert">{a('Päivitä ja tarkista uusin versio.', 'Refresh and review the latest version.')}</p>
      )}
      {!items.length && !busy && <p>{a('Ei julkaistavaa.', 'Nothing to review.')}</p>}
      {items.map(({ type, item, version }) => {
        const active = type === 'programme' ? item.visible : item.enabled
        const title =
          type === 'programme' ? item.title : item.title[a('fi', 'en')] || item.title.fi || item.title.en
        const label = active ? a('Piilota', 'Unpublish') : a('Julkaise', 'Publish')
        return (
          <details key={version} className="editor-body">
            <summary>
              {title} · {active ? a('Julkaistu', 'Published') : a('Luonnos', 'Draft')}
            </summary>
            {type === 'programme' ? (
              <>
                <p>
                  {item.code} · {item.url}
                </p>
                {Object.entries(item.body).map(
                  ([lang, text]) =>
                    text && (
                      <p key={lang} lang={lang}>
                        {lang.toUpperCase()} · {text}
                      </p>
                    ),
                )}
                {item.planner?.enabled &&
                  item.planner.activities.map((row) => (
                    <div key={row.id}>
                      <b>
                        {row.date} {row.time} · {row.duration} min
                      </b>
                      {Object.keys(row.title).map((lang) => (
                        <p key={lang} lang={lang}>
                          {row.title[lang]} {row.detail[lang]}
                        </p>
                      ))}
                      <p>{row.url}</p>
                    </div>
                  ))}
              </>
            ) : (
              <>
                <p>
                  {item.code} · {item.benefit} · {item.from} – {item.until}
                </p>
                <p>{[item.audience, item.event, ...item.tags].filter(Boolean).join(' · ')}</p>
                {Object.entries(item.title).map(([lang, text]) => (
                  <p key={lang} lang={lang}>
                    {text} {item.terms[lang]}
                  </p>
                ))}
              </>
            )}
            <button
              className="primary"
              disabled={busy || error}
              onClick={() => {
                if (confirm(label + ' · ' + title + '?')) load({ version, enabled: !active })
              }}
            >
              {label}
            </button>
          </details>
        )
      })}
    </div>
  )
}
