import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon, request, useGuide } from './common'
import { Guestbook } from './Guestbook'
import CouponWallet, { useWallet } from './CouponWallet'
import { guestLocale } from './guestDay'
import './programme.css'
const ActivityPlanner = React.lazy(() => import('./ActivityPlanner'))

export default function Programme(props) {
  const { lang, scope, now, scroller } = useGuide()
  const t = (fi, en, sv) => ({ fi, en, sv })[lang]
  const [visit, setVisit] = useState()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revision, refresh] = React.useReducer((n) => n + 1, 0)
  const path = 'visit/' + scope
  const wallet = useWallet(busy)
  const section = useRef()
  const p = visit?.programme
  const signedIn = !!p
  const showHero = useRef(false)
  useLayoutEffect(() => {
    if (signedIn && showHero.current) {
      scroller.current.scrollTo(0, 0)
      showHero.current = false
    } else if (visit?.enabled && !signedIn && props.topic === 'programme') {
      section.current.querySelector('details').open = true
      section.current.scrollIntoView({ block: 'start' })
    }
  }, [visit?.enabled, signedIn, props.topic, scroller])
  useEffect(() => {
    if (busy) return
    let current = true
    const refresh = async () => {
      if (document.hidden) return
      const result = await request(path).catch(() => null)
      if (current) setVisit(result)
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      current = false
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [now, busy, path, revision])

  async function changeSession(event) {
    event.preventDefault()
    const close = !!visit.programme
    setBusy(true)
    setError('')
    try {
      await request(
        path + (close ? '/close' : ''),
        close ? {} : Object.fromEntries(new FormData(event.currentTarget)),
      )
      showHero.current = !close
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const label = t('Oma kurssi tai leiri', 'My course or camp', 'Min kurs eller mitt läger')
  const format = (day) => new Date(day + 'T12:00Z').toLocaleDateString(guestLocale(lang), { timeZone: 'UTC' })
  return (
    <Guestbook
      {...props}
      programme={p}
      hasOffers={wallet.data?.clubEnabled || wallet.data?.offers.length > 0 || wallet.data?.used.length > 0}
    >
      {p?.planner && (
        <React.Suspense fallback={null}>
          <ActivityPlanner
            programme={p}
            refresh={refresh}
            onSave={(planner) => {
              setVisit((current) =>
                current?.programme?.planner?.version === p.planner.version
                  ? { ...current, programme: { ...current.programme, planner } }
                  : current,
              )
              refresh()
            }}
          />
        </React.Suspense>
      )}
      {visit?.enabled && (
        <section
          ref={section}
          id={p ? undefined : 'topic-programme'}
          className="book-slot my-programme"
          aria-label={label}
        >
          {p ? (
            <div aria-live="polite">
              <span>
                <Icon name="CalendarDays" /> {format(p.checkIn)}
                {p.checkIn !== p.checkOut && ' – ' + format(p.checkOut)}
              </span>
              <h2>{t('Oma ohjelma', 'My programme', 'Mitt program')}</h2>
              <p>{p.body[lang] || p.body.en || p.body.fi}</p>
              <div>
                {p.url && (
                  <a className="primary" href={p.url} target="_blank" rel="noreferrer">
                    {t('Avaa ohjelma', 'Open programme', 'Öppna programmet')}{' '}
                    <Icon name="ArrowUpRight" size={18} />
                  </a>
                )}
                <button disabled={busy} onClick={changeSession}>
                  <Icon name="LogOut" size={18} />
                  {t('Kirjaudu ulos', 'Sign out', 'Logga ut')}
                </button>
              </div>
            </div>
          ) : (
            <details>
              <summary>
                <Icon name="CalendarDays" />
                {label}
                <Icon name="ChevronDown" size={18} />
              </summary>
              <form onSubmit={changeSession}>
                <p>
                  {t(
                    'Avaa ohjelmasi vierailun ajaksi. Saat henkilökohtaisen koodin vastaanotosta.',
                    'View your programme during your stay. Ask reception for your personal code.',
                    'Visa ditt program under vistelsen. Du får din personliga kod i receptionen.',
                  )}
                </p>
                <label>
                  {t('Sähköposti', 'Email', 'E-post')}
                  <input type="email" name="email" autoComplete="email" required />
                </label>
                <label>
                  {t('Henkilökohtainen koodi', 'Personal code', 'Personlig kod')}
                  <input name="access" autoComplete="off" autoCapitalize="none" spellCheck="false" required />
                </label>
                <button disabled={busy} className="primary">
                  {t('Näytä ohjelmani', 'Show my programme', 'Visa mitt program')}
                </button>
              </form>
            </details>
          )}
          {error && (
            <p role="alert">
              {error === 'rate'
                ? t(
                    'Yritä viiden minuutin kuluttua.',
                    'Try again in five minutes.',
                    'Försök igen om fem minuter.',
                  )
                : t(
                    'Tarkista tiedot, kampus ja vierailun ajankohta tai kysy vastaanotosta.',
                    'Check your details, campus and stay dates or ask reception for help.',
                    'Kontrollera uppgifterna, campus och datum eller fråga i receptionen.',
                  )}
            </p>
          )}
        </section>
      )}
      <CouponWallet wallet={wallet} />
    </Guestbook>
  )
}
