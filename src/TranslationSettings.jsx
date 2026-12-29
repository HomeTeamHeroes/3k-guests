import React from 'react'
import { defaults, maxEntries, memoryLimit } from '../translationProfile'
import { languages } from '../guideTranslations'

export function issueText(issue, a) {
  return {
    blank: a(
      'Täytä kaikkien nimien ja termien kolme kieltä.',
      'Fill in all three languages for every name and term.',
    ),
    duplicate: a(
      'Sama suomenkielinen ilmaus on listalla kahdesti.',
      'Use each Finnish expression only once.',
    ),
    private: a(
      'Poista yhteystiedot, linkit ja koodit asetuksista.',
      'Remove contact details, links and codes from settings.',
    ),
  }[issue]
}

function WordList({ a, names, entries, update, inherited }) {
  const title = names ? a('Viralliset nimet', 'Official names') : a('Termit', 'Terminology')
  const add = names ? a('Lisää nimi', 'Add name') : a('Lisää termi', 'Add term')
  return (
    <div className="tr-words">
      <h4>
        {title} · {entries.length}
      </h4>
      {names && (
        <p>
          {a(
            'Käytä samaa kirjoitusasua kaikilla kielillä, jos nimeä ei käännetä.',
            'For a protected brand, enter the same name in all three languages.',
          )}
        </p>
      )}
      {inherited?.length > 0 && (
        <details>
          <summary>
            {a('Yhteiset', 'Shared')} · {inherited.length}
          </summary>
          {inherited.map((row) => (
            <p key={row.fi}>{languages.map((k) => row[k]).join(' · ')}</p>
          ))}
        </details>
      )}
      {entries.map((row, i) => (
        <div className="tr-entry" key={i}>
          {languages.map((lang) => (
            <label key={lang}>
              {lang.toUpperCase()}
              <input
                lang={lang}
                aria-label={title + ' ' + (i + 1) + ' ' + lang.toUpperCase()}
                value={row[lang]}
                maxLength={100}
                onChange={(e) =>
                  update(entries.map((r, j) => (i === j ? { ...row, [lang]: e.target.value } : r)))
                }
              />
            </label>
          ))}
          <button
            type="button"
            className="draft-link"
            aria-label={a('Poista', 'Remove') + ' ' + title + ' ' + (i + 1)}
            onClick={() => update(entries.filter((_, j) => j !== i))}
          >
            {a('Poista', 'Remove')}
          </button>
        </div>
      ))}
      <button
        type="button"
        className="secondary"
        disabled={entries.length >= maxEntries}
        onClick={() => update([...entries, { fi: '', en: '', sv: '' }])}
      >
        + {add}
      </button>
    </div>
  )
}

export function TranslationSettings({ a, scope, doc, change, base, issue }) {
  const shared = scope === 'shared'
  const profile =
    doc.translationProfile ??
    (shared ? defaults : { organisation: '', campus: '', english: '', swedish: '', names: [], terms: [] })
  const memory = doc.translationMemory ?? []
  function patch(p) {
    change({ ...doc, translationProfile: { ...profile, ...p } })
  }
  const fields = {
    organisation: a('Organisaation tausta', 'Organisation context'),
    campus: a('Kampus ja palvelut', 'Campus and facilities'),
    english: a('Englannin tyyli', 'English style'),
    swedish: a('Suomenruotsin tyyli', 'Finland Swedish style'),
  }
  return (
    <div className="tr-settings">
      <details>
        <summary>{a('Käännösasetukset', 'Translation settings')}</summary>
        <p>
          {shared
            ? a('Yhteiset oletukset tässä oppaassa.', 'Shared defaults for this guide.')
            : a(
                'Tyhjä kenttä käyttää yhteistä oletusta. Samanniminen paikallinen termi korvaa yhteisen.',
                'Blank fields inherit shared defaults. A local entry overrides the same Finnish expression.',
              )}
        </p>
        <p>
          {a(
            'Käytä vain julkisia tietoja. Tekoäly saa taustat, tyyliohjeet, osuvat nimet ja termit sekä otsikot. Tallenna muutokset luonnokseen.',
            'Use only public information. AI receives context, style, matching terms and names, and relevant headings. Save the draft to keep changes.',
          )}
        </p>
        <div className="tr-notes">
          {Object.entries(fields).map(([k, label]) => (
            <label key={k}>
              {label}
              <textarea
                value={profile[k]}
                placeholder={base[k]}
                rows="4"
                maxLength={800}
                onChange={(e) => patch({ [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        {['names', 'terms'].map((k) => (
          <WordList
            key={k}
            a={a}
            names={k === 'names'}
            entries={profile[k]}
            inherited={!shared && base[k]}
            update={(rows) => patch({ [k]: rows })}
          />
        ))}
      </details>
      <details>
        <summary>
          {a('Käännösmuisti', 'Translation memory')} · {memory.length} / {memoryLimit}
        </summary>
        <p>
          {a(
            'Hyväksy valmis teksti uudelleenkäyttöön kentän alta. Vain sama suomenkielinen teksti samassa kohdassa saa ehdotuksen. Muistia ei lähetetä tekoälylle.',
            'Approve finished wording below a field. Matches require identical Finnish in the same context. Memory stays out of AI requests.',
          )}
        </p>
        {memory.map((m, i) => (
          <div key={i} className="tr-memory">
            {languages.map((k) => (
              <p key={k} lang={k}>
                <strong>{k.toUpperCase()}</strong> {m[k]}
              </p>
            ))}
            <button
              type="button"
              className="draft-link"
              onClick={() => change({ ...doc, translationMemory: memory.filter((row) => row !== m) })}
            >
              {a('Poista muistista', 'Forget translation')}
            </button>
          </div>
        ))}
      </details>
      {issue && (
        <span role="alert" className="warn">
          {issueText(issue, a)}
        </span>
      )}
    </div>
  )
}
