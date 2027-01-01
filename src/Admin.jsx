import React, { useEffect, useRef, useState } from 'react'
import { Icon, Lang, request, standardLogo, readStaffLanguage } from './common'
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
import { Releases } from './PilotStaff'
import AssistantEdits, { useSnapshots } from './AssistantEdits'
import { TranslationReview, translationReport } from './Translations'
import { instituteName } from '../guideTranslations'
import { issueText } from './TranslationSettings'
import Readiness from './Readiness'
import { chooseCampus, continueSwitch } from './adminSwitch'

function Login({ setup, onSuccess, a, campus, named, mfa, sharedStaff }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState(''),
    [code, setCode] = useState(''),
    [otp, setOtp] = useState(''),
    [error, fail] = useState('')
  async function login(e) {
    e.preventDefault()
    try {
      await request('login', { password, code, ...(named && { username }), ...(mfa && { otp }) })
      onSuccess()
    } catch (err) {
      fail(
        err.message === 'rate'
          ? a('Yritä uudelleen viiden minuutin kuluttua.', 'Try again in five minutes.')
          : mfa
            ? a(
                'Tarkista käyttäjätunnus, salasana ja koodit. Käytä uutta vahvistuskoodia.',
                'Check your username, password and codes. Use a fresh authenticator code.',
              )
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
        {sharedStaff && (
          <p>
            {a(
              'Yksi henkilökuntatunnus ja sama vahvistussovelluksen tili molemmille kampuksille. Käytä joka kerta uutta koodia.',
              'Use the same staff account and authenticator for both campuses. Enter a fresh code each time.',
            )}
          </p>
        )}
        {named && (
          <>
            <Field
              label={sharedStaff ? a('Työsähköposti', 'Work email') : a('Käyttäjätunnus', 'Username')}
              autoComplete="username"
              value={username}
              onChange={setUsername}
              required
            />
            <Field
              label={a('Asennuskoodi ensimmäisellä kirjautumiskerralla', 'Setup code for first sign-in')}
              type="password"
              autoComplete={mfa ? 'off' : 'one-time-code'}
              value={code}
              onChange={setCode}
            />
          </>
        )}
        {setup && (
          <>
            <p>
              {a(
                'Kopioi kertakäyttöinen koodi palvelimen tiedostosta',
                'Copy the one-time code from the server file',
              )}{' '}
              <code>{campus ? 'DATA_DIR/admin-setup.txt' : 'data/admin-setup.txt'}</code>.{' '}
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
        {mfa && (
          <Field
            label={a('Vahvistussovelluksen koodi', 'Authenticator code')}
            value={otp}
            onChange={setOtp}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
          />
        )}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary">
          {setup ? a('Luo tili', 'Create account') : a('Kirjaudu', 'Sign in')}
          <Icon name="ArrowRight" />
        </button>
      </form>
    </div>
  )
}
function Preview({ scope, a, close, lang }) {
  const ref = useRef()
  const [mobile, setMobile] = useState(true)
  const [language, select] = useState(lang)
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
        <Lang lang={language} setLang={select} label={a('Esikatselukieli', 'Preview language')} />
        <Tool icon="X" label={a('Sulje', 'Close')} onClick={close} />
      </div>
      <iframe
        title={a('Luonnos', 'Draft')}
        className={mobile ? 'phone' : ''}
        src={'/preview/' + (scope === 'shared' ? '' : scope) + '?lang=' + language}
      />
    </dialog>
  )
}
function Studio({
  a,
  lang,
  expired,
  signOut,
  campus,
  campusSwitch,
  publish = true,
  edit = true,
  guide = true,
  role,
  surveys = true,
  directUploads = false,
}) {
  const [scope, setScope] = useState(campus || 'pajulahti'),
    [section, setSection] = useState(
      !guide || (surveys && location.pathname.startsWith('/admin/surveys'))
        ? 'surveys'
        : location.pathname.startsWith('/admin/readiness')
          ? 'readiness'
          : location.pathname.startsWith('/admin/translations')
            ? 'translations'
            : edit
              ? 'pages'
              : 'review',
    )
  const [state, setState] = useState(null),
    [dirty, mark] = useState(false),
    [busy, lock] = useState(false)
  const [status, notify] = useState(''),
    [error, report] = useState(''),
    [preview, showPreview] = useState(false)
  const doc = state?.draft
  const [focusTask, focusOn] = useState(null)
  const [filters, setFilters] = useState({})
  function navigate(section, task = null) {
    focusOn(task)
    setSection(section)
    if (section === 'readiness' || task) {
      requestAnimationFrame(() => {
        const editor = document.querySelector('.studio main .editor-body')
        const rows = editor?.querySelectorAll('.editor-row.expanded > .row-head')
        const target = task && (rows?.[rows.length - 1] || editor?.querySelector('.translation-list'))
        const destination = target || editor
        destination?.scrollIntoView({ block: target ? 'center' : 'start' })
      })
    }
  }
  const canReview = guide && scope === (campus || 'pajulahti') && state?.reviewEnabled
  const reviewing = section === 'assistant'
  const feed = useSnapshots(canReview && section !== 'surveys' && state.version, reviewing, scope)
  const stale = canReview && feed.index?.version > state.version
  const pending = canReview ? feed.pending.length : 0
  const messages = {
    save: a('Luonnos tallennettu', 'Draft saved'),
    publish: a('Julkaistu', 'Published'),
    restore: a('Versio palautettu luonnokseksi', 'Version restored to draft'),
    undo: a('Muutokset kumottu luonnoksessa', 'Changes undone in the draft'),
    reload: a('Uusin luonnos ladattu', 'Latest draft loaded'),
  }
  const { ai, dictionary } = state || {}
  const base = state?.translationBase
  const translations = React.useMemo(
    () => doc && translationReport(doc, dictionary, scope, base),
    [doc, dictionary, scope, base],
  )
  const qualityCount = translations?.warnings.length || 0
  const missing = translations?.missing.length || 0
  const unchecked = translations?.stale.length || 0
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
      undoBlocked: a(
        'Luonnos on muuttunut. Päivitä vertailu ennen kumoamista.',
        'This edit can no longer be undone. Refresh the comparison.',
      ),
      eventLink: a(
        'Tarkista Kurssit ja tapahtumat. Lisää jokaiseen näkyvään korttiin verkkosivun osoite. PDF-linkki ei käy.',
        'Check Courses and events. Each visible card needs a web page URL. Direct PDF links cannot be published.',
      ),
      structure:
        import.meta.env.MODE === 'pilot'
          ? a('Pidä etusivu ja valikko näkyvissä.', 'Keep the home page and navigation visible.')
          : a(
              'Pidä etusivu, valikko ja kartta näkyvissä.',
              'Keep the home page, navigation and map visible.',
            ),
      validation: a('Tarkista kentät ja linkit.', 'Check required fields and links.'),
    }
    report(
      msgs[err.message] || a('Pyyntö epäonnistui. Yritä uudelleen.', 'Request failed. Please try again.'),
    )
  }
  useEffect(() => {
    let current = true
    report('')
    notify('')
    mark(false)
    if (!guide) return
    request('docs/' + scope + '?translations=1')
      .then((r) => {
        if (current) setState(r)
      })
      .catch(handleError)
    return () => {
      current = false
    }
  }, [scope, guide])
  useEffect(() => {
    if (!dirty) return
    const guard = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  async function recover(snapshot) {
    if (busy || !canReview) return
    if (snapshot) {
      if (
        dirty ||
        stale ||
        !confirm(
          a(
            'Kumotaanko avustajan ' +
              snapshot.author +
              ' muutokset versiosta ' +
              snapshot.version +
              '? Julkinen opas ei muutu.',
            'Undo the changes by ' +
              snapshot.author +
              ' in draft ' +
              snapshot.version +
              '? The live guide will stay unchanged.',
          ),
        )
      )
        return
    } else if (!allowLoss()) return
    lock(true)
    report('')
    notify('')
    try {
      const next = snapshot
        ? await request('docs/' + scope + '/snapshots/' + snapshot.id + '/undo?translations=1', {
            version: state.version,
          })
        : await request('docs/' + scope + '?translations=1')
      setState(next)
      mark(false)
      notify(snapshot ? 'undo' : 'reload')
    } catch (err) {
      handleError(err)
    } finally {
      feed.refresh()
      lock(false)
    }
  }
  async function send(action, rev) {
    if (action !== 'restore' && translations?.issue) {
      report(issueText(translations.issue, a))
      setSection('translations')
      return
    }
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
        (pending ? a('Luonnoksessa on avustajan muutoksia. ', 'This draft includes assistant edits. ') : '') +
          (missing ? a('Puuttuvia käännöksiä: ', 'Missing translations: ') + missing + '. ' : '') +
          (unchecked ? a('Tarkistettavia käännöksiä: ', 'Translations to review: ') + unchecked + '. ' : '') +
          (qualityCount ? a('Laatuvaroituksia: ', 'Translation warnings: ') + qualityCount + '. ' : '') +
          a('Julkaistaanko muutokset vieraille?', 'Publish changes for guests?'),
      )
    )
      return
    lock(true)
    notify('')
    report('')
    try {
      const next = await request('docs/' + scope + '/' + action + '?translations=1', {
        version: state.version,
        draft: doc,
        rev,
      })
      setState(next)
      mark(false)
      notify(action)
      return true
    } catch (err) {
      handleError(err)
      if (canReview && err.message === 'conflict') feed.refresh()
      return false
    } finally {
      lock(false)
    }
  }
  const shared = scope === 'shared'
  const tabs = [
    ...(!guide
      ? [['surveys', 'Mail', a('Osallistujat ja kyselyt', 'Guests and surveys')]]
      : !edit
        ? [
            ['review', 'Eye', a('Julkaisun tarkistus', 'Review publication')],
            ...(!shared
              ? [['releases', 'CalendarDays', a('Ohjelmat ja kupongit', 'Programmes and coupons')]]
              : []),
          ]
        : shared
          ? [['shared', 'Languages', a('Yhteiset tekstit', 'Shared labels'), Shared]]
          : [
              ['pages', 'Files', a('Sivut ja kortit', 'Pages and cards'), Pages],
              ['nav', 'Menu', a('Kampus ja valikko', 'Campus and menu'), Navigation],
              ...(import.meta.env.MODE !== 'pilot'
                ? [
                    ['places', 'MapPinned', a('Karttakohteet', 'Map points'), Points],
                    ['categories', 'Layers', a('Karttamerkit', 'Map legend'), Categories],
                  ]
                : []),
              ['media', 'Image', a('Kuvat', 'Media'), Media],
              ['codes', 'Grid2X2', a('QR-koodit', 'QR codes'), Codes],
              ...(role === 'staging-admin'
                ? [['releases', 'CalendarDays', a('Ohjelmat ja kupongit', 'Programmes and coupons')]]
                : []),
              ...(surveys ? [['surveys', 'Mail', a('Osallistujat ja kyselyt', 'Guests and surveys')]] : []),
            ]),
    ...(guide
      ? [
          ['readiness', 'List', a('Sisällön tarkistus', 'Content readiness')],
          ['translations', 'Languages', a('Käännökset', 'Translations')],
        ]
      : []),
    ...(canReview ? [['assistant', 'SquarePen', a('Avustajan muutokset', 'Assistant edits')]] : []),
    ...(edit ? [['history', 'History', a('Versiohistoria', 'History')]] : []),
  ]
  const current = tabs.find((i) => i[0] === section) || tabs[0],
    Panel = current[3]
  const campuses = [
    ['pajulahti', 'Pajulahti'],
    ['kisakallio', 'Kisakallio'],
  ]
  const scopeList = [
    ...campuses.filter(([id]) => !campus || campus === id),
    ['shared', a('Yhteinen sisältö', 'Shared content')],
  ]
  const [switchError, setSwitchError] = useState(false)
  return (
    <EditorContext.Provider
      value={{
        a,
        t,
        lang,
        doc,
        change,
        scope,
        report,
        campus,
        directUploads,
        ai,
        dictionary,
        translations,
        focusTask,
      }}
    >
      <div className="studio">
        <aside>
          {campusSwitch && (
            <div className="campus-picker">
              <Field
                label={a('Kampus', 'Campus')}
                value={campus}
                options={campuses}
                disabled={busy}
                onChange={(id) => {
                  if (id === campus || busy) return
                  // Let the existing beforeunload guard protect unsaved changes.
                  try {
                    chooseCampus(id, lang, section)
                  } catch {
                    setSwitchError(true)
                  }
                }}
              />
              {switchError && <p role="alert">{a('Kampuksen vaihto epäonnistui.', 'Unable to switch campus.')}</p>}
            </div>
          )}
          {guide && (
            <Field
              label={a('Muokattava sisältö', 'Editing')}
              value={scope}
              options={campusSwitch ? [[campus, a('Kampuksen sisältö', 'Campus content')], scopeList[1]] : scopeList}
              disabled={busy}
              onChange={(id) => {
                if (id !== scope && allowLoss()) {
                  // Clear the old document before rendering a different editor.
                  setState(null)
                  setScope(id)
                  focusOn(null)
                  setFilters({})
                  setSection(
                    section === 'readiness'
                      ? 'readiness'
                      : !edit
                        ? 'review'
                        : id === 'shared'
                          ? 'shared'
                          : 'pages',
                  )
                }
              }}
            />
          )}
          <nav>
            {tabs.map(([id, icon, label]) => (
              <button
                key={id}
                onClick={() => navigate(id)}
                aria-current={current[0] === id ? 'page' : undefined}
              >
                <Icon name={icon} size={19} />
                {label}
                {id === 'assistant' && !!pending && (
                  <span className="pending-count" aria-hidden="true">
                    {pending}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <a className="live-link" target="_blank" rel="noreferrer" href={'/' + (shared ? '' : scope)}>
            <Icon name="ExternalLink" size={17} />
            {a('Avaa vierasopas', 'Open live guide')}
          </a>
          <button onClick={() => allowLoss() && signOut()}>
            <Icon name="LogOut" size={18} />
            {a('Kirjaudu ulos', 'Sign out')}
          </button>
        </aside>
        <main>
          {section === 'releases' ? (
            <Releases {...{ a, scope, expired }} />
          ) : section === 'surveys' ? (
            <SurveyAdmin
              key={scope}
              {...{ a, lang, scope, expired, role }}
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
                      disabled={!doc || busy || stale}
                      onClick={async () => {
                        if (!dirty || (await send('save'))) showPreview(true)
                      }}
                    >
                      <Icon name="Eye" size={18} />
                      {a('Esikatsele', 'Preview')}
                    </button>
                    {edit && (
                      <button
                        className="secondary"
                        disabled={!doc || busy || stale}
                        onClick={() => send('save')}
                      >
                        <Icon name="Save" size={18} />
                        {a('Tallenna luonnos', 'Save draft')}
                      </button>
                    )}
                    {publish && (
                      <button
                        className="primary"
                        disabled={!doc || busy || stale}
                        onClick={() => send('publish')}
                      >
                        <Icon name="Upload" size={18} />
                        {a('Julkaise', 'Publish')}
                      </button>
                    )}
                  </div>
                </div>
                <div className="status" role="status">
                  <span>
                    {busy ? (
                      '…'
                    ) : error ? (
                      <span role="alert">{error}</span>
                    ) : dirty ? (
                      a('Tallentamattomia muutoksia', 'Unsaved changes')
                    ) : (
                      messages[status] || a('Luonnos', 'Draft')
                    )}
                  </span>
                  {!!missing && (
                    <button className="warn tr-status" onClick={() => setSection('translations')}>
                      {a('Puuttuvia käännöksiä', 'Missing translations')} · {missing}
                    </button>
                  )}
                  {!!unchecked && (
                    <button className="warn tr-status" onClick={() => setSection('translations')}>
                      {a('Tarkistettavia', 'Needs review')} · {unchecked}
                    </button>
                  )}
                </div>
              </div>
              {stale ? (
                <div className="edit-alert" role="alert">
                  <Icon name="AlertCircle" />
                  <p>
                    {dirty
                      ? a(
                          'Luonnoksesta on uudempi versio. Kopioi tallentamattomat muutoksesi ennen lataamista.',
                          'A newer draft is available. Copy your unsaved changes before reloading.',
                        )
                      : a('Luonnoksesta on uudempi versio.', 'A newer draft is available.')}
                  </p>
                  <button className="secondary" disabled={busy} onClick={() => recover()}>
                    {a('Lataa luonnos uudelleen', 'Reload draft')}
                  </button>
                </div>
              ) : (
                !!pending &&
                !reviewing && (
                  <div className="edit-alert">
                    <Icon name="SquarePen" />
                    <p>{a('Luonnoksessa on avustajan muutoksia.', 'This draft includes assistant edits.')}</p>
                    <button className="secondary" onClick={() => setSection('assistant')}>
                      {a('Tarkista muutokset', 'Review changes')}
                      <Icon name="ArrowRight" size={16} />
                    </button>
                  </div>
                )
              )}
              {shared && !campus && (
                <p className="notice">
                  {a('Nämä muutokset koskevat molempia kampuksia.', 'Changes here affect both campuses.')}
                </p>
              )}
              {doc && (
                <div inert={busy} className="editor-body" key={scope + section}>
                  {focusTask && (
                    <button className="secondary" onClick={() => navigate('readiness')}>
                      <Icon name="ArrowLeft" size={16} />
                      {a('Takaisin tarkistukseen', 'Back to readiness')}
                    </button>
                  )}
                  {section === 'readiness' ? (
                    <Readiness
                      {...{ a, t, doc, edit, scope, pending, filters, setFilters }}
                      report={translations}
                      open={(task) => navigate(task.section, task)}
                    />
                  ) : section === 'translations' ? (
                    <TranslationReview
                      key={state.version}
                      initialField={focusTask?.field}
                      {...{ a, t, doc, ai, dictionary, scope }}
                      report={translations}
                      change={edit ? change : undefined}
                    />
                  ) : !edit && !reviewing ? (
                    <>
                      <h2>
                        {a('Julkaisun tarkistus', 'Review publication')} · {state.version}
                      </h2>
                      <p>
                        {a(
                          'Esikatsele tallennettu luonnos ennen julkaisua. Jos sisältö on muuttunut, lataa sivu uudelleen ja tarkista uusin versio.',
                          'Preview the saved draft before publishing. If content has changed, reload and review the latest version.',
                        )}
                      </p>
                    </>
                  ) : reviewing && canReview ? (
                    <AssistantEdits
                      {...{ feed, lang, a, dirty }}
                      version={state.version}
                      undo={edit ? recover : undefined}
                    />
                  ) : Panel ? (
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
  const [lang, setLang] = useState(readStaffLanguage)
  const design = lang === 'en' ? 'paper' : 'glass'
  const [session, setSession] = useState()
  const [switching, setSwitching] = useState(location.hash.startsWith('#switch-'))
  const a = (fi, en) => (lang === 'en' ? en : fi)
  const reload = () =>
    request('session')
      .then(setSession)
      .catch(() => setSession({ failed: true }))
  async function signOut() {
    // Hide the studio while checking whether the server consumed this session.
    setSession(null)
    await request('logout', {}).catch(() => null)
    const current = await request('session').catch(() => null)
    setSession(current?.logged === false ? current : { failed: true, logoutError: true })
  }
  useEffect(() => {
    continueSwitch(request).then((result) => {
      if (result?.navigating) return
      if (result?.lang) setLang(result.lang)
      setSwitching(false)
      reload()
    }).catch(() => {
      setSwitching(false)
      setSession({ failed: true, switchError: true })
    })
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
            <img src={standardLogo(lang, design)} width="147" alt={instituteName[lang]} />
          </a>
          <Lang staff {...{ lang, setLang }} />
        </div>
      </header>
      {switching ? (
        <p className="center" role="status">{a('Vaihdetaan kampusta…', 'Switching campus…')}</p>
      ) : session?.failed ? (
        <div className="center">
          {session.switchError && <p role="alert">{a('Kampuksen vaihto keskeytyi. Avaa ylläpito uudelleen.', 'Campus switch interrupted. Reopen the admin panel.')}</p>}
          {session.logoutError && (
            <p role="alert">
              {a(
                'Uloskirjautumista ei voitu vahvistaa. Yritä uudelleen.',
                'Could not confirm sign-out. Try signing out again.',
              )}
            </p>
          )}
          <button onClick={session.logoutError ? signOut : reload}>{a('Yritä uudelleen', 'Try again')}</button>
        </div>
      ) : (
        session &&
        (session.logged ? (
          <Studio
            {...{ a, lang }}
            campus={session.campus}
            campusSwitch={session.campusSwitch}
            key={session.role}
            guide={session.guide}
            edit={session.edit}
            role={session.role}
            publish={session.publish}
            directUploads={session.directUploads}
            surveys={session.surveys}
            expired={reload}
            signOut={signOut}
          />
        ) : (
          <Login
            a={a}
            named={session.named}
            sharedStaff={session.sharedStaff}
            mfa={session.mfa}
            setup={session.setup}
            campus={session.campus}
            onSuccess={reload}
          />
        ))
      )}
    </div>
  )
}
