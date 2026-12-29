import React, { useState } from 'react'
import { Icon, request } from './common'
import {
  canSuggest,
  copyFields,
  editCopy,
  languages,
  maxBatch,
  maxSource,
  replaceCopy,
  targets,
  translationStatus,
} from '../guideTranslations'
import './translations.css'
import { TranslationSettings } from './TranslationSettings'
import {
  defaults,
  effectiveProfile,
  findMemory,
  placement,
  profileIssue,
  remember,
  reviewCopy,
  relevantWords,
  quality,
  memoryLimit,
  memorySize,
} from '../translationProfile'

export function translationReport(doc, dictionary, scope, base = defaults) {
  const profile =
    scope === 'shared'
      ? effectiveProfile(doc.translationProfile)
      : effectiveProfile(base, doc.translationProfile)
  const issue = profileIssue(doc.translationProfile)
  const fields = copyFields(doc)
    .map((field) => ({
      ...field,
      ...translationStatus(field.value, dictionary),
      id: JSON.stringify(field.path),
    }))
    .filter((row) => row.used)
  const missing = fields.filter((row) => row.missing.length)
  const stale = fields.filter((row) => row.stale.length)
  const byValue = new Map()
  for (const row of fields) {
    row.warnings = reviewCopy(row.text, profile)
    const match = findMemory(row, doc.translationMemory)
    if (match && !Object.values(reviewCopy(match, profile)).some((flags) => flags.length)) row.match = match
    row.placement = placement(row)
    byValue.set(row.value, row)
  }
  const warnings = fields.filter((r) => targets.some((lang) => r.warnings[lang].length))
  return {
    fields,
    missing,
    stale,
    warnings,
    byValue,
    profile,
    issue,
    base,
    signature: JSON.stringify(profile),
  }
}

function Warnings({ a, flags }) {
  if (!flags?.length) return null
  const names = {
    figures: a('luvut, päivät ja ajat', 'numbers, dates and times'),
    units: a('hinnat ja prosentit', 'currency and percentages'),
    slots: a('paikkamerkit', 'placeholders'),
    lines: a('rivinvaihdot', 'line breaks'),
    names: a('viralliset nimet', 'official names'),
    terms: a('termit', 'terminology'),
  }
  return (
    <span className="warn">
      {a('Tarkista', 'Check')} · {flags.map((f) => names[f]).join(' · ')}
    </span>
  )
}

function eligible(ai, fi) {
  return canSuggest(fi) && (import.meta.env.MODE !== 'phone' || ai.has(fi))
}

function useSuggestions({ a, scope, ai, translations }) {
  const [results, setResults] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function generate(rows) {
    if (busy) return
    setBusy(true)
    setResults([])
    setError('')
    try {
      const texts = rows.map((r) => r.text.fi)
      const suggestions =
        import.meta.env.MODE === 'phone'
          ? texts.map((fi) => ai.get(fi))
          : (
              await request('docs/' + scope + '/translate', {
                texts,
                placements: rows.map((r) => r.placement),
                profile: relevantWords(translations.profile, texts),
              })
            ).suggestions
      setResults(
        rows.map(({ id, text, stale, missing, placement }, i) => {
          const needed = targets.filter((lang) => missing.includes(lang) || stale.includes(lang))
          return {
            id,
            text,
            stale,
            draft: suggestions[i],
            codes: needed.length ? needed : targets,
            signature: translations.signature,
            context: JSON.stringify(placement),
          }
        }),
      )
    } catch (e) {
      setError(
        e.message === 'rate'
          ? a('Odota minuutti ennen uutta pyyntöä.', 'Wait a minute before trying again.')
          : a(
              'Käännöstä ei saatu. Yritä uudelleen tai kirjoita itse.',
              'Could not get a translation. Retry or enter the text manually.',
            ),
      )
    } finally {
      setBusy(false)
    }
  }
  return { generate, results, busy, error, dismiss: () => setResults([]) }
}

function DraftButton({ a, rows, ai, tool, batch = false }) {
  if (!ai || !rows.length) return null
  return (
    <div className="draft-button">
      <button type="button" className="draft-link" disabled={tool.busy} onClick={() => tool.generate(rows)}>
        <Icon name="Languages" size={17} />
        {tool.busy
          ? a('Käännetään…', 'Translating…')
          : batch
            ? a('Luo tekoälyluonnokset', 'Draft with AI') + ' · ' + rows.length
            : a('Käännä tekoälyllä', 'Translate with AI')}
      </button>
      {import.meta.env.MODE !== 'phone' && (
        <small>
          {a(
            'Vain julkista tekstiä. OpenAI saa myös otsikot ja soveltuvat käännösohjeet Vercel AI Gatewayn kautta.',
            'Public copy only. OpenAI also receives headings and relevant guidance via Vercel AI Gateway.',
          )}
        </small>
      )}
      {tool.error && <span role="alert">{tool.error}</span>}
    </div>
  )
}

export function TranslationField({
  a,
  ai,
  scope,
  dictionary,
  label,
  value = { fi: '', en: '' },
  onChange,
  long = false,
  batchResult,
  translations,
  onRemember,
  id,
}) {
  const row = translations.byValue.get(value) ?? { ...translationStatus(value, dictionary), id }
  const { text, missing, stale } = row
  const tool = useSuggestions({ a, scope, ai, translations })
  const [dismissed, dismiss] = useState(null)
  const saved = row.match
  const same = saved && targets.every((k) => saved[k] === text[k])
  const answer = batchResult || tool.results[0]
  const result = saved
    ? { draft: saved, text, stale, codes: targets }
    : answer?.signature === translations.signature && answer.context === JSON.stringify(row.placement)
      ? answer
      : null
  const identity = saved || result
  const available =
    result && identity !== dismissed && result.text.fi === text.fi
      ? result.codes.filter(
          (code) =>
            result.text[code] === text[code] &&
            (!result.stale.includes(code) || stale.includes(code)) &&
            (result.draft[code] !== text[code] || stale.includes(code)),
        )
      : []
  const Tag = long ? 'textarea' : 'input'
  function edit(code, content) {
    // Preserve the dictionary translation when staff change its English lookup key.
    const original = value.sv === undefined ? { ...value, sv: text.sv } : value
    onChange(editCopy(original, { [code]: content }))
  }
  return (
    <fieldset className="bi tr-field">
      <legend>{label}</legend>
      {languages.map((code) => (
        <div className="tr-language" key={code}>
          <label>
            <span>{code.toUpperCase()}</span>
            <Tag
              lang={code}
              aria-label={label + ' ' + code.toUpperCase()}
              readOnly={!onChange}
              maxLength={8000}
              value={text[code]}
              onChange={(e) => edit(code, e.target.value)}
            />
          </label>
          {missing.includes(code) && <span className="warn">{a('Puuttuu', 'Missing')}</span>}
          <Warnings a={a} flags={row.warnings?.[code]} />
          {stale.includes(code) && (
            <div className="tr-review">
              <span className="warn">{a('Tarkista', 'Check translation')}</span>
              {onChange && (
                <button type="button" className="draft-link" onClick={() => edit(code, text[code])}>
                  <Icon name="Check" size={15} />
                  {a('Hyväksy', 'Confirm') + ' ' + code.toUpperCase()}
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {onRemember &&
        !missing.length &&
        !stale.length &&
        languages.every((k) => canSuggest(text[k])) &&
        !targets.some((k) => row.warnings[k].length) &&
        (same ? (
          <small className="tr-matches">{a('Käännösmuistissa', 'In translation memory')}</small>
        ) : (
          <button type="button" className="draft-link tr-matches" onClick={() => onRemember(row)}>
            {saved
              ? a('Päivitä käännösmuisti', 'Update translation memory')
              : a('Hyväksy muistiin', 'Approve for reuse')}
          </button>
        ))}
      {onChange && ai && row.placement && !translations.issue && !saved && eligible(ai, text.fi) && !id && (
        <DraftButton {...{ a, ai, tool }} rows={[row]} />
      )}
      {onChange && ai && text.fi.trim() && !eligible(ai, text.fi) && (
        <small className="tr-matches">
          {import.meta.env.MODE === 'phone'
            ? a(
                'Vain alkuperäisille esimerkeille on tallennettu ehdotukset.',
                'Saved suggestions are available for the original examples only.',
              )
            : a(
                'Käännä yhteystiedot, linkit ja koodit käsin.',
                'Translate contact details, links and codes manually.',
              )}
        </small>
      )}
      {onChange && !!available.length && (
        <div className="tr-suggestions">
          <div className="between">
            <strong>
              {saved
                ? a('Käännösmuisti', 'Translation memory')
                : a('Tarkista tekoälyn ehdotus', 'Review AI suggestion')}
            </strong>
            <button type="button" className="draft-link" onClick={() => dismiss(identity)}>
              {a('Hylkää', 'Dismiss')}
            </button>
          </div>
          {available.map((code) => {
            const flags = quality(
              text.fi,
              result.draft[code],
              code,
              relevantWords(translations.profile, [text.fi]),
            )
            return (
              <div className="tr-proposal" key={code}>
                <p lang={code}>{result.draft[code]}</p>
                <Warnings a={a} flags={flags} />
                <button
                  type="button"
                  className="secondary"
                  disabled={flags.some((f) => ['figures', 'units', 'slots'].includes(f))}
                  onClick={() => edit(code, result.draft[code])}
                >
                  {a('Käytä', 'Use') + ' ' + code.toUpperCase()}
                </button>
              </div>
            )
          })}
        </div>
      )}
      {onChange &&
        result &&
        !available.length &&
        !saved &&
        result !== dismissed &&
        result.text.fi === text.fi &&
        result.codes.every((code) => result.draft[code] === text[code]) && (
          <small className="tr-matches">
            {a('Teksti vastaa ehdotusta.', 'Text matches the suggestion.')}
          </small>
        )}
    </fieldset>
  )
}

export function describe(row, t, a) {
  const names = {
    title: a('Otsikko', 'Title'),
    body: a('Teksti', 'Text'),
    cta: a('Painike', 'Button'),
    times: a('Aika', 'Hours'),
    exceptions: a('Poikkeus', 'Override'),
    caption: a('Kuvateksti', 'Caption'),
    name: a('Nimi', 'Name'),
    city: a('Kaupunki', 'City'),
    brand: a('Logo', 'Logo'),
  }
  const last = row.path.at(-1)
  const field = row.path.at(-2)
  const label =
    field === 'times'
      ? names.times +
        ' · ' +
        (row.trail.at(-1).times.length === 1
          ? a('Päivittäin', 'Daily')
          : a(['Ma', 'Ti', 'Ke', 'To', 'Pe', 'La', 'Su'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])[
              last
            ])
      : field === 'exceptions'
        ? names.exceptions + ' · ' + last
        : names[last] || last
  return [...row.trail.map((node) => t(node.title) || node.id), label].join(' › ')
}

export function TranslationReview({ a, ai, scope, dictionary, report, doc, t, change, initialField }) {
  const { fields, missing, stale } = report
  const [filter, setFilter] = useState(
    initialField ? 'selected' : missing.length || stale.length ? 'issues' : 'all',
  )
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState([])
  const tool = useSuggestions({ a, scope, ai, translations: report })
  const choices = {
    ...(initialField ? { selected: a('Valittu teksti', 'Selected field') } : {}),
    issues: a('Tarkistettavat', 'Needs attention'),
    missing: a('Puuttuvat', 'Missing'),
    stale: a('Suomi muuttunut', 'Finnish changed'),
    quality: a('Laatuvaroitukset', 'Quality warnings') + ' · ' + report.warnings.length,
    all: a('Kaikki', 'All fields'),
  }
  // Pin rows in the current search while typing so filling a blank cannot move focus.
  const matching = fields.filter((row) => {
    if (filter === 'selected' && row.id !== initialField) return false
    if (editing.includes(row.id)) return true
    if (
      (filter === 'quality' && !report.warnings.includes(row)) ||
      (filter === 'missing' && !row.missing.length) ||
      (filter === 'stale' && !row.stale.length) ||
      (filter === 'issues' && !row.missing.length && !row.stale.length)
    )
      return false
    return [describe(row, t, a), ...Object.values(row.text)]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  })
  const last = Math.max(0, Math.ceil(matching.length / maxBatch) - 1)
  const current = Math.min(page, last)
  const visible = matching.slice(current * maxBatch, (current + 1) * maxBatch)
  let length = 0
  const batch = visible.filter((row) => {
    if (
      !ai ||
      report.issue ||
      row.match ||
      !eligible(ai, row.text.fi) ||
      !targets.some((code) => row.missing.includes(code) || row.stale.includes(code))
    )
      return false
    if (length + row.text.fi.length > maxSource) return false
    length += row.text.fi.length
    return true
  })
  function reset() {
    setPage(0)
    setEditing([])
    tool.dismiss()
  }
  return (
    <>
      {change && (
        <TranslationSettings {...{ a, scope, doc, change }} base={report.base} issue={report.issue} />
      )}
      <div className="translation-list">
        <div>
          <h2>{a('Käännökset', 'Translations')}</h2>
          <p>
            {a(
              'Tarkista puuttuvat käännökset ja muuttuneet suomenkieliset tekstit ennen julkaisua.',
              'Review missing translations and changes to Finnish copy before publishing.',
            )}
          </p>
        </div>
        <div className="tr-summary">
          {languages.map((code) => {
            const count = fields.filter((r) => !r.missing.includes(code) && !r.stale.includes(code)).length
            return (
              <div key={code}>
                <strong>{code.toUpperCase()}</strong> {count} / {fields.length}
                <progress aria-label={code.toUpperCase()} value={count} max={fields.length || 1} />
              </div>
            )
          })}
        </div>
        <div className="paired">
          <label className="field">
            {a('Näytä', 'Show')}
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value)
                reset()
              }}
            >
              {Object.entries(choices).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {a('Hae teksteistä', 'Search copy')}
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                reset()
              }}
            />
          </label>
        </div>
        {change && !ai && (
          <p className="notice">
            {a(
              'Tekoälykäännökset eivät ole käytössä. Voit muokata tekstejä itse.',
              'AI translation is unavailable here. You can edit the copy manually.',
            )}
          </p>
        )}
        {change && <DraftButton {...{ a, ai, tool }} rows={batch} batch />}
        <div className="between">
          <strong>
            {matching.length} {matching.length === 1 ? a('kenttä', 'field') : a('kenttää', 'fields')}
          </strong>
          {last > 0 && (
            <div className="item-tools">
              <button
                type="button"
                className="tool"
                aria-label={a('Edellinen', 'Previous')}
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                <Icon name="ArrowLeft" />
              </button>
              {current + 1} / {last + 1}
              <button
                type="button"
                className="tool"
                aria-label={a('Seuraava', 'Next')}
                disabled={current === last}
                onClick={() => setPage(current + 1)}
              >
                <Icon name="ArrowRight" />
              </button>
            </div>
          )}
        </div>
        {visible.map((row) => (
          <TranslationField
            key={row.id}
            {...{ a, ai, scope, dictionary }}
            label={describe(row, t, a)}
            value={row.value}
            id={row.id}
            long={row.path.at(-1) === 'body' || Object.values(row.text).some((v) => v.length > 55)}
            batchResult={tool.results.find((r) => r.id === row.id)}
            translations={report}
            onRemember={
              change &&
              ((field) => {
                const memory = doc.translationMemory || []
                if (
                  !field.match &&
                  memory.length >= memoryLimit &&
                  !confirm(a('Korvataanko vanhin käännös?', 'Replace the oldest translation?'))
                )
                  return
                const next = remember(field, memory)
                if (JSON.stringify(next).length > memorySize) {
                  alert(
                    a(
                      'Muisti on täynnä. Poista vanhoja käännöksiä.',
                      'Memory is full. Forget older translations to make room.',
                    ),
                  )
                  return
                }
                change({ ...doc, translationMemory: next })
              })
            }
            onChange={
              change &&
              ((value) => {
                if (!editing.includes(row.id)) setEditing([...editing, row.id])
                change(replaceCopy(doc, row.path, value))
              })
            }
          />
        ))}
      </div>
    </>
  )
}
