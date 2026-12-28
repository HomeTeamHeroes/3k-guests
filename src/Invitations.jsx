import React, { useState } from 'react'
import { Field } from './Editors'
import { Icon } from './common'

const copy = {
  fi: {
    subject: 'Miten vierailusi sujui? · {event}',
    body: 'Hei,\n\nKiitos vierailustasi {checkIn}–{checkOut}! Kerro, missä onnistuimme ja miten voimme parantaa vierailuasi seuraavalla kerralla.',
  },
  en: {
    subject: 'How was your visit? · {event}',
    body: 'Hello,\n\nThank you for staying with us from {checkIn} to {checkOut}. What went well and what could we improve next time?',
  },
  sv: {
    subject: 'Hur var din vistelse? · {event}',
    body: 'Hej,\n\nTack för ditt besök {checkIn}–{checkOut}! Vad var bra och vad kan vi göra bättre nästa gång?',
  },
}

function Letter({ a, message }) {
  return (
    <div className="survey-letter">
      <small>
        {a('Vastaanottaja', 'To')} · {message.email}
      </small>
      <h3>{message.subject}</h3>
      <p>{message.body}</p>
      {message.path ? (
        <a target="_blank" rel="noreferrer" href={message.path}>
          {location.origin + message.path}
        </a>
      ) : (
        <span>[{a('Henkilökohtainen linkki', 'Personal link')}]</span>
      )}
    </div>
  )
}
export function Invitations({ a, lang, campus, run, data, eventOptions, select }) {
  const [fixed, setFixed] = useState(false)
  const [preview, setPreview] = useState()
  const [form, set] = useState({
    mode: 'local',
    lang,
    ...copy[lang],
    code: '*',
    from: '',
    until: '',
    date: '',
    offset: '1',
    time: '10:00',
  })
  const live = form.mode === 'smtp'
  function change(patch) {
    set({ ...form, ...patch })
    setPreview(null)
  }
  const field = (key) => ({ value: form[key], onChange: (value) => change({ [key]: value }) })
  async function submit(e) {
    e.preventDefault()
    const settings = { ...form, offset: Number(form.offset) }
    if (
      preview &&
      live &&
      !confirm(
        a('Ajastetaanko sähköpostien lähetys?', 'Schedule live email delivery?') +
          ' ' +
          campus +
          ' · ' +
          preview.count,
      )
    )
      return
    const result = await run('/campaign', { settings, confirmation: preview?.fingerprint }, !!preview)
    if (preview && result) select('outbox')
    else setPreview(result)
  }
  return (
    <form className="survey-section" onSubmit={submit}>
      <div className="editor-body">
        <h2>{a('Vastaanottajat', 'Recipients')}</h2>
        <div className="survey-fields">
          <Field label={a('Tapahtuma', 'Event')} {...field('code')} options={eventOptions} />
          <Field type="date" label={a('Lähtö aikaisintaan', 'Check-out from')} {...field('from')} />
          <Field
            type="date"
            label={a('Lähtö viimeistään', 'Check-out through')}
            {...field('until')}
            min={form.from}
          />
        </div>
        <p>
          {a(
            'Kutsu koskee nyt listalla olevia vieraita. Kullekin vierailulle voi lähettää yhden kutsun lähetystapaa kohti.',
            'Only guests currently on the list are included. Each stay can receive one invitation per delivery mode.',
          )}
        </p>
      </div>
      <div className="editor-body">
        <h2>{a('Kyselykirje', 'Survey newsletter')}</h2>
        <div className="paired">
          <Field
            label={a('Viestin kieli', 'Message language')}
            value={form.lang}
            options={[
              ['fi', 'Suomi'],
              ['en', 'English'],
              ['sv', 'Svenska'],
            ]}
            onChange={(lang) => {
              const template = copy[form.lang]
              change({
                lang,
                ...(form.body === template.body && form.subject === template.subject ? copy[lang] : {}),
              })
            }}
          />
          <Field required label={a('Otsikko', 'Subject')} {...field('subject')} maxLength={180} />
        </div>
        <label className="field">
          {a('Viesti', 'Message')}
          <textarea
            required
            value={form.body}
            maxLength={6000}
            onChange={(e) => change({ body: e.target.value })}
          />
        </label>
        <p>
          {a(
            'Kyselylinkki lisätään automaattisesti. Käytettävät kentät',
            'A survey link is added automatically. Available fields',
          )}{' '}
          · <code>{'{event} {campus} {checkIn} {checkOut}'}</code>
        </p>
      </div>
      <div className="editor-body">
        <h2>{a('Ajastus', 'Schedule')}</h2>
        <div className="survey-fields">
          <Field
            label={a('Ajankohta', 'Timing')}
            value={fixed ? 'fixed' : 'relative'}
            options={[
              ['relative', a('Lähtöpäivän mukaan', 'Relative to check-out')],
              ['fixed', a('Yhteinen päivä', 'Fixed date')],
            ]}
            onChange={(value) => {
              setFixed(value === 'fixed')
              change({ date: '' })
            }}
          />
          {fixed ? (
            <Field type="date" required label={a('Lähetyspäivä', 'Send date')} {...field('date')} />
          ) : (
            <Field
              type="number"
              min={0}
              max={90}
              required
              label={a('Päivää lähdöstä', 'Days after check-out')}
              {...field('offset')}
            />
          )}
          <Field type="time" required label={a('Klo (Helsinki)', 'Time (Helsinki)')} {...field('time')} />
        </div>
        <Field
          label={a('Lähetystapa', 'Delivery mode')}
          {...field('mode')}
          options={[
            ['local', a('Paikallinen testi', 'Local test')],
            ...(data.smtp ? [['smtp', a('Sähköposti (SMTP)', 'Email (SMTP)')]] : []),
          ]}
        />
        <p className="survey-note">
          {live
            ? a(
                'Kutsut lähetetään vastaanottajille sähköpostitse.',
                'These messages will be emailed to guests.',
              )
            : a(
                'Testikutsut näkyvät vain Lähtevät-välilehdellä. Sähköposteja ei lähetetä.',
                'Test invitations appear only in the outbox. No email will be sent.',
              )}
        </p>
        {preview && (
          <div className="group">
            <h3>
              {preview.count}{' '}
              {preview.count === 1 ? a('vastaanottaja', 'recipient') : a('vastaanottajaa', 'recipients')} ·{' '}
              {preview.skipped} {a('jo kutsuttu', 'already invited')}
            </h3>
            {!!preview.count && (
              <>
                {preview.first && (
                  <p>
                    {preview.first.replace('T', ' ')}
                    {preview.first !== preview.last && ' – ' + preview.last.replace('T', ' ')} · Helsinki
                  </p>
                )}
                {!!preview.immediate && (
                  <p className="warn">
                    {preview.immediate}{' '}
                    {preview.immediate === 1
                      ? a('kutsu käsitellään heti.', 'invitation will be processed immediately.')
                      : a('kutsua käsitellään heti.', 'invitations will be processed immediately.')}
                  </p>
                )}
                {preview.sample && <Letter a={a} message={preview.sample} />}
              </>
            )}
          </div>
        )}
        <div className="between">
          <button disabled={preview?.count === 0} className="primary">
            <Icon name={preview ? 'Clock' : 'Eye'} size={18} />
            {!preview
              ? a('Esikatsele kutsua', 'Preview invitation')
              : live
                ? a('Ajasta sähköpostit', 'Schedule emails')
                : a('Ajasta testi', 'Schedule test')}
          </button>
          {preview && (
            <button type="button" onClick={() => setPreview(null)}>
              {a('Muokkaa', 'Edit')}
            </button>
          )}
        </div>
      </div>
    </form>
  )
}

export function Outbox({ a, data, run, select }) {
  const [id, choose] = useState('')
  const [status, filter] = useState('*')
  const [limit, more] = useState(25)
  const [message, open] = useState()
  const current = data.campaigns.find((c) => String(c.id) === id) || data.campaigns[0]
  if (!current)
    return (
      <div className="editor-body">
        <h2>{a('Ei ajastettuja kutsuja', 'No invitations scheduled')}</h2>
        <div>
          <button className="primary" onClick={() => select('compose')}>
            {a('Uusi kutsu', 'New invitation')}
          </button>
        </div>
      </div>
    )
  const labels = {
    scheduled: a('Ajastettu', 'Scheduled'),
    ready: a('Testi valmis', 'Test ready'),
    sending: a('Lähetetään', 'Sending'),
    sent: a('Lähetetty', 'Sent'),
    failed: a('Epäonnistunut', 'Failed'),
    cancelled: a('Peruttu', 'Cancelled'),
    answered: a('Vastattu', 'Answered'),
    expired: a('Vanhentunut', 'Expired'),
  }
  const batch = data.invitations.filter((i) => i.campaign === current.id)
  const people = new Map(data.stays.map((p) => [p.id, p]))
  const state = (i) =>
    i.responded
      ? 'answered'
      : (i.status === 'ready' || i.status === 'sent') && (i.expires <= Date.now() || !i.stay)
        ? 'expired'
        : i.status
  const rows = batch.filter((i) => status === '*' || state(i) === status)
  async function cancel() {
    if (
      !confirm(
        a(
          'Perutaanko ajastetut, epäonnistuneet ja avoimet testikutsut?',
          'Cancel pending and failed invitations and revoke unanswered test links?',
        ),
      )
    )
      return
    open(null)
    await run('/cancel/' + current.id, {}, true)
  }
  return (
    <div className="editor-body">
      <h2>
        {a('Lähtevät', 'Outbox')} · {batch.length}
      </h2>
      <div className="paired">
        <Field
          label={a('Kampanja', 'Campaign')}
          value={String(current.id)}
          onChange={(v) => {
            choose(v)
            open(null)
            filter('*')
          }}
          options={data.campaigns.map((c) => [c.id, '#' + c.id + ' · ' + c.subject])}
        />
        <Field
          label={a('Tila', 'Status')}
          value={status}
          onChange={filter}
          options={[['*', a('Kaikki', 'All')], ...Object.entries(labels)]}
        />
      </div>
      <div className="between">
        <p>
          {current.mode === 'local'
            ? a('Paikallinen testi · Ei sähköpostilähetystä', 'Local test · No email delivery')
            : 'SMTP'}{' '}
          · {current.lang.toUpperCase()} · Helsinki
        </p>
        {batch.some((i) => ['scheduled', 'ready', 'failed'].includes(state(i))) && (
          <button className="secondary" onClick={cancel}>
            {a('Peru kutsut', 'Cancel invitations')}
          </button>
        )}
      </div>
      <p>
        {a(
          'Päivitä nähdäksesi uusimmat tiedot. Linkit ovat voimassa 30 päivää.',
          'Refresh to see the latest status. Links are valid for 30 days.',
        )}
      </p>
      {rows.slice(0, limit).map((i) => (
        <div key={i.id}>
          <div className="survey-row">
            <div>
              <strong>{people.get(i.stay)?.email || a('Poistettu vieras', 'Removed guest')}</strong>
              <p>
                {i.due.replace('T', ' ')} · {i.code}
              </p>
            </div>
            <div className="item-tools">
              <span className="survey-state">{labels[state(i)]}</span>
              {state(i) === 'ready' && (
                <button
                  className="secondary"
                  onClick={async () => {
                    if (message?.id === i.id) return open(null)
                    const mail = await run('/outbox/' + i.id)
                    if (mail) open({ ...mail, id: i.id })
                  }}
                >
                  {message?.id === i.id ? a('Sulje', 'Close') : a('Avaa kutsu', 'Open invitation')}
                </button>
              )}
              {i.status === 'failed' && (
                <button
                  className="secondary"
                  onClick={() => {
                    if (
                      confirm(
                        a(
                          'Tarkista ensin, ettei viestiä ole jo toimitettu. Yritetäänkö uudelleen?',
                          'Verify the message was not already accepted. Retry sending?',
                        ),
                      )
                    )
                      run('/retry/' + i.id, {}, true)
                  }}
                >
                  {a('Yritä uudelleen', 'Retry')}
                </button>
              )}
            </div>
          </div>
          {message?.id === i.id && state(i) === 'ready' && <Letter a={a} message={message} />}
        </div>
      ))}
      {!rows.length && <p>{a('Ei kutsuja tällä rajauksella.', 'No invitations match this filter.')}</p>}
      {rows.length > limit && (
        <button onClick={() => more(limit + 25)}>{a('Näytä lisää', 'Show more')}</button>
      )}
    </div>
  )
}
