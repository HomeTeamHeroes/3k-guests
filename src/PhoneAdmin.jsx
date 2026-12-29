import React, { useEffect, useState } from 'react'
import { Lang, standardLogo, readStaffLanguage } from './common'
import './admin.css'
import SurveyAdmin from './SurveyAdmin'
import { TranslationReview, translationReport } from './Translations'
import { instituteName } from '../guideTranslations'
import ReadinessDemo from './ReadinessDemo'

// The static phone build can replay these two reviewed gateway responses only.
const welcome = 'Tervetuloa Pajulahteen!'
const breakfast = 'Aamiainen on tarjolla kello 7.30–9.00.'
const examples = new Map([
  [welcome, { en: 'Welcome to Pajulahti!', sv: 'Välkommen till Pajulahti!' }],
  [
    breakfast,
    {
      en: 'Breakfast is served from 7:30 to 9:00.',
      sv: 'Frukost serveras kl. 7.30–9.00.',
    },
  ],
])
function PhoneTranslations({ a, lang }) {
  const [doc, change] = useState({
    title: { fi: welcome, en: 'Welcome to Pajulahti!', sv: '' },
    body: { fi: breakfast, en: '', sv: '' },
  })
  const [preview, select] = useState('sv')
  const t = (value) => value[lang] || value.fi
  return (
    <div className="editor-body">
      <p className="notice">
        {a(
          'Puhelindemo näyttää kahden esimerkin tallennetut tekoälyehdotukset. Tekstiä ei lähetetä tai julkaista. Päivitä sivu aloittaaksesi alusta.',
          'Phone demo with saved AI suggestions for two examples. Nothing is sent or published. Reload to reset.',
        )}
      </p>
      <TranslationReview
        {...{ a, t, doc, change }}
        scope="pajulahti"
        ai={examples}
        report={translationReport(doc)}
      />
      <div className="between">
        <h2>{a('Esikatselu', 'Preview')}</h2>
        <Lang lang={preview} setLang={select} />
      </div>
      <div className="notice" lang={preview} style={{ overflowWrap: 'anywhere' }}>
        <h3>{doc.title[preview] || '—'}</h3>
        <p>{doc.body[preview] || '—'}</p>
      </div>
    </div>
  )
}

export default function PhoneAdmin() {
  const [lang, setLang] = useState(readStaffLanguage)
  const design = lang === 'en' ? 'paper' : 'glass'
  const a = (fi, en) => (lang === 'en' ? en : fi)
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return (
    <div className="staff" data-design={design}>
      <header>
        <div className="between">
          <img src={standardLogo(lang, design)} width="147" alt={instituteName[lang]} />
          <Lang staff {...{ lang, setLang }} />
        </div>
      </header>
      <main className="studio" style={{ gridTemplateColumns: 'minmax(0, 1fr)', maxWidth: 1180 }}>
        {location.pathname.includes('/admin/readiness') ? (
          <ReadinessDemo {...{ a, lang }} />
        ) : location.pathname.includes('/admin/translations') ? (
          <PhoneTranslations {...{ a, lang }} />
        ) : (
          <SurveyAdmin {...{ a, lang }} scope="pajulahti" campus="Pajulahti" />
        )}
      </main>
    </div>
  )
}
