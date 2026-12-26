import React, { useEffect, useRef, useState } from 'react'
import { Icon, Lang, request, standardLogo } from './common'
import {
  EditorContext,
  Field,
  Tool,
  Pages,
  Points,
  Media,
  Categories,
  Navigation,
  Shared,
  Codes,
} from './Editors'
import './admin.css'
import SurveyAdmin from './SurveyAdmin'

function Login({ setup, onSuccess, a }) {
  const [password, setPassword] = useState(''),
    [code, setCode] = useState(''),
    [error, fail] = useState('')
  async function login(e) {
    e.preventDefault()
    try {
      await request('login', { password, code })
      onSuccess()
    } catch (err) {
      fail(
        err.message === 'rate'
          ? a('Yritä uudelleen viiden minuutin kuluttua.', 'Try again in five minutes.')
          : a(
              'Tarkista salasana ja mahdollinen asennuskoodi.',
              'Check your password and setup code, if required.',
            ),
      )
    }
  }
  return (
    <div className="signin">
      <form onSubmit={login}>
        <Icon name="LockKeyhole" size={31} />
        <h1>
          {setup
            ? a('Luo ylläpitotili', 'Set up staff access')
            : a('Ylläpidon kirjautuminen', 'Staff sign in')}
        </h1>
        {setup && (
          <>
            <p>
              {a(
                'Kopioi kertakäyttöinen koodi palvelimen tiedostosta',
                'Copy the one-time code from the server file',
              )}{' '}
              <code>data/admin-setup.txt</code>.{' '}
              {a('Valitse vähintään 12 merkin salasana.', 'Choose at least 12 characters for the password.')}
            </p>
            <Field
              label={a('Asennuskoodi', 'Setup code')}
              type="password"
              autoComplete="one-time-code"
              value={code}
              onChange={setCode}
              required
            />
          </>
        )}
        <Field
          label={a('Salasana', 'Password')}
          type="password"
          autoComplete={setup ? 'new-password' : 'current-password'}
          value={password}
          onChange={setPassword}
          minLength={12}
          maxLength={256}
          required
        />
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary">
          {setup ? a('Luo tili', 'Create account') : a('Kirjaudu', 'Sign in')}
          <Icon name="ArrowRight" />
        </button>
      </form>
    </div>
  )
}
function missingTranslations(doc) {
  let count = 0
  JSON.stringify(doc, (k, v) => {
    if (v?.fi !== undefined && v?.en !== undefined && !!v.fi.trim() !== !!v.en.trim()) count++
    return v
  })
  return count
}
function Preview({ scope, a, close, lang }) {
  const ref = useRef()
  const [mobile, setMobile] = useState(true)
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog className="preview" ref={ref} onCancel={close}>
      <div className="between">
        <div className="item-tools">
          <Tool
            icon="Smartphone"
            label={a('Puhelin', 'Mobile')}
            aria-pressed={mobile}
            onClick={() => setMobile(true)}
          />
          <Tool
            icon="Monitor"
            label={a('Tietokone', 'Desktop')}
            aria-pressed={!mobile}
            onClick={() => setMobile(false)}
          />
        </div>
        <Tool icon="X" label={a('Sulje', 'Close')} onClick={close} />
      </div>
      <iframe
        title={a('Luonnos', 'Draft')}
        className={mobile ? 'phone' : ''}
        src={'/preview/' + (scope === 'shared' ? '' : scope) + '?lang=' + lang}
      />
    </dialog>
  )
}
function Studio({ a, lang, expired }) {
  const [scope, setScope] = useState('pajulahti'),
    [section, setSection] = useState(location.pathname.startsWith('/admin/surveys') ? 'surveys' : 'pages')
  const [state, setState] = useState(null),
    [dirty, mark] = useState(false),
    [busy, lock] = useState(false)
  const [status, notify] = useState(''),
    [error, report] = useState(''),
    [preview, showPreview] = useState(false)
  const doc = state?.draft
  const missing = doc ? missingTranslations(doc) : 0
  const t = (v) => v?.[lang] || v?.fi || v?.en || ''
  const allowLoss = () =>
    !dirty || confirm(a('Hylätäänkö tallentamattomat muutokset?', 'Discard unsaved changes?'))
  function change(patch) {
    mark(true)
    notify('')
    report('')
    setState((s) => ({ ...s, draft: { ...s.draft, ...patch } }))
  }
  function handleError(err) {
    if (err.message === 'login') return expired()
    const msgs = {
      conflict: a(
        'Luonnosta on muokattu muualla. Lataa sivu uudelleen.',
        'Another editor changed this draft. Reload before editing again.',
      ),
      eventLink: a(
        'Tarkista Kurssit ja tapahtumat. Lisää jokaiseen näkyvään korttiin verkkosivun osoite. PDF-linkki ei käy.',
        'Check Courses and events. Each visible card needs a web page URL. Direct PDF links cannot be published.',
      ),
      structure: a(
        'Pidä etusivu, valikko ja kartta näkyvissä.',
        'Keep the home page, navigation and map visible.',
      ),
      validation: a('Tarkista kentät, linkit ja GPS-tiedot.', 'Check required fields, links and GPS values.'),
    }
    report(
      msgs[err.message] || a('Pyyntö epäonnistui. Yritä uudelleen.', 'Request failed. Please try again.'),
    )
  }
  useEffect(() => {
    let current = true
    setState(null)
    report('')
    notify('')
    mark(false)
    request('docs/' + scope)
      .then((r) => {
        if (current) setState(r)
      })
      .catch(handleError)
    return () => {
      current = false
    }
  }, [scope])
  useEffect(() => {
    if (!dirty) return
    const guard = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  async function send(action, rev) {
    if (
      action === 'restore' &&
      !confirm(
        a(
          'Korvataanko luonnos tällä versiolla? Julkinen opas ei muutu.',
          'Replace the draft with this version? The live guide will stay unchanged.',
        ),
      )
    )
      return
    if (
      action === 'publish' &&
      !confirm(
        (missing ? a('Puuttuvia käännöksiä: ', 'Missing translations: ') + missing + '. ' : '') +
          a('Julkaistaanko muutokset vieraille?', 'Publish changes for guests?'),
      )
    )
      return
    lock(true)
    notify('')
    report('')
    try {
      const next = await request('docs/' + scope + '/' + action, {
        version: state.version,
        draft: doc,
        rev,
      })
      setState(next)
      mark(false)
      notify(
        action === 'publish'
          ? a('Julkaistu', 'Published')
          : action === 'restore'
            ? a('Versio palautettu luonnokseksi', 'Version restored to draft')
            : a('Luonnos tallennettu', 'Draft saved'),
      )
      return true
    } catch (err) {
      handleError(err)
      return false
    } finally {
      lock(false)
    }
  }
  const shared = scope === 'shared'
  const tabs = [
    ...(shared
      ? [['shared', 'Languages', a('Yhteiset tekstit', 'Shared labels'), Shared]]
      : [
          ['pages', 'Files', a('Sivut ja kortit', 'Pages and cards'), Pages],
          ['nav', 'Menu', a('Kampus ja valikko', 'Campus and menu'), Navigation],
          ['places', 'MapPinned', a('Karttakohteet', 'Map points'), Points],
          ['categories', 'Layers', a('Karttamerkit', 'Map legend'), Categories],
          ['media', 'Image', a('Kuvat', 'Media'), Media],
          ['codes', 'Grid2X2', a('QR-koodit', 'QR codes'), Codes],
          ['surveys', 'Mail', a('Osallistujat ja kyselyt', 'Guests and surveys')],
        ]),
    ['history', 'History', a('Versiohistoria', 'History')],
  ]
  const current = tabs.find((i) => i[0] === section) || tabs[0],
    Panel = current[3]
  const scopeList = [
    ['pajulahti', 'Pajulahti'],
    ['kisakallio', 'Kisakallio'],
    ['shared', a('Yhteinen sisältö', 'Shared content')],
  ]
  return (
    <EditorContext.Provider value={{ a, t, doc, change, scope, report }}>
      <div className="studio">
        <aside>
          <Field
            label={a('Muokattava sisältö', 'Editing')}
            value={scope}
            options={scopeList}
            disabled={busy}
            onChange={(id) => {
              if (allowLoss()) {
                setScope(id)
                setSection(id === 'shared' ? 'shared' : 'pages')
              }
            }}
          />
          <nav>
            {tabs.map(([id, icon, label]) => (
              <button
                key={id}
                onClick={() => setSection(id)}
                aria-current={current[0] === id ? 'page' : undefined}
              >
                <Icon name={icon} size={19} />
                {label}
              </button>
            ))}
          </nav>
          <a className="live-link" target="_blank" rel="noreferrer" href={'/' + (shared ? '' : scope)}>
            <Icon name="ExternalLink" size={17} />
            {a('Avaa vierasopas', 'Open live guide')}
          </a>
          <button
            onClick={async () => {
              if (allowLoss()) {
                await request('logout', {})
                expired()
              }
            }}
          >
            <Icon name="LogOut" size={18} />
            {a('Kirjaudu ulos', 'Sign out')}
          </button>
        </aside>
        <main>
          {section === 'surveys' ? (
            <SurveyAdmin
              key={scope}
              {...{ a, lang, scope, expired }}
              campus={scopeList.find((i) => i[0] === scope)[1]}
            />
          ) : (
            <>
              <div className="publish-bar">
                <div className="between">
                  <h1>{scopeList.find((i) => i[0] === scope)[1]}</h1>
                  <div className="tools">
                    <button
                      className="secondary"
                      disabled={!doc || busy}
                      onClick={async () => {
                        if (!dirty || (await send('save'))) showPreview(true)
                      }}
                    >
                      <Icon name="Eye" size={18} />
                      {a('Esikatsele', 'Preview')}
                    </button>
                    <button className="secondary" disabled={!doc || busy} onClick={() => send('save')}>
                      <Icon name="Save" size={18} />
                      {a('Tallenna luonnos', 'Save draft')}
                    </button>
                    <button className="primary" disabled={!doc || busy} onClick={() => send('publish')}>
                      <Icon name="Upload" size={18} />
                      {a('Julkaise', 'Publish')}
                    </button>
                  </div>
                </div>
                <div className="status" role="status">
                  {busy ? (
                    '…'
                  ) : error ? (
                    <span role="alert">{error}</span>
                  ) : dirty ? (
                    a('Tallentamattomia muutoksia', 'Unsaved changes')
                  ) : (
                    status || a('Luonnos', 'Draft')
                  )}
                  {!!missing && (
                    <span className="warn">
                      {a('Puuttuvia käännöksiä', 'Missing translations')} · {missing}
                    </span>
                  )}
                </div>
              </div>
              {shared && (
                <p className="notice">
                  {a('Nämä muutokset koskevat molempia kampuksia.', 'Changes here affect both campuses.')}
                </p>
              )}
              {doc && (
                <div inert={busy} className="editor-body" key={scope + section}>
                  {Panel ? (
                    <Panel />
                  ) : (
                    <>
                      <h2>{current[2]}</h2>
                      {state.history.map(({ rev, created }, i) => (
                        <div className="between revision" key={rev}>
                          <span>
                            #{rev} · {new Date(created).toLocaleString(lang === 'fi' ? 'fi-FI' : 'en-GB')}
                            {!i && <b> · {a('Julkinen', 'Live')}</b>}
                          </span>
                          <button className="secondary" onClick={() => send('restore', rev)}>
                            <Icon name="RotateCcw" size={17} />
                            {a('Palauta luonnokseksi', 'Restore to draft')}
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>
      {preview && <Preview scope={scope} a={a} lang={lang} close={() => showPreview(false)} />}
    </EditorContext.Provider>
  )
}
export default function Admin() {
  const [lang, setLang] = useState(localStorage.getItem('staff.language') || 'fi')
  const design = lang === 'en' ? 'paper' : 'glass'
  const [session, setSession] = useState()
  const a = (fi, en) => (lang === 'en' ? en : fi)
  const reload = () =>
    request('session')
      .then(setSession)
      .catch(() => setSession({ failed: true }))
  useEffect(() => {
    reload()
  }, [])
  useEffect(() => {
    localStorage.setItem('staff.language', lang)
    document.documentElement.lang = lang
    document.title = a('Ylläpito', 'Staff') + ' · 3K'
  }, [lang])
  return (
    <div className="staff" data-design={design}>
      <header>
        <div className="between">
          <a href="/">
            <img src={standardLogo(design)} width="147" alt="Kolmen kampuksen urheiluopisto" />
          </a>
          <Lang staff {...{ lang, setLang }} />
        </div>
      </header>
      {session?.failed ? (
        <div className="center">
          <button onClick={reload}>{a('Yritä uudelleen', 'Try again')}</button>
        </div>
      ) : (
        session &&
        (session.logged ? (
          <Studio {...{ a, lang }} expired={reload} />
        ) : (
          <Login a={a} setup={session.setup} onSuccess={reload} />
        ))
      )}
    </div>
  )
}
