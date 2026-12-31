import React, { useEffect, useRef, useState } from 'react'
import { Icon } from './common'
import { Field } from './Editors'
import { helsinkiMinute, instant, splitTags, status, neutralTags } from '../couponRules'
import './couponAdmin.css'
import { KlubiImport, MemberProfile } from './KlubiAdmin'

function TagField({ a, data, value, set, forCoupon = false }) {
  const options = neutralTags
  const selected = splitTags(value)
  return (
    <div className="tag-field">
      {data.role ? (
        <b>
          {forCoupon ? a('Kohderyhmän tunnisteet', 'Target tags') : a('Sisäiset tunnisteet', 'Internal tags')}
        </b>
      ) : (
        <Field
          label={
            forCoupon ? a('Kohderyhmän tunnisteet', 'Target tags') : a('Sisäiset tunnisteet', 'Internal tags')
          }
          value={value}
          placeholder="vip, business"
          onChange={set}
        />
      )}
      <div>
        {options.slice(0, 20).map((tag) => (
          <button
            type="button"
            key={tag}
            aria-pressed={selected.includes(tag)}
            onClick={() =>
              set(
                (selected.includes(tag) ? selected.filter((v) => v !== tag) : [...selected, tag]).join(', '),
              )
            }
          >
            <Icon name={selected.includes(tag) ? 'Check' : 'Plus'} size={15} />
            {tag}
          </button>
        ))}
      </div>
      <p>
        {forCoupon
          ? a(
              'Yksikin valituista tunnisteista riittää kohderyhmän sisällä.',
              'Anyone in the selected audience with at least one of these tags qualifies.',
            )
          : a('Valitse vain tarpeelliset tunnisteet.', 'Choose only the tags you need.')}
      </p>
    </div>
  )
}

export function GuestTags({ a, data, p, run }) {
  const [value, set] = useState(null)
  const [error, report] = useState(false)
  const tags = p.tags || []
  return (
    <div className="guest-tags">
      {value === null ? (
        <button className="secondary" onClick={() => set(tags.join(', '))}>
          <Icon name="LockKeyhole" size={16} />
          {tags.join(' · ') || a('Tunnisteet', 'Tags')}
        </button>
      ) : (
        <>
          <TagField {...{ a, data, value, set }} />
          {error && <p role="alert">{a('Tarkista tunnisteiden muoto.', 'Check your tags.')}</p>}
          <div className="item-tools">
            <button
              className="primary"
              onClick={async () => {
                if (await run('/tags/' + p.id, { tags: splitTags(value) }, true)) {
                  set(null)
                  report(false)
                } else report(true)
              }}
            >
              {a('Tallenna tunnisteet', 'Save tags')}
            </button>
            <button
              onClick={() => {
                set(null)
                report(false)
              }}
            >
              {a('Peruuta', 'Cancel')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

const newMember = { email: '', tags: '' }
export function Members({ a, data, run, notify, scope, lang }) {
  const [form, set] = useState(newMember)
  const [issued, show] = useState()
  const [query, search] = useState('')
  const [limit, more] = useState(25)
  const editor = useRef()
  const list = data.members.filter((m) =>
    (m.email + ' ' + m.tags.join(' ')).toLowerCase().includes(query.trim().toLowerCase()),
  )
  function edit(m) {
    set(m ? { id: m.id, email: m.email, tags: m.tags.join(', ') } : newMember)
    show(null)
    editor.current.scrollIntoView({ block: 'start' })
  }
  async function save(e) {
    e.preventDefault()
    const result = await run('/member', { ...form, tags: splitTags(form.tags) }, true)
    if (!result) return
    if (result.access) show({ access: result.access, email: form.email })
    set(newMember)
    notify(a('Klubi-jäsen tallennettu.', 'Klubi member saved.'))
  }
  return (
    <>
      {data.klubiPreview && (
        <>
          {list.map(
            (m) =>
              m.managed && (
                <MemberProfile
                  key={m.id + '-' + m.profile.revision}
                  {...{ m, a, run, notify, scope, lang }}
                />
              ),
          )}
          <KlubiImport {...{ a, run, scope }} />
        </>
      )}
      <form className="editor-body" onSubmit={save} ref={editor}>
        <h2>{form.id ? a('Muokkaa jäsentä', 'Edit member') : a('Uusi Klubi-jäsen', 'New Klubi member')}</h2>
        <p>
          {data.role && !data.sharedKlubi
            ? a(
                'Jäsenyys ja tunnisteet koskevat vain tätä kampusta.',
                'Membership and tags apply only to this campus.',
              )
            : a(
                'Jäsenyys ja sen tunnisteet ovat yhteisiä molemmille kampuksille.',
                'Membership and its tags apply across both campuses.',
              )}
          {data.sharedKlubi && (
            <>
              {' '}
              {a('Yhteistä jäsenyyttä ei voi poistaa täällä.', 'Shared memberships cannot be removed here.')}
            </>
          )}
        </p>
        <div className="paired">
          <Field
            label={a('Sähköposti', 'Email')}
            type="email"
            required
            disabled={!!form.id}
            value={form.email}
            onChange={(email) => set({ ...form, email })}
          />
        </div>
        <TagField {...{ a, data }} value={form.tags} set={(tags) => set({ ...form, tags })} />
        <div className="between">
          <button className="primary">
            {form.id ? a('Tallenna jäsen', 'Save member') : a('Lisää jäsen', 'Add member')}
          </button>
          {form.id && (
            <button type="button" onClick={() => edit()}>
              {a('Peruuta', 'Cancel')}
            </button>
          )}
        </div>
        {issued && (
          <div className="survey-note" role="status">
            <p>
              {issued.email} ·{' '}
              {a(
                'Jäsenkoodi näytetään vain kerran. Anna se vain jäsenelle.',
                'Shown once. Give this code only to the member.',
              )}
            </p>
            <code>{issued.access}</code>
            <button type="button" onClick={() => show(null)}>
              {a('Piilota', 'Hide')}
            </button>
          </div>
        )}
      </form>
      <div className="editor-body">
        <h2>
          {a('Klubi-jäsenet', 'Klubi members')} · {list.length}
        </h2>
        {!data.role && (
          <Field
            label={a('Hae jäsentä tai tunnistetta', 'Find member or tag')}
            type="search"
            value={query}
            onChange={search}
          />
        )}
        {list.slice(0, limit).map((m) => (
          <div className="survey-row" key={m.id}>
            <div>
              {m.name ? (
                <>
                  <strong>{m.name}</strong> · {m.email}
                </>
              ) : (
                <strong>{m.email}</strong>
              )}
              <p>{m.tags.join(' · ')}</p>
            </div>
            <div className="item-tools">
              <button className="secondary" onClick={() => edit(m)}>
                {a('Muokkaa', 'Edit')}
              </button>
              {!m.managed && (
                <>
                  <button
                    onClick={async () => {
                      if (
                        !confirm(
                          a(
                            'Luodaanko uusi koodi ja suljetaanko jäsenen istunnot?',
                            'Replace the code and sign this member out?',
                          ),
                        )
                      )
                        return
                      const result = await run('/rotate/' + m.id, {})
                      if (result) {
                        edit()
                        show({ email: m.email, access: result.access })
                      }
                    }}
                  >
                    {a('Uusi koodi', 'Replace code')}
                  </button>
                  {!data.sharedKlubi && (
                    <button
                      className="tool"
                      aria-label={a('Poista jäsen', 'Remove member') + ' · ' + m.email}
                      onClick={async () => {
                        if (
                          confirm(
                            (data.role
                              ? a('Poistetaanko jäsen tältä kampukselta?', 'Remove member from this campus?')
                              : a(
                                  'Poistetaanko jäsen molemmilta kampuksilta?',
                                  'Remove member from both campuses?',
                                )) +
                              ' ' +
                              m.email,
                          ) &&
                          (await run('/remove-member/' + m.id, {}, true))
                        )
                          edit()
                      }}
                    >
                      <Icon name="Trash2" size={18} />
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
        {list.length > limit && (
          <button onClick={() => more(limit + 25)}>{a('Näytä lisää', 'Show more')}</button>
        )}
      </div>
    </>
  )
}

const empty = { fi: '', en: '', sv: '' }
const blank = () => ({
  title: empty,
  terms: empty,
  code: '',
  benefit: '',
  from: helsinkiMinute(new Date()),
  until: '',
  tags: '',
  audience: 'public',
  event: '',
  enabled: true,
})
export function Coupons({ a, data, run, notify, eventOptions }) {
  const initial = () => ({ ...blank(), enabled: !data.role })
  const [form, set] = useState(initial)
  const [lang, change] = useState(a('fi', 'en'))
  const [now, tick] = useState(Date.now)
  const editor = useRef()
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [])
  const options = [
    ['public', a('Julkinen · näkyy kaikille', 'Public · visible to everyone')],
    ['member', a('Klubi-jäsenet', 'Klubi members')],
    ['event', a('Tapahtuman osallistujat', 'Event participants')],
    ['tagged', a('Tunnisteet · jäsenet tai osallistujat', 'Tagged members or participants')],
  ]
  const labels = {
    paused: a('Tauolla', 'Paused'),
    ended: a('Päättynyt', 'Ended'),
    scheduled: a('Ajastettu', 'Scheduled'),
    active: a('Näkyvissä', 'Live'),
  }
  function edit(rule) {
    set(rule ? { ...rule, tags: rule.tags.join(', ') } : initial())
    change(a('fi', 'en'))
    editor.current.scrollIntoView({ block: 'start' })
  }
  function field(key) {
    return { value: form[key], onChange: (v) => set({ ...form, [key]: v }) }
  }
  const from = instant(form.from)
  const badDate = !Number.isFinite(from) || (form.until && !(instant(form.until) > from))
  const missingTags = form.audience === 'tagged' && !splitTags(form.tags).length
  async function save(e) {
    e.preventDefault()
    if (badDate || missingTags) return
    if (await run('/coupon', { ...form, tags: splitTags(form.tags) }, true)) {
      notify(a('Kuponki tallennettu.', 'Coupon saved.'))
      set(initial())
      tick(Date.now())
      editor.current.closest('.survey-admin').scrollIntoView({ block: 'start' })
    }
  }
  return (
    <>
      <div className="editor-body">
        <div className="between">
          <h2>
            {a('Kupongit', 'Coupons')} · {data.coupons.length}
          </h2>
          <button className="secondary" onClick={() => edit()}>
            <Icon name="Plus" size={16} />
            {a('Uusi kuponki', 'New coupon')}
          </button>
        </div>
        {data.coupons.map((c) => (
          <button
            className="survey-row coupon-admin-row"
            key={c.id}
            aria-pressed={form.id === c.id}
            onClick={() => edit(c)}
          >
            <span>
              <strong>
                {a(c.title.fi, c.title.en) || c.title.fi || c.title.en} · {c.benefit}
              </strong>
              <small>
                {options.find((o) => o[0] === c.audience)[1]} {c.event && c.event !== '*' ? c.event : ''}{' '}
                {c.tags.length ? '· ' + c.tags.join(', ') : ''}
              </small>
              <small>
                {c.from.replace('T', ' ')} {c.until && ' – ' + c.until.replace('T', ' ')}
              </small>
            </span>
            <span data-state={status(c, now)}>
              {labels[status(c, now)]} <Icon name="SquarePen" size={15} />
            </span>
          </button>
        ))}
      </div>
      <form className="editor-body" ref={editor} onSubmit={save}>
        <h2>{form.id ? a('Muokkaa kuponkia', 'Edit coupon') : a('Luo kuponki', 'Create coupon')}</h2>
        <div className="item-tools">
          {['fi', 'en', 'sv'].map((code) => (
            <button
              key={code}
              type="button"
              aria-pressed={code === lang}
              className={lang === code ? 'primary' : 'secondary'}
              onClick={() => change(code)}
            >
              {code.toUpperCase()}
            </button>
          ))}
        </div>
        <Field
          label={a('Otsikko', 'Title') + ' ' + lang.toUpperCase()}
          value={form.title[lang]}
          maxLength={110}
          onChange={(v) => set({ ...form, title: { ...form.title, [lang]: v } })}
        />
        <label className="field">
          {a('Kuvaus ja ehdot', 'Description and conditions') + ' ' + lang.toUpperCase()}
          <textarea
            value={form.terms[lang]}
            maxLength={1600}
            onChange={(e) => set({ ...form, terms: { ...form.terms, [lang]: e.target.value } })}
          />
        </label>
        <p>
          {a(
            'Kirjoita otsikko vähintään suomeksi tai englanniksi.',
            'Enter a title in Finnish or English at minimum.',
          )}
        </p>
        <div className="paired">
          <Field
            label={a('Etu', 'Benefit')}
            required
            placeholder="−15 %"
            maxLength={50}
            {...field('benefit')}
          />
          <Field
            label={a('Kuponkikoodi (valinnainen)', 'Coupon code (optional)')}
            maxLength={80}
            {...field('code')}
          />
        </div>
        <h3>{a('Kohderyhmä', 'Audience')}</h3>
        <Field
          label={a('Näytä kuponki', 'Show coupon to')}
          options={options}
          value={form.audience}
          onChange={(audience) =>
            set({
              ...form,
              audience,
              event: audience === 'event' ? '*' : '',
              tags: audience === 'public' ? '' : form.tags,
            })
          }
        />
        {form.audience === 'public' && data.publicRequiresLogin && (
          <p>
            {a(
              'Kaikki näkevät edun. Kupongin koodi ja kertakäyttö edellyttävät Klubi-kirjautumista.',
              'Everyone can see the offer. Members must sign in to see the code and use it once per account.',
            )}
          </p>
        )}
        {form.audience === 'event' && (
          <Field
            label={a('Tapahtuma', 'Event')}
            options={eventOptions.filter(([code]) => code)}
            {...field('event')}
          />
        )}
        {form.audience !== 'public' && (
          <TagField {...{ a, data }} forCoupon value={form.tags} set={(tags) => set({ ...form, tags })} />
        )}
        {missingTags && (
          <p role="alert">{a('Valitse vähintään yksi tunniste.', 'Choose at least one tag.')}</p>
        )}
        <h3>{a('Ajastus · Suomen aika', 'Schedule · Helsinki time')}</h3>
        <div className="paired">
          <Field label={a('Julkaise', 'Publish')} required type="datetime-local" {...field('from')} />
          <Field
            label={a('Poista näkyvistä (valinnainen)', 'Unpublish (optional)')}
            type="datetime-local"
            {...field('until')}
          />
        </div>
        {badDate && (
          <p role="alert">
            {a(
              'Tarkista ajat. Päättymisajan on oltava julkaisuajan jälkeen.',
              'Check the times. Unpublish must be after publish.',
            )}
          </p>
        )}
        {data.role ? (
          <p>
            {form.enabled
              ? a(
                  'Julkaisijan on piilotettava kuponki ennen muokkausta.',
                  'Ask the publisher to unpublish before editing.',
                )
              : a(
                  'Julkaisija tarkistaa kupongin ennen julkaisua.',
                  'The publisher reviews the coupon before release.',
                )}
          </p>
        ) : (
          <label>
            <input
              className="contact-check"
              type="checkbox"
              checked={form.enabled}
              onChange={(e) => set({ ...form, enabled: e.target.checked })}
            />
            {a('Näytä ajastuksen mukaisesti', 'Enable scheduled display')}
          </label>
        )}
        <div className="between">
          <button
            className="primary"
            disabled={
              !!(data.role && form.enabled) ||
              !!badDate ||
              missingTags ||
              (!form.title.fi.trim() && !form.title.en.trim())
            }
          >
            {a('Tallenna kuponki', 'Save coupon')}
          </button>
          {form.id && data.role !== 'staging-admin' && !(data.role && form.enabled) && (
            <button
              type="button"
              onClick={async () => {
                if (
                  confirm(a('Poistetaanko kuponki?', 'Delete coupon?')) &&
                  (await run('/remove-coupon/' + form.id, {}, true))
                )
                  edit()
              }}
            >
              <Icon name="Trash2" size={17} />
              {a('Poista kuponki', 'Delete coupon')}
            </button>
          )}
        </div>
      </form>
    </>
  )
}
