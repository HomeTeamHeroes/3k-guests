import React, { useEffect, useRef, useState } from 'react'
import { Icon, request, useGuide } from './common'
import { CouponDialog, UsedCoupons, couponTime } from './CouponUse'
import './couponWallet.css'
import KlubiAccess from './KlubiAccess'

const phone = import.meta.env.MODE === 'phone'
const isSignOut = (action) => action === 'logout' || action === 'logout-all'

// Only the local survey demo has browser-only public receipts. Never merge them into an account.
function publicHistory(key) {
  try {
    const items = JSON.parse(localStorage.getItem(key))
    if (Array.isArray(items))
      return items.filter(
        (item) =>
          Number.isInteger(item?.id) &&
          Number.isSafeInteger(item.usedAt) &&
          item.usedAt > 0 &&
          item.usedAt < 8640000000000000 &&
          typeof item.benefit === 'string' &&
          ['fi', 'en', 'sv'].every((lang) => typeof item.title?.[lang] === 'string'),
      )
  } catch {
    // The guest can still view offers when browser storage is blocked.
  }
  return []
}

function withReceipts(data, receipts) {
  const ids = new Set(receipts.map((item) => item.id))
  return {
    ...data,
    offers: data.offers.filter((c) => !ids.has(c.id)),
    used: [...receipts, ...data.used.filter((item) => !ids.has(item.id))].sort((a, b) => b.usedAt - a.usedAt),
  }
}

// The server chooses all eligible offers. Check again at the next Helsinki minute
// and whenever this page returns to the foreground, including browser history.
export function useWallet(revision = 0) {
  const { scope } = useGuide()
  const path = 'offers/' + scope
  const historyKey = 'guestbook.public-coupons.' + scope
  const [data, setData] = useState()
  const [change, tick] = useState(0)
  const refresh = () => tick((n) => n + 1)
  const [pending, setPending] = useState('')
  const [error, report] = useState('')
  useEffect(() => {
    let current = true,
      timer,
      failures = 0,
      seq = 0
    async function read() {
      clearTimeout(timer)
      const n = ++seq
      if (document.hidden) return
      let result = await request(path).catch(() => null)
      if (!current || seq !== n) return
      // Only an explicit null confirms sign-out. Demo members can lack a name.
      if (
        !Array.isArray(result?.offers) ||
        !Array.isArray(result.used) ||
        !Number.isFinite(result.now) ||
        (result.member !== null && (typeof result.member !== 'object' || Array.isArray(result.member)))
      )
        result = null
      if (result?.member === null) report((error) => (isSignOut(error) ? '' : error))
      setData(result?.demo && !phone ? withReceipts(result, publicHistory(historyKey)) : result)
      failures = result ? 0 : Math.min(failures + 1, 5)
      const delay = result ? 60000 - (result.now % 60000) + 80 : 15000 * 2 ** (failures - 1)
      timer = setTimeout(read, delay)
    }
    read()
    document.addEventListener('visibilitychange', read)
    const sync = (event) => event.key === historyKey && read()
    window.addEventListener('storage', sync)
    const restored = (event) => event.persisted && read()
    window.addEventListener('pageshow', restored)
    return () => {
      current = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', read)
      window.removeEventListener('storage', sync)
      window.removeEventListener('pageshow', restored)
    }
  }, [path, change, revision, historyKey])
  async function redeem({ id, version, browserOnly }) {
    try {
      let receipt = await request(path + '/use', { id, version, cashier: true })
      if (data?.demo && !phone && browserOnly) {
        const saved = publicHistory(historyKey)
        const existing = saved.find((item) => item.id === id)
        if (existing) receipt = { ...existing, alreadyUsed: true }
        else localStorage.setItem(historyKey, JSON.stringify([receipt, ...saved]))
      }
      setData((current) => current && withReceipts(current, [receipt]))
      return receipt
    } finally {
      // Discard any older in-flight read and refresh eligibility, including after a lost response.
      refresh()
    }
  }
  async function session(credentials, action = credentials ? 'login' : 'logout') {
    const leaving = isSignOut(action)
    setPending(action)
    report('')
    try {
      const response = await request(path + '/' + action, credentials || {})
      if (response.register) return response
      if (action === 'marketing') {
        setData((current) =>
          current?.account
            ? { ...current, account: { ...current.account, marketing: credentials.marketing } }
            : current,
        )
        refresh()
        return
      }
      setData(null)
      refresh()
    } catch (err) {
      // The write can commit even if fetch or JSON decoding fails. Read the
      // wallet again without resubmitting a code, registration or preference.
      if (leaving) setData(null)
      report(leaving ? action : err.message)
      if (leaving || err instanceof TypeError || err instanceof SyntaxError) refresh()
    } finally {
      setPending('')
    }
  }
  return {
    data: isSignOut(pending) ? null : data,
    session,
    redeem,
    refresh,
    busy: !!pending,
    error,
    clearError: () => report(''),
  }
}

export default function CouponWallet({ wallet, club = false }) {
  const { data, session, redeem, busy, error } = wallet
  const { lang } = useGuide()
  const l = (fi, en, sv) => ({ fi, en, sv })[lang]
  const [selected, open] = useState(null)
  const [login, toggle] = useState(club)
  const [panel, setPanel] = useState('')
  const emailLogin = data?.klubiMail
  const show = (step) => {
    wallet.clearError()
    setPanel(step)
  }
  const positioned = useRef(false)
  const email = useRef(null)
  const member = data?.member
  const heading = l('Kupongit', 'Coupons', 'Kuponger')
  const t = (obj) => obj[lang] || obj.en || obj.fi
  const history = data?.used.map((item) => ({ ...item, label: t(item.title) }))
  const active = data?.offers.find((c) => c.id === selected && !c.requiresLogin)
  const offer = active
    ? { ...active, label: t(active.title), details: t(active.terms) }
    : history?.find((item) => item.id === selected)
  useEffect(() => {
    if (!offer) open(null)
  }, [offer?.id])
  useEffect(() => {
    if (member) toggle(false)
    setPanel('')
  }, [!!member])
  useEffect(() => {
    if (!data || positioned.current || location.hash !== '#coupons') return
    const node = document.getElementById('topic-coupons')
    if (node) {
      node.scrollIntoView({ block: 'start' })
      positioned.current = true
    }
  }, [data])
  if (isSignOut(error)) {
    return (
      <section className="book-slot coupon-wallet" id="topic-coupons" aria-label={heading}>
        <p role="alert">
          {member
            ? l(
                'Olet edelleen kirjautuneena. Yritä kirjautua ulos uudelleen.',
                'Sign-out failed. You’re still signed in. Try signing out again.',
                'Du är fortfarande inloggad. Försök logga ut igen.',
              )
            : l(
                'Uloskirjautumista ei voitu vahvistaa.',
                'Could not confirm sign-out.',
                'Utloggningen kunde inte bekräftas.',
              )}
        </p>
        <button className="secondary" onClick={member ? () => session({}, error) : wallet.refresh}>
          {!member
            ? l('Tarkista uloskirjautuminen', 'Check sign-out', 'Kontrollera utloggningen')
            : error === 'logout-all'
              ? l('Kirjaudu ulos kaikilta laitteilta', 'Sign out on all devices', 'Logga ut på alla enheter')
              : l('Kirjaudu ulos Klubista', 'Sign out of Klubi', 'Logga ut ur Klubben')}
        </button>
      </section>
    )
  }
  if (!data || (!club && !data.offers.length && !data.clubEnabled && !history.length)) return null
  function showLogin() {
    if (emailLogin) show('login')
    toggle(true)
    requestAnimationFrame(() => email.current?.focus())
  }
  return (
    <section className="book-slot coupon-wallet" id="topic-coupons" tabIndex="-1" aria-label={heading}>
      {emailLogin && <KlubiAccess {...{ wallet, panel, show, email }} />}
      <div className="coupon-heading">
        <h2>
          <Icon name="Ticket" size={25} />
          {heading}
        </h2>
        {data.clubEnabled && !emailLogin && (
          <button aria-expanded={login} onClick={() => toggle(!login)}>
            <Icon name="Star" size={17} />
            {member ? member.name : l('Klubi-kirjautuminen', 'Klubi sign-in', 'Klubbinloggning')}
            <Icon name={login ? 'ChevronUp' : 'ChevronDown'} size={16} />
          </button>
        )}
      </div>
      {data.clubEnabled && !emailLogin && login && (
        <div className="coupon-login">
          {member ? (
            <button className="secondary" disabled={busy} onClick={() => session()}>
              <Icon name="LogOut" size={18} />
              {l('Kirjaudu ulos Klubista', 'Sign out of Klubi', 'Logga ut ur Klubben')}
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                session(Object.fromEntries(new FormData(e.currentTarget)))
              }}
            >
              <p>
                {l(
                  'Avaa jäsenedut sähköpostilla ja henkilökohtaisella Klubi-koodilla.',
                  'Use your email and personal Klubi code to see member offers.',
                  'Visa medlemsförmåner med e-post och personlig Klubbkod.',
                )}
              </p>
              {data.offers.some((c) => c.requiresLogin) && (
                <p>
                  {l(
                    'Kupongin käyttöaika tallentuu Klubi-tilillesi. Voit käyttää kupongin vain kerran.',
                    'The time of use is saved to your Klubi account. Each coupon can be used once.',
                    'Tidpunkten sparas på ditt Klubbkonto. Varje kupong kan användas en gång.',
                  )}
                </p>
              )}
              <label>
                {l('Jäsenen sähköposti', 'Member email', 'Medlemmens e-post')}
                <input ref={email} type="email" name="email" autoComplete="email" required />
              </label>
              <label>
                {l('Klubi-koodi', 'Klubi code', 'Klubbkod')}
                <input name="access" type="password" autoComplete="off" required />
              </label>
              <button className="primary" disabled={busy}>
                {l('Kirjaudu Klubiin', 'Sign in to Klubi', 'Logga in i Klubben')}
              </button>
              {phone && data.trySample && (
                <button
                  className="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => session({ email: 'elin.lind@example.com', access: '0842084208420842' })}
                >
                  <Icon name="Star" size={17} />
                  {l('Kokeile jäsenenä', 'Try as member', 'Prova som medlem')} · Elin
                </button>
              )}
            </form>
          )}
          {error && (
            <p role="alert">
              {error === 'rate'
                ? l(
                    'Yritä viiden minuutin kuluttua.',
                    'Try again in five minutes.',
                    'Försök igen om fem minuter.',
                  )
                : l(
                    'Tarkista sähköposti ja koodi.',
                    'Check your email and code.',
                    'Kontrollera e-post och kod.',
                  )}
            </p>
          )}
        </div>
      )}
      <div className="coupon-grid">
        {data.offers.map((c) => (
          <button
            key={c.id}
            className="coupon-ticket"
            disabled={c.requiresLogin && !data.clubEnabled}
            aria-haspopup={c.requiresLogin ? undefined : 'dialog'}
            onClick={c.requiresLogin ? showLogin : () => open(c.id)}
          >
            <b>{c.benefit}</b>
            <span>
              <strong>{t(c.title)}</strong>
              <small>
                {c.requiresLogin
                  ? data.clubEnabled
                    ? l(
                        'Kirjaudu Klubiin käyttääksesi edun',
                        'Sign in to Klubi to use',
                        'Logga in i Klubben för att använda',
                      )
                    : l('Ei vielä käytettävissä', 'Not yet available', 'Ännu inte tillgänglig')
                  : c.until
                    ? l('Päättyy', 'Ends', 'Slutar') + ' ' + couponTime(c.ends, lang)
                    : l('Näytä kuponki', 'Show coupon', 'Visa kupong')}
              </small>
            </span>
            <Icon name={c.requiresLogin ? 'LockKeyhole' : 'ChevronRight'} size={18} />
          </button>
        ))}
      </div>
      {!data.offers.length && !history.length && (
        <p>{l('Ei kuponkeja juuri nyt.', 'No coupons available right now.', 'Inga kuponger just nu.')}</p>
      )}
      <UsedCoupons items={history} open={open} />
      {offer && (
        <CouponDialog
          offer={offer}
          demo={phone || data.demo}
          redeem={() => redeem(active)}
          close={() => open(null)}
        />
      )}
    </section>
  )
}
