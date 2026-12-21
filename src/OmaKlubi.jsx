import React, { useEffect, useRef, useState } from 'react'
import { Action, Icon, Photo, useGuide } from './common'
import './club.css'

// Fictional, tab-local demonstration. No credentials, account lookup or coupon API.
const member = { name: 'Elin Lind', email: 'elin.lind@example.com', number: 'DEMO 0842', since: 2023 }
const purchases = [
  ['Sportlov', 320],
  ['Sommarkurs', 250],
  ['Höstlov', 150],
]
const total = purchases.reduce((sum, [, amount]) => sum + amount, 0)
const sessionKey = 'guestbook.oma-klubi.demo.v1'
const initial = { signedIn: true, used: [] }

function readDemo() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(sessionKey))
    if (typeof saved?.signedIn === 'boolean' && Array.isArray(saved.used)) return saved
  } catch {
    // Private browsing may disable storage.
  }
  return initial
}

function stayDates(day) {
  const date = new Date(day + 'T12:00Z')
  date.setUTCDate(date.getUTCDate() + 14)
  const end = new Date(date)
  end.setUTCDate(end.getUTCDate() + 2)
  return new Intl.DateTimeFormat('sv-FI', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(date, end)
}

function MemberCard({ motif }) {
  return (
    <span className="club-pass">
      {motif}
      <span className="pass-label">
        <Icon name="Star" size={18} />
        Medlemskort <span>Demo</span>
      </span>
      <strong>{member.name}</strong>
      <span className="pass-info">
        {member.number} <span>Medlem sedan {member.since}</span>
      </span>
    </span>
  )
}

function Sheet({ title, close, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="club-sheet"
      aria-labelledby="sheet-title"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <div className="club-line">
          <h2 id="sheet-title">{title}</h2>
          <button type="button" aria-label="Stäng" onClick={close}>
            <Icon name="X" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export default function OmaKlubi({ motif }) {
  const { c, scope, data, t, date, photo } = useGuide()
  const [demo, setDemo] = useState(readDemo)
  const [sheet, show] = useState('')
  const [message, announce] = useState('')
  const close = () => show('')
  const pajulahti = scope === 'pajulahti'
  const restaurant = pajulahti ? 'Iso-Kukkanen' : 'Sport'
  const room = pajulahti ? 'Rantapaju' : 'Hotell Omenatarha'
  const dates = stayDates(date)
  const benefits = [
    {
      id: 'meal',
      label: '15 % på en måltid',
      place: 'Restaurang ' + restaurant,
      photo: pajulahti ? 'guests' : 'buffet',
      details: 'Gäller ett restaurangbesök per bokning under din vistelse.',
    },
    pajulahti
      ? {
          id: 'bike',
          label: 'Fatbike i 3 timmar',
          place: '25 € med medlemspris',
          photo: 'bike',
          details: 'Hämta en cykel i uthyrningen. Ordinarie pris 30 €. Gäller i mån av tillgång.',
        }
      : {
          id: 'padel',
          label: 'Padel för två',
          place: 'Halva priset på en bana',
          photo: 'v50',
          details: 'Gäller en timme på en ledig bana. Racketar och bollar ingår i det här exemplet.',
        },
  ]
  const offer = benefits.find((item) => item.id === sheet)
  const used = (id) => demo.used.includes(scope + '/' + id)
  const official = data[scope].pages.find((p) => p.id === 'home').sections.find((s) => s.id === 'club')
    .items[0].target
  const tip = pajulahti ? 'Strandbastu efter träningen' : 'Vandra i Karnaisskogen'
  function update(next, status) {
    setDemo(next)
    announce(status)
    close()
    try {
      sessionStorage.setItem(sessionKey, JSON.stringify(next))
    } catch {
      // The demo still works in memory.
    }
  }

  return (
    <div className="club">
      <p className="club-disclaimer">
        <Icon name="Info" size={17} />
        Demo med fiktiva medlemsuppgifter
      </p>
      <div role="status" className="club-status">
        {message}
      </div>
      {demo.signedIn ? (
        <>
          <button className="club-pass-button" onClick={() => show('member')} aria-haspopup="dialog">
            <span className="sr-only">Visa </span>
            <MemberCard motif={motif} />
            <span className="pass-open">
              <Icon name="Maximize2" size={17} />
            </span>
          </button>
          <button className="club-progress" onClick={() => show('rewards')} aria-haspopup="dialog">
            <span className="club-line">
              <b>Årets köp</b>
              <strong>
                {total} € <Icon name="ChevronRight" size={18} />
              </strong>
            </span>
            <progress value={total} max="1000" aria-hidden="true" />
            <span>{1000 - total} € kvar till ett presentkort på 100 €</span>
          </button>
          <section>
            <h2>Mina förmåner</h2>
            <div className="club-list">
              {benefits.map((b) => (
                <button key={b.id} className="club-row" onClick={() => show(b.id)}>
                  <Photo image={photo(b.photo)} alt="" />
                  <span>
                    <b>{b.label}</b>
                    <span>{b.place}</span>
                  </span>
                  {used(b.id) ? (
                    <span className="club-used">Använd</span>
                  ) : (
                    <Icon name="ChevronRight" size={19} />
                  )}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>Nästa vistelse</h2>
            <button className="club-row club-booking" onClick={() => show('stay')}>
              <Icon name="CalendarDays" size={24} />
              <span>
                <b>{dates}</b>
                <span>{room} · 2 nätter</span>
              </span>
              <Icon name="ChevronRight" size={19} />
            </button>
          </section>
          <section>
            <h2>För dig, Elin</h2>
            <Action
              className="club-row"
              target={pajulahti ? 'topic:activities/saunas' : 'topic:activities/trails'}
            >
              <Photo image={photo(pajulahti ? 'v73' : 'trail')} alt="" />
              <span>
                <b>{tip}</b>
                <span>Upptäck {t(c.name)}</span>
              </span>
              <Icon name="ArrowRight" size={19} />
            </Action>
          </section>
          <div className="club-tools">
            <button onClick={() => update({ ...demo, signedIn: false }, 'Du är utloggad.')}>
              <Icon name="LogOut" size={18} />
              Logga ut
            </button>
            <button onClick={() => update(initial, 'Demoförmånerna är återställda.')}>
              <Icon name="RotateCcw" size={18} />
              Återställ demo
            </button>
          </div>
        </>
      ) : (
        <section className="club-signin">
          <h2>Välkommen till Oma Klubi</h2>
          <p>Visa dina förmåner, bokningar och ditt digitala medlemskort.</p>
          <button className="club-primary" onClick={() => show('email')}>
            <Icon name="Mail" />
            Logga in med e-post
          </button>
          <p>Du kan prova med Elins demokonto. Inget mejl skickas.</p>
        </section>
      )}
      <a className="club-official" href={official}>
        Läs om medlemskap på finska <Icon name="ArrowUpRight" size={17} />
      </a>
      {sheet === 'member' && (
        <Sheet close={close} title="Ditt medlemskort">
          <MemberCard motif={motif} />
          <p>Exempelkort för {t(c.name)}. Kortet är inte giltigt i kassan.</p>
        </Sheet>
      )}
      {sheet === 'email' && (
        <Sheet close={close} title="Simulerat mejl">
          <p>Till {member.email}</p>
          <p>Hej Elin! Öppna demolänken för att se dina medlemsförmåner. Inget mejl skickas.</p>
          <button
            className="club-primary"
            onClick={() => update({ ...demo, signedIn: true }, 'Du är inloggad som Elin i demon.')}
          >
            Öppna demolänken
          </button>
        </Sheet>
      )}
      {sheet === 'rewards' && (
        <Sheet close={close} title="Årets köp och bonus">
          <p>Exempel på köp som ger bonus</p>
          {purchases.map(([name, amount]) => (
            <div key={name} className="club-line">
              <span>{name}</span>
              <b>{amount} €</b>
            </div>
          ))}
          <div className="club-line">
            <b>Totalt</b>
            <b>{total} €</b>
          </div>
          <p>I demon ger årets köp ett presentkort på 50 €. Vid 1 000 € stiger värdet till 100 €.</p>
        </Sheet>
      )}
      {sheet === 'stay' && (
        <Sheet close={close} title="Din bokning">
          <Photo image={photo(pajulahti ? '45' : '35')} alt="" />
          <h3>
            {t(c.name)} · {room}
          </h3>
          <p>{dates} · 2 nätter</p>
          <p>Dubbelrum för två personer med frukost. Det här är en fiktiv bokning.</p>
          <Action target="page:arrival" className="club-primary">
            Hitta hit <Icon name="ArrowRight" size={18} />
          </Action>
        </Sheet>
      )}
      {offer && (
        <Sheet close={close} title={offer.label}>
          <Photo image={photo(offer.photo)} alt="" />
          <h3>{offer.place}</h3>
          <p>{offer.details}</p>
          <p className="club-disclaimer">Demokupong · Gäller inte i kassan</p>
          {used(offer.id) ? (
            <b>Redan använd i demon</b>
          ) : (
            <button
              className="club-primary"
              onClick={() =>
                update(
                  { ...demo, used: [...demo.used, scope + '/' + offer.id] },
                  'Demokupongen har använts. Du kan återställa demon längre ner.',
                )
              }
            >
              <Icon name="Ticket" />
              Använd demokupong
            </button>
          )}
        </Sheet>
      )}
    </div>
  )
}
