import React, { useState } from 'react'
import Readiness from './Readiness'
import { TranslationReview, translationReport } from './Translations'
import { replaceCopy } from '../guideTranslations'

function example(scope) {
  const name = scope === 'pajulahti' ? 'Pajulahti' : 'Kisakallio'
  return {
    name: { fi: name, en: name, sv: name },
    phone: '+358 10 000 0000',
    email: '',
    hero: 'campus',
    media: [{ id: 'campus', src: '/images/campus.webp' }],
    menu: [{ id: 'start', target: 'page:home' }],
    pages: [
      {
        id: 'home',
        title: { fi: 'Tervetuloa', en: 'Welcome', sv: 'Välkommen' },
        sections: [
          {
            id: 'events',
            title: { fi: 'Tapahtumat', en: 'Events', sv: 'Evenemang' },
            layout: 'carousel',
            items: [
              {
                id: 'day',
                target: 'https://example.org/',
                title: { fi: 'Perhepäivä', en: 'Family day', sv: '' },
                until: '2025-01-01',
                photo: 'campus',
              },
              {
                id: 'walk',
                target: 'https://example.org/',
                title: {
                  fi: 'Aamukävely klo 9',
                  en: 'Morning walk at 8',
                  sv: 'Morgonpromenad kl. 9',
                  needsReview: ['sv'],
                },
                photo: '',
              },
            ],
          },
        ],
      },
    ],
  }
}

export default function ReadinessDemo({ a, lang }) {
  const [scope, setScope] = useState('pajulahti')
  const [drafts, setDrafts] = useState(() => ({
    pajulahti: example('pajulahti'),
    kisakallio: example('kisakallio'),
  }))
  const [filters, setFilters] = useState({})
  const [task, open] = useState(null)
  const doc = drafts[scope]
  const report = translationReport(doc, {}, scope)
  const t = (x) => x?.[lang] || x?.fi || ''
  const change = (patch) => setDrafts({ ...drafts, [scope]: { ...doc, ...patch } })
  const key =
    task?.reason === 'email'
      ? 'email'
      : task?.url || task?.group === 'links'
        ? 'target'
        : task?.group === 'photos'
          ? 'photo'
          : 'until'
  const items = doc.pages[0].sections[0].items
  const path =
    key === 'email'
      ? ['email']
      : ['pages', 0, 'sections', 0, 'items', items.findIndex((i) => i.id === task?.card), key]
  function go(next) {
    open(next)
    window.scrollTo(0, 0)
  }
  return (
    <div className="editor-body">
      <div className="between">
        <label className="field">
          {a('Kampus', 'Campus')}
          <select
            value={scope}
            onChange={(e) => {
              setScope(e.target.value)
              go(null)
              setFilters({})
            }}
          >
            <option value="pajulahti">Pajulahti</option>
            <option value="kisakallio">Kisakallio</option>
          </select>
        </label>
        <small className="rd-demo">
          {a('Harjoitus · Lataa uudelleen aloittaaksesi alusta', 'Demo · Reload to reset')}
        </small>
      </div>
      {!task ? (
        <Readiness {...{ doc, scope, t, a, report, filters, setFilters }} open={go} edit />
      ) : (
        <>
          <button className="secondary" onClick={() => go(null)}>
            ← {a('Takaisin tarkistukseen', 'Back to readiness')}
          </button>
          {task.row ? (
            <TranslationReview {...{ a, t, doc, scope, report, change }} initialField={task.field} />
          ) : (
            <>
              <h2>{t(task.title)}</h2>
              <label className="field">
                {key === 'target'
                  ? 'URL'
                  : key === 'photo'
                    ? a('Kuva', 'Photo')
                    : key === 'email'
                      ? a('Vastaanoton sähköposti', 'Reception email')
                      : a('Viimeinen näkyvyyspäivä', 'Last display date')}
                {key === 'photo' ? (
                  <select
                    value={items.find((i) => i.id === task.card).photo}
                    onChange={(e) => change(replaceCopy(doc, path, e.target.value))}
                  >
                    <option value="">{a('Automaattinen', 'Automatic')}</option>
                    <option value="campus">{t(doc.name)}</option>
                  </select>
                ) : (
                  <input
                    type={key === 'target' ? 'url' : key === 'email' ? 'email' : 'date'}
                    value={key === 'email' ? doc.email : items.find((i) => i.id === task.card)[key]}
                    onChange={(e) => change(replaceCopy(doc, path, e.target.value))}
                  />
                )}
              </label>
            </>
          )}
        </>
      )}
    </div>
  )
}
