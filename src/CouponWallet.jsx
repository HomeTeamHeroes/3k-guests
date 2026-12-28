import React, { useEffect, useRef, useState } from 'react'
import { Icon, request, useGuide } from './common'
import { guestLocale } from './guestDay'
import './couponWallet.css'

const phone = import.meta.env.MODE === 'phone'

// The server chooses all eligible offers. Check again at the next Helsinki minute
// and whenever this page returns to the foreground, including browser history.
export function useWallet(revision = 0) {
  const { scope } = useGuide()
  const path = 'offers/' + scope
  const [data, setData] = useState()
  const [change, tick] = useState(0)
  const [busy, lock] = useState(false)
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
      const result = await request(path).catch(() => null)
      if (!current || seq !== n) return
      setData(result)
      failures = result ? 0 : Math.min(failures + 1, 5)
      const delay = result ? 60000 - (result.now % 60000) + 80 : 15000 * 2 ** (failures - 1)
      timer = setTimeout(read, delay)
    }
    read()
    document.addEventListener('visibilitychange', read)
    const restored = (event) => event.persisted && read()
    window.addEventListener('pageshow', restored)
    return () => {
      current = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', read)
      window.removeEventListener('pageshow', restored)
    }
  }, [path, change, revision])
  async function session(credentials) {
    lock(true)
    report('')
    try {
      await request(path + (credentials ? '/login' : '/logout'), credentials || {})
      setData(null)
      tick((n) => n + 1)
    } catch (err) {
      report(err.message)
    } finally {
      lock(false)
    }
  }
  return { data, session, busy, error }
}

export default function CouponWallet({ wallet, club = false }) {
  const { data, session, busy, error } = wallet
  const { u, lang } = useGuide()
  const l = (fi, en, sv) => ({ fi, en, sv })[lang]
  const [selected, open] = useState(null)
  const [login, toggle] = useState(club)
  const positioned = useRef(false)
  const member = data?.member
  const offer = data?.offers.find((c) => c.id === selected)
  const heading = l('Kupongit', 'Coupons', 'Kuponger')
  const t = (obj) => obj[lang] || obj.en || obj.fi
  const limit = (c) =>
    new Date(c.ends).toLocaleString(guestLocale(lang), {
      timeZone: 'Europe/Helsinki',
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  useEffect(() => {
    if (!offer) open(null)
  }, [offer])
  useEffect(() => {
    if (member) toggle(false)
  }, [!!member])
  useEffect(() => {
    if (!data || positioned.current || location.hash !== '#coupons') return
    const node = document.getElementById('topic-coupons')
    if (node) {
      node.scrollIntoView({ block: 'start' })
      positioned.current = true
    }
  }, [data])
  if (!data || (!club && !data.offers.length && !data.clubEnabled)) return null
  return (
    <section className="book-slot coupon-wallet" id="topic-coupons" tabIndex="-1" aria-label={heading}>
      <div className="coupon-heading">
        <h2>
          <Icon name="Ticket" size={25} />
          {heading}
        </h2>
        {data.clubEnabled && (
          <button aria-expanded={login} onClick={() => toggle(!login)}>
            <Icon name="Star" size={17} />
            {member ? member.name : l('Klubi-kirjautuminen', 'Klubi sign-in', 'Klubbinloggning')}
            <Icon name={login ? 'ChevronUp' : 'ChevronDown'} size={16} />
          </button>
        )}
      </div>
      {data.clubEnabled && login && (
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
              <label>
                {l('Jäsenen sähköposti', 'Member email', 'Medlemmens e-post')}
                <input type="email" name="email" autoComplete="email" required />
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
          <button key={c.id} className="coupon-ticket" aria-haspopup="dialog" onClick={() => open(c.id)}>
            <b>{c.benefit}</b>
            <span>
              <strong>{t(c.title)}</strong>
              <small>
                {c.until
                  ? l('Päättyy', 'Ends', 'Slutar') + ' ' + limit(c)
                  : l('Näytä kuponki', 'Show coupon', 'Visa kupong')}
              </small>
            </span>
            <Icon name="ChevronRight" size={18} />
          </button>
        ))}
      </div>
      {!data.offers.length && (
        <p>{l('Ei kuponkeja juuri nyt.', 'No coupons available right now.', 'Inga kuponger just nu.')}</p>
      )}
      {offer && (
        <CouponSheet close={() => open(null)} closeLabel={u('close')}>
          <span className="coupon-benefit">{offer.benefit}</span>
          <h2 id="coupon-name">{t(offer.title)}</h2>
          {t(offer.terms) && <p>{t(offer.terms)}</p>}
          {offer.code && (
            <div className="coupon-code">
              <small>{l('Kuponkikoodi', 'Coupon code', 'Kupongkod')}</small>
              <strong>{offer.code}</strong>
            </div>
          )}
          {offer.until && (
            <small>
              {l('Voimassa asti', 'Valid until', 'Giltig till')} · {limit(offer)} · Helsinki
            </small>
          )}
        </CouponSheet>
      )}
    </section>
  )
}

function CouponSheet({ children, close, closeLabel }) {
  const modal = useRef()
  useEffect(() => {
    const el = modal.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={modal}
      className="coupon-sheet"
      aria-labelledby="coupon-name"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <button onClick={close} aria-label={closeLabel}>
          <Icon name="X" />
        </button>
        {children}
      </div>
    </dialog>
  )
}
