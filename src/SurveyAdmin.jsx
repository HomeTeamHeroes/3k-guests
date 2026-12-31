import React, { useEffect, useRef, useState } from 'react'
import { Icon, request } from './common'
import { Field } from './Editors'
import { Invitations, Outbox } from './Invitations'
import Results from './Results'
import PlannerEditor, { invalidPlanner } from './PlannerEditor'
import { Coupons, Members, GuestTags } from './CouponAdmin'
import './surveyAdmin.css'
import { Lookup, Campaigns } from './PilotStaff'

export default function SurveyAdmin({ a, lang, scope, expired, campus, role }) {
  const reception = role === 'reception' || role === 'staging-admin'
  const marketing = role === 'marketing'
  const lookup = useRef('')
  const [tab, select] = useState(
    role === 'export-lead'
      ? 'results'
      : !reception && /\/admin\/surveys\/results\/?$/.test(location.pathname)
        ? 'results'
        : marketing
          ? 'courses'
          : 'people',
  )
  const [data, setData] = useState()
  const [busy, setBusy] = useState(false)
  const [message, notify] = useState('')
  const [error, report] = useState('')
  const path = 'surveys/' + scope
  const tabs = [
    ['people', 'PersonStanding', a('Vieraat', 'Guests'), People],
    ['courses', 'CalendarDays', a('Ohjelmat', 'Programmes'), Programmes],
    ['coupons', 'Ticket', a('Kupongit', 'Coupons'), Coupons],
    ['members', 'Star', a('Klubi', 'Klubi'), Members],
    ['compose', 'SquarePen', a('Uusi kutsu', 'New invitation'), Invitations],
    ['outbox', 'Mail', a('Lähtevät', 'Outbox'), role ? Campaigns : Outbox],
    ['results', 'Layers', a('Tulokset', 'Results'), role ? Campaigns : Results],
  ].filter(
    ([key]) =>
      !role ||
      (reception
        ? ['people', 'members'].includes(key) ||
          (role === 'staging-admin' && data?.couponEditor && key === 'coupons')
        : marketing
          ? !['people', 'members'].includes(key)
          : key === 'results'),
  )
  const Panel = tabs.find(([key]) => key === tab)?.[3]
  function handleError(e) {
    if (e.message === 'login' || e.message === 'forbidden') return expired()
    const messages = {
      'invalid-code': a('Virheellinen tai vanhentunut koodi.', 'Invalid or expired code.'),
      'test-address': a('Käytä luotua testiosoitetta.', 'Use a generated test address.'),
      cooldown: a('Odota 30 sekuntia.', 'Wait 30 seconds.'),
      rate: a('Yritä viiden minuutin kuluttua.', 'Try again in five minutes.'),
      csv: a(
        'Tarkista CSV-tiedoston sarakkeet ja tiedot.',
        'Check the CSV headers, email addresses and dates.',
      ),
      changed: a(
        'Tiedot ovat muuttuneet. Päivitä ja tarkista tiedot.',
        'Records changed. Refresh and review your selection.',
      ),
      validation: a('Tarkista kentät ja päivämäärät.', 'Check the fields and date range.'),
      duplicate: a('Sähköposti on jo käytössä.', 'This email is already a member.'),
      unavailable: a('Kutsu ei ole enää käytettävissä.', 'This invitation is no longer available.'),
    }
    report(
      (messages[e.message] || a('Pyyntö epäonnistui.', 'Request failed. Please try again.')) +
        (e.row ? a(' Rivi ', ' Row ') + e.row : ''),
    )
  }
  function store(result) {
    setData((previous) => ({
      klubiPreview: previous?.klubiPreview,
      sharedKlubi: previous?.sharedKlubi,
      couponEditor: previous?.couponEditor,
      members: [],
      stays: [],
      programmes: [],
      coupons: [],
      invitations: [],
      ...result,
      role,
    }))
  }
  function clear() {
    lookup.current = ''
    // Wait for the first dashboard to establish membership scope before allowing lookup.
    if (data) store({})
    report('')
  }
  async function run(endpoint = '', body, reload = false) {
    setBusy(true)
    notify('')
    report('')
    try {
      const area = tab === 'members' ? 'members' : 'stays'
      const extended = area === 'members' && data?.klubiPreview
      const find = (query) =>
        extended ? request(path + '/klubi/lookup', query) : request(path + '/lookup', { ...query, area })
      const result = endpoint === '/lookup' ? await find(body) : await request(path + endpoint, body)
      if (endpoint === '/lookup') {
        lookup.current = extended && result.members.length ? { id: result.members[0].id } : body
        store(result)
      } else if (!endpoint || reload) {
        if (reception && tab !== 'coupons' && lookup.current) store(await find(lookup.current))
        else store(!endpoint ? result : await request(path))
      }
      return result
    } catch (e) {
      handleError(e)
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (reception) clear()
    run()
  }, [tab])
  const codes =
    data &&
    [
      ...new Set([
        ...(data.codes || []),
        ...[...data.programmes, ...data.stays, ...data.invitations].map((p) => p.code),
      ]),
    ].sort()
  const eventOptions = data && [
    ['*', a('Kaikki tapahtumat', 'All events')],
    ...codes.map((code) => {
      const title = data.programmes.find((p) => p.code === code)?.title
      return [code, title ? code + ' · ' + title : code || a('Ei koodia', 'No event code')]
    }),
  ]
  return (
    <div className="survey-admin" aria-busy={busy}>
      <div className="between">
        <h1>{a('Osallistujat ja kyselyt', 'Guests and surveys')}</h1>
        <button className="secondary" disabled={busy} onClick={() => run()}>
          <Icon name="RotateCcw" size={16} />
          {a('Päivitä', 'Refresh')}
        </button>
      </div>
      <p className="survey-context">
        {campus} ·{' '}
        {import.meta.env.MODE === 'phone'
          ? a(
              'Vain testitietoja. Muutokset tallentuvat tähän selaimeen. Sähköposteja ei lähetetä.',
              'Use fictional data only. Changes stay in this browser. No email is sent.',
            )
          : a(
              'Muutokset tallentuvat erillään oppaan luonnoksista.',
              'Changes are saved separately from guide drafts.',
            )}
      </p>
      <nav className="survey-nav" aria-label={a('Kyselytyökalut', 'Survey tools')}>
        {tabs.map(([key, icon, title]) => (
          <button
            key={key}
            aria-current={tab === key ? 'page' : undefined}
            disabled={busy}
            onClick={() => select(key)}
          >
            <Icon name={icon} size={18} />
            {title}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      <div role="status">{busy ? '…' : message}</div>
      {data && Panel && (
        <div inert={busy} className="survey-section">
          {reception && tab !== 'coupons' && (
            <Lookup key={tab} {...{ a, run, clear }} member={tab === 'members' && data.klubiPreview} />
          )}
          <Panel {...{ a, lang, campus, scope, data, run, notify, report, select, eventOptions, tab }} />
        </div>
      )}
    </div>
  )
}

const header = 'email,checkIn,checkOut,eventCode,tags'
const sample = header + '\naino@example.com,2026-12-23,2026-12-26,JOULU26,vip|business'
function People({ a, data, run, notify, report, select, eventOptions }) {
  const [csv, setCsv] = useState('')
  const [preview, setPreview] = useState()
  const [query, search] = useState('')
  const [event, filter] = useState('*')
  const [limit, setLimit] = useState(25)
  const [shown, show] = useState()
  const [invitation, open] = useState()
  useEffect(() => {
    show(null)
    open(null)
  }, [data])
  const file = useRef()
  const change = (value) => {
    setCsv(value)
    setPreview(null)
  }
  const guests = data.stays.filter(
    (p) =>
      (event === '*' || event === p.code) &&
      ((p.name || '') + ' ' + p.email + ' ' + p.code + ' ' + (p.tags || []).join(' '))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const counts = (r) =>
    r.count +
    (r.count === 1 ? a(' uusi vierailu', ' new stay') : a(' uutta vierailua', ' new stays')) +
    ' · ' +
    r.skipped +
    (r.skipped === 1
      ? a(' kaksoiskappale ohitettu', ' duplicate skipped')
      : a(' kaksoiskappaletta ohitettu', ' duplicates skipped'))
  async function check(save) {
    const result = await run('/import', { csv, save }, save)
    if (!result) return
    if (!save) return setPreview(result)
    notify(counts(result))
    file.current.value = ''
    change('')
    search('')
    filter('*')
  }
  async function remove(p) {
    if (
      !confirm(
        a(
          'Poistetaanko vierailu? Pääsy ohjelmaan ja kyselyyn päättyy. Vastaukset säilyvät.',
          'Remove this stay and revoke programme and survey access? Existing answers will remain.',
        ) +
          '\n' +
          p.email,
      )
    )
      return
    if (await run('/remove/' + p.id, {}, true)) show(null)
  }
  async function readFile(e) {
    const input = e.target.files[0]
    change('')
    if (!input) return
    if (input.size > 2000000) return report(a('Tiedosto on liian suuri.', 'File exceeds 2 MB.'))
    try {
      change(await input.text())
    } catch {
      report(a('Tiedostoa ei voitu lukea.', 'Could not read the file.'))
    }
  }
  return (
    <>
      <div className="editor-body">
        <div className="between">
          <h2>{a('Tuo vieraslista', 'Import guest list')}</h2>
          <a
            className="secondary"
            download="guests.csv"
            href={'data:text/csv;charset=utf-8,' + encodeURIComponent(header + '\r\n')}
          >
            <Icon name="Files" size={17} />
            {a('CSV-pohja', 'CSV template')}
          </a>
        </div>
        <p>
          {a(
            'Valitse UTF-8-tiedosto tai liitä taulukko otsikoineen. Enintään 5 000 riviä. Tapahtumakoodi yhdistää vieraan ohjelmaan. Sen voi jättää tyhjäksi.',
            'Choose a UTF-8 file or paste a table with headers. Up to 5,000 rows. The optional event code links a guest to a programme.',
          )}
        </p>
        <p>
          {a(
            'Älä lisää nimiä tai muistiinpanoja. Valinnaiset tunnisteet ovat vip, business, staff, group-a ja group-b. Erota ne pystyviivalla |.',
            'Omit names and notes. Optional tags are vip, business, staff, group-a and group-b. Separate tags with |.',
          )}
        </p>
        <input
          ref={file}
          type="file"
          accept=".csv,.tsv,.txt"
          aria-label={a('Vieraslista', 'Guest file')}
          onChange={readFile}
        />
        <label className="field">
          {a('Listan tiedot', 'Guest data')}
          <textarea value={csv} placeholder={sample} onChange={(e) => change(e.target.value)} />
        </label>
        {preview && (
          <p className="survey-note">
            {counts(preview)}
            <br />
            {preview.codes.filter(Boolean).join(' · ')}
          </p>
        )}
        <div className="between">
          <button
            className="primary"
            disabled={!csv.trim() || preview?.count === 0}
            onClick={() => check(!!preview)}
          >
            <Icon name={preview ? 'Upload' : 'Eye'} size={18} />
            {preview ? a('Tuo vieraat', 'Import guests') : a('Tarkista lista', 'Check list')}
          </button>
          {!data.role && !!data.stays.length && (
            <button onClick={() => select('courses')}>
              {a('Muokkaa ohjelmia', 'Manage programmes')}
              <Icon name="ArrowRight" size={18} />
            </button>
          )}
        </div>
      </div>
      <div className="editor-body">
        <h2>
          {a('Vierailut', 'Stays')} · {guests.length}
        </h2>
        {!data.role && (
          <div className="paired">
            <Field label={a('Hae vierasta', 'Find a guest')} type="search" value={query} onChange={search} />
            <Field label={a('Tapahtuma', 'Event')} options={eventOptions} value={event} onChange={filter} />
          </div>
        )}
        <p>
          {a(
            'Anna henkilökohtainen koodi vain kyseiselle vieraalle. Ohjelma näkyy tulo- ja lähtöpäivä mukaan lukien.',
            'Give each personal code only to its guest. Access includes the check-in and check-out days.',
          )}
        </p>
        {guests.map(
          (p, i) =>
            i < limit && (
              <div key={p.id} className="survey-row">
                <div>
                  {p.name ? (
                    <>
                      <strong>{p.name}</strong> · {p.email}
                    </>
                  ) : (
                    <strong>{p.email}</strong>
                  )}
                  <p>
                    {p.checkIn} – {p.checkOut} {p.code && ' · ' + p.code}
                  </p>
                </div>
                <GuestTags {...{ a, p, data, run }} />
                <div className="item-tools">
                  {p.code &&
                    (shown?.id === p.id ? (
                      <button className="secondary" onClick={() => show(null)}>
                        <code>{shown.access}</code>
                        <Icon name="EyeOff" size={16} />
                      </button>
                    ) : (
                      <button
                        className="secondary"
                        onClick={async () => {
                          const result = await run(
                            '/access/' + p.id,
                            data.role ? { email: p.email } : undefined,
                          )
                          if (result) show({ id: p.id, ...result })
                        }}
                      >
                        {a('Näytä koodi', 'Show code')}
                      </button>
                    ))}
                  {data.role &&
                    (invitation?.id === p.id ? (
                      <a className="secondary" target="_blank" rel="noreferrer" href={invitation.path}>
                        {a('Avaa kutsu', 'Open invitation')}
                      </a>
                    ) : (
                      <button
                        className="secondary"
                        onClick={async () => {
                          const mail = await run('/invitation/' + p.id, { email: p.email })
                          if (mail) open({ id: p.id, ...mail })
                        }}
                      >
                        {a('Hae testikutsu', 'Find test invitation')}
                      </button>
                    ))}
                  <button
                    className="tool"
                    aria-label={a('Poista vierailu', 'Remove stay') + ' · ' + p.email}
                    onClick={() => remove(p)}
                  >
                    <Icon name="Trash2" size={18} />
                  </button>
                </div>
              </div>
            ),
        )}
        {guests.length > limit && (
          <button onClick={() => setLimit(limit + 25)}>{a('Näytä lisää', 'Show more')}</button>
        )}
      </div>
    </>
  )
}
const blank = { code: '', title: '', body: { fi: '', en: '', sv: '' }, url: '', visible: true }
function Programmes({ a, data, scope, run, notify, select }) {
  const [selected, choose] = useState('')
  const initial = { ...blank, visible: !data.role }
  const [form, set] = useState(initial)
  const unused = [
    ...new Set(
      (data.codes || data.stays.map((p) => p.code)).filter(
        (code) => code && !data.programmes.some((p) => p.code === code),
      ),
    ),
  ]
  function edit(p) {
    choose(p?.code || '')
    set(p || initial)
  }
  async function save(e) {
    e.preventDefault()
    if (invalidPlanner(form.planner)) return
    if (!selected && data.programmes.some((p) => p.code === form.code.trim().toUpperCase()))
      return notify(
        a(
          'Valitse olemassa oleva ohjelma luettelosta.',
          'Select the existing programme from the list to edit it.',
        ),
      )
    if (await run('/programme', form, true)) {
      edit()
      notify(a('Ohjelma tallennettu.', 'Programme saved.'))
    }
  }
  return (
    <>
      <div className="editor-body">
        <div className="between">
          <h2>{a('Kurssit ja leirit', 'Courses and camps')}</h2>
          <button className="secondary" onClick={() => edit()}>
            <Icon name="Plus" size={16} />
            {a('Uusi ohjelma', 'New programme')}
          </button>
        </div>
        <p>
          {a(
            'Käytä samaa koodia kuin vieraslistassa. Käytä eri koodia jokaiselle tapahtumalle.',
            'Use the same code as the guest list and a different code for each event.',
          )}
        </p>
        {data.programmes.map((p) => (
          <button
            key={p.code}
            className="survey-row"
            aria-pressed={selected === p.code}
            onClick={() => edit(p)}
          >
            <span>
              {p.title} · {p.code}
              {p.planner?.enabled && (
                <small>
                  {' '}
                  · {a('Aktiviteetit', 'Activities')} ({p.planner.activities.length})
                </small>
              )}
            </span>
            <span>
              {p.visible ? a('Näkyvissä', 'Visible') : a('Piilotettu', 'Hidden')}{' '}
              <Icon name="SquarePen" size={16} />
            </span>
          </button>
        ))}
        {!!unused.length && (
          <div className="item-tools">
            {a('Ohjelma puuttuu', 'No programme yet')}
            {unused.map((code) => (
              <button
                className="secondary"
                key={code}
                onClick={() => {
                  choose('')
                  set({ ...initial, code })
                }}
              >
                + {code}
              </button>
            ))}
          </div>
        )}
      </div>
      <form className="editor-body" onSubmit={save}>
        <h2>{selected || a('Uusi ohjelma', 'New programme')}</h2>
        <div className="paired">
          <Field
            label={a('Tapahtumakoodi', 'Event code')}
            value={form.code}
            required
            maxLength={64}
            disabled={!!selected}
            placeholder="JOULU26"
            onChange={(code) => set({ ...form, code })}
          />
          <Field
            label={a('Tapahtuman nimi', 'Event name')}
            value={form.title}
            required
            maxLength={120}
            placeholder="Joulu Pajulahdessa"
            onChange={(title) => set({ ...form, title })}
          />
        </div>
        <p>
          {a(
            'Kirjoita ohjelma vähintään suomeksi tai englanniksi.',
            'Enter programme details in Finnish or English at minimum.',
          )}
        </p>
        <div className="survey-fields">
          {['fi', 'en', 'sv'].map((lang) => (
            <label className="field" key={lang}>
              {a('Ohjelma', 'Programme') + ' ' + lang.toUpperCase()}
              <textarea
                lang={lang}
                value={form.body[lang]}
                maxLength={6000}
                onChange={(e) => set({ ...form, body: { ...form.body, [lang]: e.target.value } })}
              />
            </label>
          ))}
        </div>
        <Field
          type="url"
          pattern="https://.+"
          label={a('Ohjelmalinkki (valinnainen)', 'Programme link (optional)')}
          value={form.url}
          placeholder="https://"
          onChange={(url) => set({ ...form, url })}
        />
        {data.role ? (
          <p>
            {form.visible
              ? a(
                  'Julkaisijan on piilotettava ohjelma ennen muokkausta.',
                  'Ask the publisher to unpublish before editing.',
                )
              : a(
                  'Julkaisija tarkistaa luonnoksen ennen julkaisua.',
                  'The publisher reviews the draft before release.',
                )}
          </p>
        ) : (
          <label>
            <input
              type="checkbox"
              className="contact-check"
              checked={form.visible}
              onChange={(e) => set({ ...form, visible: e.target.checked })}
            />
            {a('Näytä osallistujille vierailun aikana', 'Show to participants during their stay')}
          </label>
        )}
        <PlannerEditor
          key={selected}
          {...{ a, scope }}
          value={form.planner}
          onChange={(planner) => set({ ...form, planner })}
        />
        <div className="between">
          <button
            className="primary"
            disabled={
              !!(data.role && form.visible) ||
              invalidPlanner(form.planner) ||
              (!form.body.fi.trim() && !form.body.en.trim())
            }
          >
            {a('Tallenna ohjelma', 'Save programme')}
          </button>
          <button type="button" onClick={() => select('compose')}>
            {a('Uusi kutsu', 'New invitation')}
            <Icon name="ArrowRight" size={18} />
          </button>
        </div>
      </form>
    </>
  )
}
