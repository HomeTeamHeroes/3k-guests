import React, { useEffect, useState } from 'react'
import { guestLanguage, Icon, Lang, request, standardLogo } from './common'
import { ratings } from './surveyLabels'
import './survey.css'

export default function Survey() {
  const [token, setToken] = useState(() => location.hash.slice(1))
  useEffect(() => {
    const change = () => setToken(location.hash.slice(1))
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  return <SurveyForm key={token} token={token} />
}
function SurveyForm({ token }) {
  const [lang, setLang] = useState(() => guestLanguage(new URLSearchParams(location.search).get('lang')))
  const [info, setInfo] = useState()
  const [status, setStatus] = useState('loading')
  const t = (fi, en, sv) => ({ fi, en, sv })[lang]
  const title = t('Asiakaskysely', 'Guest survey', 'Gästenkät')
  useEffect(() => {
    document.title = title + ' · 3K'
    document.documentElement.lang = lang
  }, [lang])
  useEffect(() => {
    request('survey', { token })
      .then((data) => {
        setInfo(data)
        setStatus('')
      })
      .catch((e) => setStatus(e.message === 'answered' ? 'answered' : 'unavailable'))
  }, [])
  async function submit(event) {
    event.preventDefault()
    const answers = {}
    for (const [k, v] of new FormData(event.currentTarget)) {
      if (v !== '') answers[k] = k === 'comment' ? v : Number(v)
    }
    setStatus('saving')
    try {
      await request('survey', { token, answers })
      setStatus('done')
    } catch (e) {
      setStatus(['unavailable', 'answered'].includes(e.message) ? e.message : 'error')
    }
  }
  const notice = {
    loading: '…',
    done: t('Kiitos palautteestasi!', 'Thank you for your feedback!', 'Tack för din respons!'),
    answered: t(
      'Olet jo vastannut kyselyyn.',
      'This survey has already been completed.',
      'Du har redan besvarat enkäten.',
    ),
    unavailable: t(
      'Kyselylinkki ei ole voimassa.',
      'This survey link is unavailable or has expired.',
      'Enkätlänken är inte längre giltig.',
    ),
  }[status]
  const optional = t('Ei kokemusta', 'Not applicable', 'Ingen erfarenhet')
  return (
    <div className="guest-survey">
      <header>
        <img src={standardLogo()} width="144" alt="Kolmen kampuksen urheiluopisto" />
        <Lang {...{ lang, setLang }} />
      </header>
      <main>
        {info && <p>{[info.campus, info.title].filter(Boolean).join(' · ')}</p>}
        <h1>{title}</h1>
        {notice ? (
          <p role="status">{notice}</p>
        ) : (
          <form onSubmit={submit}>
            <p>
              {t(
                'Anna arvosana 1–5. 1 = erittäin huono, 5 = erinomainen. Tähdellä merkityt kysymykset ovat pakollisia.',
                'Rate your stay from 1 (very poor) to 5 (excellent). Questions marked * are required.',
                'Betygsätt din vistelse från 1 (mycket dålig) till 5 (utmärkt). Frågor med * är obligatoriska.',
              )}
            </p>
            {Object.entries(ratings).map(([key, label]) => (
              <Scale key={key} name={key} title={t(...label)} skip={key !== 'overall' && optional} />
            ))}
            <Scale
              name="recommend"
              title={t(
                'Kuinka todennäköisesti suosittelisit meitä?',
                'How likely are you to recommend us?',
                'Hur sannolikt är det att du skulle rekommendera oss?',
              )}
              hint={t(
                '0 = en lainkaan, 10 = erittäin todennäköisesti',
                '0 = not at all likely, 10 = extremely likely',
                '0 = inte alls sannolikt, 10 = mycket sannolikt',
              )}
            />
            <label>
              {t(
                'Mitä haluaisit kertoa meille?',
                'What else would you like us to know?',
                'Vad mer vill du berätta?',
              )}
              <textarea name="comment" rows="4" maxLength={2000} />
            </label>
            <p>
              {t(
                'Vastaus yhdistetään kutsuusi. Älä kirjoita henkilötietoja.',
                'Your response is linked to your invitation. Please leave out personal details.',
                'Ditt svar kopplas till inbjudan. Utelämna personuppgifter.',
              )}
            </p>
            {status === 'error' && (
              <p role="alert">
                {t(
                  'Lähetys epäonnistui. Yritä uudelleen.',
                  'Unable to save. Please try again.',
                  'Försök igen.',
                )}
              </p>
            )}
            <button disabled={status === 'saving'} className="primary">
              {t('Lähetä vastaus', 'Submit feedback', 'Skicka svar')}
              <Icon name="ArrowRight" />
            </button>
          </form>
        )}
      </main>
    </div>
  )
}
function Scale({ name, title, skip, hint }) {
  const values = name === 'recommend' ? Array.from({ length: 11 }, (_, i) => i) : [1, 2, 3, 4, 5]
  if (skip) values.push('')
  return (
    <fieldset>
      <legend>
        {title}
        {!skip && ' *'}
      </legend>
      {hint && <p>{hint}</p>}
      <div>
        {values.map((v) => (
          <label key={v}>
            <input type="radio" name={name} value={v} required={!skip} />
            <span>{v === '' ? skip : v}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
