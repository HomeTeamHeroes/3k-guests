import React, { useState } from 'react'
import { Field } from './Editors'
import { ratings } from './surveyLabels'
import { summarize, percent, resultsCsv } from './surveyStats'
import { guestDate } from './guestDay'

function download(rows, campus) {
  const url = URL.createObjectURL(new Blob([resultsCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.download = campus + '-survey-' + guestDate() + '.csv'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function Bars({ labels, values, total }) {
  return (
    <div className="survey-bars">
      {values.map((n, i) => (
        <div key={i}>
          <span>{labels[i]}</span>
          <div aria-hidden="true">
            <div style={{ width: total ? (n * 100) / total + '%' : '0' }} />
          </div>
          <b>
            {n} · {percent(n, total)}
          </b>
        </div>
      ))}
    </div>
  )
}

export default function Results({ a, campus, data, eventOptions }) {
  const [mode, changeMode] = useState(data.campaigns[0]?.mode || 'local')
  const [campaign, choose] = useState('*')
  const [code, filter] = useState('*')
  const [from, setFrom] = useState('')
  const [until, setUntil] = useState('')
  const [limit, more] = useState(10)
  const local = mode === 'local'
  const campaigns = data.campaigns.filter((c) => c.mode === mode)
  const rows = data.invitations.filter(
    (i) =>
      i.mode === mode &&
      (campaign === '*' || i.campaign === Number(campaign)) &&
      (code === '*' || i.code === code) &&
      from <= i.checkOut &&
      (!until || i.checkOut <= until),
  )
  const stats = summarize(rows)
  const { scores, responses, count } = stats
  const comments = responses.filter((i) => i.answers.comment)
  const days = Object.entries(Object.groupBy(responses, (i) => guestDate(new Date(i.responded))))
  const events = Object.entries(
    Object.groupBy(
      rows.filter((i) => i.status === 'ready' || i.status === 'sent'),
      (i) => i.code,
    ),
  )
  const total = (status) => rows.filter((i) => i.status === status).length
  const metrics = [
    [local ? a('Testikutsut', 'Test invitations') : a('Lähetetyt', 'Sent'), stats.invited],
    [a('Vastauksia', 'Responses'), count],
    [a('Vastausaste', 'Response rate'), stats.responseRate],
    [a('Keskiarvo / 5', 'Overall / 5'), scores.overall.average],
    [a('Tyytyväisiä', 'Satisfied'), stats.satisfied],
    ['NPS', stats.nps],
  ]
  return (
    <>
      <div className="editor-body">
        <div className="between">
          <h2>{a('Kyselyn tulokset', 'Survey results')}</h2>
          <button className="secondary" disabled={!count} onClick={() => download(responses, campus)}>
            {a('Vie vastaukset (CSV)', 'Export responses (CSV)')}
          </button>
        </div>
        <div className="survey-metrics" aria-live="polite">
          {metrics.map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <b>{value}</b>
            </div>
          ))}
        </div>
        <div className="survey-fields">
          <Field
            label={a('Aineisto', 'Dataset')}
            value={mode}
            onChange={(v) => {
              changeMode(v)
              choose('*')
            }}
            options={[
              ['local', a('Paikalliset testit', 'Local tests')],
              ['smtp', a('Sähköposti', 'Email')],
            ]}
          />
          <Field
            label={a('Kampanja', 'Campaign')}
            value={campaign}
            onChange={choose}
            options={[
              ['*', a('Kaikki kampanjat', 'All campaigns')],
              ...campaigns.map((c) => [c.id, '#' + c.id + ' · ' + c.subject]),
            ]}
          />
          <Field label={a('Tapahtuma', 'Event')} value={code} onChange={filter} options={eventOptions} />
        </div>
        <div className="paired">
          <Field
            label={a('Lähtö aikaisintaan', 'Check-out from')}
            type="date"
            value={from}
            onChange={setFrom}
          />
          <Field
            label={a('Lähtö viimeistään', 'Check-out through')}
            type="date"
            value={until}
            min={from}
            onChange={setUntil}
          />
        </div>
        {until && until < from && <p role="alert">{a('Tarkista aikaväli.', 'Check the date range.')}</p>}
        <p>
          {[
            [a('Ajastettu', 'Scheduled'), total('scheduled')],
            [a('Lähetetään', 'Sending'), total('sending')],
            [a('Epäonnistunut', 'Failed'), total('failed')],
            [a('Peruttu', 'Cancelled'), total('cancelled')],
          ]
            .map(([label, n]) => label + ' ' + n)
            .join(' · ')}
        </p>
        <p>
          {local
            ? a(
                'Vastausaste perustuu valmiisiin testikutsuihin.',
                'Response rate uses test invitations released to the outbox.',
              )
            : a(
                'Vastausaste perustuu SMTP-palvelimen hyväksymiin kutsuihin.',
                'Response rate uses invitations accepted by the SMTP server.',
              )}{' '}
          {a(
            'Tyytyväisiä ovat kokonaisarvosanan 4 tai 5 antaneet.',
            'Satisfied guests rated their overall experience 4 or 5.',
          )}
        </p>
      </div>
      {!count ? (
        <div className="editor-body">
          <h3>{a('Ei vastauksia valituilla rajauksilla', 'No responses match these filters')}</h3>
          <p>
            {a(
              'Tulokset päivittyvät, kun vieraat vastaavat. Valitse Päivitä nähdäksesi uudet vastaukset.',
              'Select Refresh to check for new responses.',
            )}
          </p>
        </div>
      ) : (
        <>
          <div className="editor-body">
            <h2>{a('Arvosanat', 'Ratings')}</h2>
            <p>
              {a(
                'Kaikki asteikolla 1–5 annetut arvosanat. Ohitetut kysymykset eivät vaikuta keskiarvoon.',
                'Ratings on a scale of 1–5. Skipped questions are excluded from averages.',
              )}
            </p>
            <div className="paired">
              {Object.entries(scores).map(([key, { bins, average, count }]) => (
                <div className="survey-chart" key={key}>
                  <div className="between">
                    <h3>{a(...ratings[key])}</h3>
                    {!!count && (
                      <b>
                        {average} / 5 · n = {count}
                      </b>
                    )}
                  </div>
                  {count ? (
                    <Bars labels={[5, 4, 3, 2, 1]} values={bins.toReversed()} total={count} />
                  ) : (
                    <p>{a('Ei arvioita', 'No ratings')}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="editor-body">
            <h2>Net Promoter Score · {stats.nps}</h2>
            <Bars
              labels={[
                a('Suosittelijat', 'Promoters') + ' (9–10)',
                a('Passiiviset', 'Passives') + ' (7–8)',
                a('Arvostelijat', 'Detractors') + ' (0–6)',
              ]}
              values={[stats.promoters, stats.passives, stats.detractors]}
              total={count}
            />
            <p>
              {a(
                'NPS on suosittelijoiden ja arvostelijoiden prosenttiosuuksien erotus.',
                'NPS is the percentage of promoters minus the percentage of detractors.',
              )}
            </p>
          </div>
          <div className="editor-body">
            <h2>{a('Tapahtumavertailu', 'Results by event')}</h2>
            <div
              className="survey-table"
              tabIndex={0}
              role="region"
              aria-label={a('Tapahtumavertailu', 'Results by event')}
            >
              <table>
                <thead>
                  <tr>
                    {[
                      a('Tapahtuma', 'Event'),
                      a('Kutsut', 'Invitations'),
                      a('Vastaukset', 'Responses'),
                      a('Vastausaste', 'Response rate'),
                      a('Keskiarvo', 'Overall'),
                      'NPS',
                    ].map((l) => (
                      <th key={l}>{l}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {events.map(([event, group]) => {
                    const s = summarize(group)
                    return (
                      <tr key={event}>
                        <th scope="row">{event || a('Ei koodia', 'No code')}</th>
                        <td>{s.invited}</td>
                        <td>{s.count}</td>
                        <td>{s.responseRate}</td>
                        <td>{s.scores.overall.average}</td>
                        <td>{s.nps}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className="editor-body">
            <h2>{a('Vastaukset päivittäin', 'Daily responses')} · Helsinki</h2>
            <div
              className="survey-days"
              tabIndex={0}
              role="region"
              aria-label={a('Vastaukset päivittäin', 'Daily responses')}
            >
              <Bars
                labels={days.map(([day]) => day)}
                values={days.map(([, group]) => group.length)}
                total={count}
              />
            </div>
          </div>
          <div className="editor-body">
            <h2>
              {a('Avoin palaute', 'Comments')} · {comments.length}
            </h2>
            {comments.slice(0, limit).map((i) => (
              <div className="survey-comment" key={i.id}>
                <b>
                  {[guestDate(new Date(i.responded)), i.code, i.answers.overall + ' / 5']
                    .filter(Boolean)
                    .join(' · ')}
                </b>
                <p>{i.answers.comment}</p>
              </div>
            ))}
            {comments.length > limit && (
              <button onClick={() => more(limit + 10)}>{a('Näytä lisää', 'Show more')}</button>
            )}
          </div>
        </>
      )}
    </>
  )
}
