import React, { useLayoutEffect, useRef, useState } from 'react'
import { Action, Icon, Photo, useGuide, guestLink } from './common'
import { guestLocale } from './guestDay'
import { clubCopy } from './clubCopy'
import CouponWallet, { useWallet } from './CouponWallet'
import { CouponDialog, UsedCoupons } from './CouponUse'
import './club.css'

// Fictional, tab-local demonstration. No credentials, account lookup or coupon API.
const member = { name: 'Elin Lind', email: 'elin.lind@example.com', number: 'DEMO 0842', since: 2023 }
const purchases = [
  ['winter', 320],
  ['summer', 250],
  ['autumn', 150],
]
const total = purchases.reduce((sum, [, amount]) => sum + amount, 0)
const sessionKey = 'guestbook.oma-klubi.demo.v1'
const initial = { signedIn: true, used: {} }

function readDemo() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey))
    if (typeof saved?.signedIn !== 'boolean' || !saved.used || typeof saved.used !== 'object') return initial
    // Older tabs only recorded the coupon key. Keep it spent without inventing a time.
    const used = Array.isArray(saved.used)
      ? Object.fromEntries(saved.used.map((key) => [key, null]))
      : Object.fromEntries(
          Object.entries(saved.used).filter(
            ([, time]) =>
              time === null || (Number.isSafeInteger(time) && Number.isFinite(new Date(time).getTime())),
          ),
        )
    return { signedIn: saved.signedIn, used }
  } catch {
    // Private browsing may disable storage.
  }
  return initial
}

function stayDates(day, lang) {
  const date = new Date(day + 'T12:00Z')
  date.setUTCDate(date.getUTCDate() + 14)
  const end = new Date(date)
  end.setUTCDate(end.getUTCDate() + 2)
  return new Intl.DateTimeFormat(guestLocale(lang), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(date, end)
}

function MemberCard({ motif, copy }) {
  return (
    <span className="club-pass">
      {motif}
      <span className="pass-label">
        <Icon name="Star" size={18} />
        {copy.card} <span>Demo</span>
      </span>
      <strong>{member.name}</strong>
      <span className="pass-info">
        <b>{member.number}</b>{' '}
        <span>
          {copy.since} {member.since}
        </span>
      </span>
    </span>
  )
}

function Sheet({ title, close, children }) {
  const { u } = useGuide()
  const ref = useRef(null)
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="club-sheet"
      aria-labelledby="sheet-title"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <div className="club-line">
          <h2 id="sheet-title">{title}</h2>
          <button type="button" aria-label={u('close')} onClick={close}>
            <Icon name="X" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export default function OmaKlubi(props) {
  return import.meta.env.MODE === 'phone' ? <PhoneClub {...props} /> : <Dashboard {...props} />
}
function PhoneClub(props) {
  const wallet = useWallet()
  return (
    <>
      <CouponWallet wallet={wallet} club />
      {wallet.data?.sample && <Dashboard {...props} managed />}
    </>
  )
}

function Dashboard({ motif, official, managed = false }) {
  const { c, scope, lang, t, date, photo, scroller } = useGuide()
  const { link, badge } = guestLink(official, lang)
  const copy = clubCopy(lang)
  const [demo, setDemo] = useState(readDemo)
  const [sheet, show] = useState('')
  const [message, announce] = useState('')
  const opener = useRef(null)
  const pass = useRef(null)
  const signIn = useRef(null)
  const open = (key) => (event) => {
    opener.current = event.currentTarget
    announce('')
    show(key)
  }
  useLayoutEffect(() => {
    if (sheet || !opener.current) return
    const target = opener.current.isConnected ? opener.current : pass.current || signIn.current
    opener.current = null
    target?.focus({ preventScroll: true })
  }, [sheet, demo])
  const close = () => show('')
  const pajulahti = scope === 'pajulahti'
  const restaurant = pajulahti ? 'Iso-Kukkanen' : 'Sport'
  const room = pajulahti ? 'Rantapaju' : copy.hotel
  const dates = stayDates(date, lang)
  const benefits = [
    {
      id: 'meal',
      benefit: lang === 'en' ? '−15%' : '−15 %',
      label: copy.meal,
      summary: copy.mealSummary,
      place: copy.restaurant(restaurant),
      photo: pajulahti ? 'guests' : 'buffet',
      details: copy.mealInfo,
    },
    pajulahti
      ? {
          id: 'bike',
          benefit: '−' + copy.euros(5),
          label: copy.bike,
          place: copy.bikePrice,
          photo: 'bike',
          details: copy.bikeInfo,
        }
      : {
          id: 'padel',
          benefit: lang === 'en' ? '−50%' : '−50 %',
          label: copy.padel,
          place: copy.court,
          subtitle: copy.equipment,
          photo: 'v50',
          details: copy.padelInfo,
        },
  ].map((item) => ({ ...item, usedAt: demo.used[scope + '/' + item.id] }))
  const active = benefits.filter((b) => b.usedAt === undefined)
  const history = benefits.filter((b) => b.usedAt !== undefined).sort((a, b) => b.usedAt - a.usedAt)
  const offer = benefits.find((item) => item.id === sheet)
  const tip = pajulahti ? copy.sauna : copy.walk
  const changeSignIn = (signedIn) => (event) => {
    opener.current = event.currentTarget
    scroller.current?.scrollTo(0, 0)
    update({ ...demo, signedIn }, signedIn ? copy.signedIn : copy.signedOut)
  }
  function save(next) {
    setDemo(next)
    try {
      sessionStorage.setItem(sessionKey, JSON.stringify(next))
    } catch {
      // The demo still works in memory.
    }
  }
  function update(next, status) {
    save(next)
    announce(status)
    close()
  }

  return (
    <div className="club">
      <div className="club-intro">
        {(managed || demo.signedIn) && (
          <h2>
            {copy.hello}, {member.name.split(' ')[0]}!
          </h2>
        )}
        <p className="club-disclaimer">
          <Icon name="Info" size={16} />
          {copy.demo}
        </p>
      </div>
      <div role="status" aria-atomic="true" className="sr-only">
        {message}
      </div>
      {managed || demo.signedIn ? (
        <>
          <button ref={pass} className="club-pass-button" onClick={open('member')} aria-haspopup="dialog">
            <span className="sr-only">{copy.open} </span>
            <MemberCard motif={motif} copy={copy} />
            <span className="pass-open">
              <Icon name="Maximize2" size={17} />
            </span>
          </button>
          <button className="club-progress" onClick={open('rewards')} aria-haspopup="dialog">
            <span className="club-line">
              <b>{copy.spending}</b>
              <strong>
                {copy.euros(total)} <Icon name="ChevronRight" size={18} />
              </strong>
            </span>
            <span className="bonus-track" aria-hidden="true">
              <progress value={total} max="1000" />
              <Icon name="Star" size={16} />
            </span>
            <span>{copy.remaining(1000 - total)}</span>
          </button>
          {!managed && (
            <section>
              <h2 className="club-benefits-heading">
                {copy.benefits}
                <span>
                  <Icon name="MapPin" size={16} />
                  {t(c.name)}
                </span>
              </h2>
              {active.length > 0 && (
                <div className="club-list">
                  {active.map((b) => (
                    <button key={b.id} className="club-row" onClick={open(b.id)} aria-haspopup="dialog">
                      <Photo image={photo(b.photo)} alt="" />
                      <span>
                        <b>{b.summary || b.label}</b>
                        <span>{b.subtitle || b.place}</span>
                      </span>
                      <span className="club-saving">
                        {b.benefit}
                        <Icon name="ChevronRight" size={15} />
                      </span>
                    </button>
                  ))}
                </div>
              )}
              <UsedCoupons items={history} open={show} />
            </section>
          )}
          <section>
            <h2>{copy.stay}</h2>
            <button className="club-row club-booking" onClick={open('stay')} aria-haspopup="dialog">
              <Icon name="CalendarDays" size={24} />
              <span>
                <b>{dates}</b>
                <span>
                  {room} · {copy.nights}
                </span>
              </span>
              <Icon name="ChevronRight" size={19} />
            </button>
          </section>
          <section>
            <h2>{copy.forYou}</h2>
            <Action
              className="club-row"
              target={pajulahti ? 'topic:activities/saunas' : 'topic:activities/trails'}
            >
              <Photo image={photo(pajulahti ? 'v73' : 'trail')} alt="" />
              <span>
                <b>{tip}</b>
                <span>{copy.explore(t(c.name))}</span>
              </span>
              <Icon name="ArrowRight" size={19} />
            </Action>
          </section>
          {!managed && (
            <div className="club-tools">
              <button onClick={changeSignIn(false)}>
                <Icon name="LogOut" size={18} />
                {copy.signOut}
              </button>
              <button onClick={() => update(initial, copy.resetDone)}>
                <Icon name="RotateCcw" size={18} />
                {copy.reset}
              </button>
            </div>
          )}
        </>
      ) : (
        <section className="club-signin">
          <h2>{copy.welcome}</h2>
          <p>{copy.intro}</p>
          <button ref={signIn} className="club-primary" onClick={open('email')} aria-haspopup="dialog">
            <Icon name="Mail" />
            {copy.signIn}
          </button>
          <button className="club-primary club-demo" onClick={changeSignIn(true)}>
            <Icon name="Star" />
            {copy.tryDemo}
          </button>
          <p>{copy.account}</p>
        </section>
      )}
      <Action className="club-official" {...link}>
        {copy.official} {badge} <Icon name="ArrowUpRight" size={17} />
      </Action>
      {sheet === 'member' && (
        <Sheet close={close} title={copy.yourCard}>
          <MemberCard motif={motif} copy={copy} />
          <p>{copy.example(t(c.name))}</p>
        </Sheet>
      )}
      {sheet === 'email' && (
        <Sheet close={close} title={copy.email}>
          <p>
            {copy.recipient} {member.email}
          </p>
          <p>{copy.emailBody}</p>
          <button className="club-primary" onClick={changeSignIn(true)}>
            {copy.emailLink}
          </button>
        </Sheet>
      )}
      {sheet === 'rewards' && (
        <Sheet close={close} title={copy.rewards}>
          <p>{copy.purchases}</p>
          {purchases.map(([name, amount]) => (
            <div key={name} className="club-line">
              <span>{copy[name]}</span>
              <b>{copy.euros(amount)}</b>
            </div>
          ))}
          <div className="club-line">
            <b>{copy.total}</b>
            <b>{copy.euros(total)}</b>
          </div>
          <p>{copy.rewardInfo}</p>
        </Sheet>
      )}
      {sheet === 'stay' && (
        <Sheet close={close} title={copy.booking}>
          <Photo image={photo(pajulahti ? '45' : '35')} alt="" />
          <h3>
            {t(c.name)} · {room}
          </h3>
          <p>
            {dates} · {copy.nights}
          </p>
          <p>{copy.room}</p>
          <Action target="page:arrival" className="club-primary">
            {copy.directions} <Icon name="ArrowRight" size={18} />
          </Action>
        </Sheet>
      )}
      {offer && (
        <CouponDialog
          demo
          offer={offer}
          close={close}
          redeem={() => {
            opener.current = null
            save({ ...demo, used: { ...demo.used, [scope + '/' + offer.id]: Date.now() } })
          }}
        />
      )}
    </div>
  )
}
