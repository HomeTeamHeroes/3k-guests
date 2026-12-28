import React, { useLayoutEffect, useRef, useState } from 'react'
import { Icon, Photo, useGuide } from './common'
import { guestLocale } from './guestDay'
import './couponUse.css'

function useCopy() {
  const { lang } = useGuide()
  return (fi, en, sv) => ({ fi, en, sv })[lang]
}

export function couponTime(value, lang) {
  return new Date(value).toLocaleString(guestLocale(lang), {
    timeZone: 'Europe/Helsinki',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function UsedAt({ value }) {
  const { lang } = useGuide()
  const l = useCopy()
  if (value === null) return l('Käyttöaika ei tiedossa', 'Time unavailable', 'Tidpunkt saknas')
  return (
    <>
      <time dateTime={new Date(value).toISOString()}>{couponTime(value, lang)}</time> · Helsinki
    </>
  )
}

export function UsedCoupons({ items, open }) {
  const l = useCopy()
  if (!items.length) return null
  const title = l('Käytetyt kupongit', 'Used coupons', 'Använda kuponger')
  return (
    <div className="coupon-history">
      <h3>
        <Icon name="History" size={21} />
        {title}
      </h3>
      <ul aria-label={title}>
        {items.map(({ id, label, usedAt }) => (
          <li key={id}>
            <button type="button" aria-haspopup="dialog" id={'used-coupon-' + id} onClick={() => open(id)}>
              <span className="coupon-check">
                <Icon name="Check" size={19} />
              </span>
              <span>
                <b>{label}</b>
                <span>
                  <UsedAt value={usedAt} />
                </span>
              </span>
              <Icon name="ChevronRight" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Keep the receipt in the same modal, including when the active offer moves into history.
export function CouponDialog({ offer, demo, redeem, close }) {
  const { c, t, u, lang, photo } = useGuide()
  const l = useCopy()
  const modal = useRef(null)
  const done = useRef(null)
  // A refresh can replace an offer while the sheet is open. Acknowledge only what was shown.
  const version = offer.version ?? offer.id
  const [acknowledged, acknowledge] = useState(null)
  const checked = acknowledged === version
  const [attempt, setAttempt] = useState('idle')
  const busy = attempt === 'pending'
  const used = offer.usedAt !== undefined
  const fromHistory = attempt !== 'confirmed'
  useLayoutEffect(() => {
    const el = modal.current
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    if (used) {
      modal.current.scrollTop = 0
      done.current.focus({ preventScroll: true })
    }
  }, [used])
  function dismiss() {
    if (busy) return
    modal.current.close()
    close()
    if (used) document.getElementById('used-coupon-' + offer.id)?.focus()
  }
  async function confirm() {
    if (!checked || busy || used) return
    setAttempt('pending')
    try {
      const receipt = await redeem()
      setAttempt(receipt?.alreadyUsed ? 'idle' : 'confirmed')
    } catch {
      setAttempt('failed')
      acknowledge(null)
    }
  }
  return (
    <dialog
      ref={modal}
      className="coupon-sheet"
      aria-labelledby="coupon-name"
      aria-describedby={used ? 'coupon-receipt' : 'cashier-note'}
      onCancel={(event) => {
        event.preventDefault()
        dismiss()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dismiss()
      }}
    >
      <div>
        <div className="coupon-cover">
          {offer.photo && <Photo image={photo(offer.photo)} alt="" priority />}
          <span className="coupon-campus">
            <Icon name="MapPin" size={16} />
            {t(c.name)}
          </span>
          <button
            type="button"
            className="coupon-close"
            aria-label={u('close')}
            disabled={busy}
            onClick={dismiss}
          >
            <Icon name="X" />
          </button>
          <span className="coupon-benefit">
            <Icon name="Ticket" size={24} />
            {offer.benefit}
          </span>
        </div>
        <div className="coupon-body">
          <div>
            <h2 id="coupon-name">{offer.label}</h2>
            {offer.place && <strong>{offer.place}</strong>}
          </div>
          {!used && offer.details && <p>{offer.details}</p>}
          {!used && offer.ends && (
            <small>
              {l('Voimassa asti', 'Valid until', 'Giltig till')} · {couponTime(offer.ends, lang)} · Helsinki
            </small>
          )}
          {!used && offer.code && (
            <div className="coupon-code">
              <span>{l('Kuponkikoodi', 'Coupon code', 'Kupongkod')}</span>
              <strong>{offer.code}</strong>
            </div>
          )}
          {demo && (
            <small className="coupon-demo">
              <Icon name="Info" size={16} />
              {l(
                'Demokuponki · Ei kelpaa kassalla',
                'Demo coupon · Not valid at checkout',
                'Demokupong · Gäller inte i kassan',
              )}
            </small>
          )}
        </div>
        <div className="coupon-actions">
          {used ? (
            <>
              <div
                className="coupon-receipt"
                data-history={fromHistory || undefined}
                id="coupon-receipt"
                role="status"
                aria-atomic="true"
              >
                <span className="coupon-check">
                  <Icon name={fromHistory ? 'History' : 'Check'} size={26} />
                </span>
                <span>
                  <b>
                    {fromHistory
                      ? l('Kuponki on jo käytetty', 'Coupon already used', 'Kupongen är redan använd')
                      : l('Kuponki käytetty', 'Coupon used', 'Kupongen har använts')}
                  </b>
                  <span>
                    <UsedAt value={offer.usedAt} />
                  </span>
                </span>
              </div>
              <button
                type="button"
                className="coupon-confirm"
                aria-describedby="coupon-receipt"
                ref={done}
                onClick={dismiss}
              >
                {l('Valmis', 'Done', 'Klar')}
              </button>
            </>
          ) : (
            <>
              <div className="coupon-instructions" id="cashier-note">
                <Icon name="Smartphone" size={23} />
                <div>
                  <b>
                    {l(
                      'Näytä kuponki myyjälle',
                      'Show this coupon to the cashier',
                      'Visa kupongen för kassapersonalen',
                    )}
                  </b>
                  <span>
                    {l(
                      'Vain myyjä saa vahvistaa käytön. Kuponki on kertakäyttöinen.',
                      'Only the cashier should confirm. This coupon can only be used once.',
                      'Endast kassapersonalen får bekräfta. Kupongen kan bara användas en gång.',
                    )}
                  </span>
                </div>
              </div>
              <label className="coupon-ack">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={busy}
                  aria-describedby="cashier-note"
                  onChange={(e) => acknowledge(e.target.checked ? version : null)}
                />
                {l(
                  'Olen myyjä ja vahvistan käytön',
                  'I’m the cashier and approve this coupon',
                  'Jag står i kassan och godkänner kupongen',
                )}
              </label>
              {attempt === 'failed' && (
                <span role="alert">
                  {l(
                    'Käyttöä ei voitu vahvistaa. Tarkista kupongit ennen uutta yritystä.',
                    'Couldn’t confirm use. Check your coupons before trying again.',
                    'Det gick inte att bekräfta. Kontrollera dina kuponger och försök igen.',
                  )}
                </span>
              )}
              <button type="button" className="coupon-confirm" disabled={!checked || busy} onClick={confirm}>
                <Icon name="Ticket" size={21} />
                {busy
                  ? l('Vahvistetaan…', 'Confirming…', 'Bekräftar…')
                  : demo
                    ? l('Käytä demokuponki', 'Use demo coupon', 'Använd demokupong')
                    : l('Käytä kuponki', 'Use coupon', 'Använd kupong')}
              </button>
              <button type="button" className="coupon-cancel" disabled={busy} onClick={dismiss}>
                {l('Peruuta', 'Cancel', 'Avbryt')}
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
