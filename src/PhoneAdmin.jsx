import React, { useEffect, useState } from 'react'
import { Lang, standardLogo } from './common'
import './admin.css'
import SurveyAdmin from './SurveyAdmin'

// Only the survey workspace is available in the static review build.
export default function PhoneAdmin() {
  const [lang, setLang] = useState(localStorage.getItem('staff.language') || 'fi')
  const design = lang === 'en' ? 'paper' : 'glass'
  const a = (fi, en) => (lang === 'en' ? en : fi)
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  return (
    <div className="staff" data-design={design}>
      <header>
        <div className="between">
          <img src={standardLogo(design)} width="147" alt="Kolmen kampuksen urheiluopisto" />
          <Lang staff {...{ lang, setLang }} />
        </div>
      </header>
      <main className="studio" style={{ gridTemplateColumns: 'minmax(0, 1fr)', maxWidth: 1180 }}>
        <SurveyAdmin {...{ a, lang }} scope="pajulahti" campus="Pajulahti" />
      </main>
    </div>
  )
}
