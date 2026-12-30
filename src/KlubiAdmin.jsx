import React, { useState } from 'react'
import { request } from './common'
import { testAddress } from './KlubiAccess'

export function KlubiImport({ a, run, scope }) {
  const [source, setSource] = useState()
  const [result, setResult] = useState()
  const [problem, setProblem] = useState('')
  function select(value) {
    setSource(value)
    setResult(null)
    setProblem('')
  }
  function example() {
    const rows = [
      ['Aino', 'Esimerkki'],
      ['Elias', 'Mallikas'],
    ].map(([firstName, lastName]) => ({
      firstName,
      lastName,
      email: testAddress(),
      externalId: scope + '-' + crypto.randomUUID(),
    }))
    select({ rows })
  }
  async function check(confirm) {
    setResult(await run('/klubi/import', { rows: source.rows, csv: source.csv, confirm }))
  }
  const reasons = {
    invalid: a('Virheelliset tiedot', 'Invalid record'),
    duplicate: a('Kaksoiskappale', 'Duplicate in file'),
    conflict: a('Tunniste tai osoite käytössä', 'ID or email conflict'),
  }
  return (
    <section className="editor-body klubi-staff">
      <h2>{a('Jäsenten tuonti', 'Import members')}</h2>
      <p>
        {a(
          'Vain kuvitteellisia testijäseniä. Tuonti lisää uusia jäseniä ja ohittaa aiemmin tuodut.',
          'Fictional test members only. Import adds new members and skips previous imports.',
        )}
      </p>
      <button className="secondary" onClick={example}>
        {a('Luo API-testiaineisto', 'Generate API sample')}
      </button>
      <details>
        <summary>{a('Tuo CSV-tiedosto', 'Import a CSV file')}</summary>
        <p>
          {a(
            'Enintään 250 riviä. Käytä luotuja testiosoitteita.',
            'Up to 250 rows. Use generated test addresses.',
          )}
        </p>
        <a
          download="klubi.csv"
          href={
            'data:text/csv;charset=utf-8,' +
            encodeURIComponent(
              'externalId,email,firstName,lastName\r\n' +
                scope +
                '-' +
                crypto.randomUUID() +
                ',' +
                testAddress() +
                ',Aino,Esimerkki\r\n',
            )
          }
        >
          {a('Lataa CSV-malli', 'Download CSV template')}
        </a>
        <input
          aria-label="Klubi CSV"
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const file = e.target.files[0]
            e.target.value = ''
            select(null)
            if (!file) return
            try {
              if (file.size > 200000) throw Error()
              select({ csv: await file.text(), file: file.name })
            } catch {
              setProblem(a('Tarkista tiedosto (enintään 200 kt).', 'Check the file (200 KB maximum).'))
            }
          }}
        />
      </details>
      {problem && <p role="alert">{problem}</p>}
      {source && (
        <>
          {source.rows?.map((r) => (
            <p key={r.email}>
              {r.firstName} {r.lastName}
              <br />
              <strong>{r.email}</strong>
            </p>
          )) ?? <p>{source.file}</p>}
          {!result?.committed && (
            <button className="secondary" onClick={() => check()}>
              {a('Tarkista tuonti', 'Preview import')}
            </button>
          )}
          {result && (
            <div className="survey-note" role="status">
              <strong>{result.committed ? a('Tuotu', 'Imported') : a('Esikatselu', 'Preview')}</strong>
              <p>
                {result.add} {a('uutta', 'new')} · {result.skipped} {a('ohitettu', 'skipped')} ·{' '}
                {result.errors.length} {a('virhettä', 'errors')}
              </p>
              {result.errors.map((e) => (
                <p key={e.row + e.reason}>
                  {a('Tietue', 'Record')} {e.row} · {reasons[e.reason]}
                </p>
              ))}
              {result.add > 0 && result.version && (
                <button className="primary" onClick={() => check(result.version)}>
                  {a('Tuo jäsenet', 'Import members')}
                </button>
              )}
            </div>
          )}
          <button onClick={() => select(null)}>{a('Tyhjennä tuonti', 'Clear import')}</button>
        </>
      )}
    </section>
  )
}

export function MemberProfile({ m, a, run, scope, lang, notify }) {
  const p = m.profile
  const [address, setAddress] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState(false)
  const identity = { id: m.id, revision: p.revision ?? 0 }
  const date = (ms) => new Date(ms).toLocaleString(lang, { timeZone: 'Europe/Helsinki' })
  async function edit(changes) {
    if (await run('/klubi/edit', { ...identity, ...changes }, true)) notify(a('Tallennettu', 'Saved'))
  }
  async function change(e) {
    e.preventDefault()
    const result = await run(
      '/klubi/change-email',
      { ...identity, email: address, checked: true, lang, code: sent ? code : undefined },
      sent,
    )
    if (!result) return
    if (!sent) setSent(true)
    else
      notify(
        a(
          'Osoite vaihdettu. Testi-ilmoitus vanhaan osoitteeseen.',
          'Email updated. Simulated notice to the old address.',
        ),
      )
  }
  return (
    <section className="editor-body klubi-staff">
      <h2>
        {a('Jäsen', 'Member')} #{m.id} ·{' '}
        {p.suspended ? a('Suljettu', 'Suspended') : a('Aktiivinen', 'Active')}
      </h2>
      <strong>{m.email}</strong>
      <p>
        {p.verifiedAt
          ? a('Vahvistettu', 'Verified') + ' ' + date(p.verifiedAt)
          : a('Ei vahvistettu', 'Unverified')}
      </p>
      {m.external_id && (
        <p>
          {a('Ulkoinen tunniste', 'External ID')} · {m.external_id}
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          edit(Object.fromEntries(new FormData(e.currentTarget)))
        }}
      >
        <div className="paired">
          <label>
            {a('Etunimi', 'First name')}
            <input name="firstName" required maxLength={80} defaultValue={p.firstName} />
          </label>
          <label>
            {a('Sukunimi', 'Last name')}
            <input name="lastName" required maxLength={80} defaultValue={p.lastName} />
          </label>
        </div>
        <button className="secondary">{a('Tallenna nimi', 'Save name')}</button>
      </form>
      <p>
        {a('Sähköpostimarkkinointi', 'Email marketing')} ·{' '}
        {p.marketing ? a('Sallittu', 'Opted in') : a('Ei käytössä', 'Off')}
      </p>
      {!p.suspended && (
        <details>
          <summary>{a('Vaihda sähköpostiosoite', 'Change email address')}</summary>
          <form onSubmit={change}>
            <p>
              {a(
                'Vahvistus sulkee istunnot ja poistaa markkinointiluvan. Jäsenyys ja kupongit säilyvät.',
                'Confirmation ends sessions and turns off marketing. Membership and coupons stay intact.',
              )}
            </p>
            <label>
              {a('Uusi testiosoite', 'New test address')}
              <input
                type="email"
                required
                autoComplete="off"
                disabled={sent}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
            {!sent && (
              <button type="button" onClick={() => setAddress(testAddress())}>
                {a('Luo testiosoite', 'Generate test address')}
              </button>
            )}
            <label className="planner-toggle">
              <input required type="checkbox" disabled={sent} />
              {a('Olen tarkistanut henkilöllisyyden', 'I have verified the member’s identity')}
            </label>
            {sent && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      setCode((await request('offers/' + scope + '/test-inbox', {})).code)
                      setError(false)
                    } catch {
                      setError(true)
                    }
                  }}
                >
                  {a('Täytä koodi testipostista', 'Fill code from test inbox')}
                </button>
                {error && <p role="alert">{a('Pyydä uusi koodi.', 'Request a new code.')}</p>}
                <label>
                  {a('Vahvistuskoodi', 'Verification code')}
                  <input
                    required
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSent(false)
                    setCode('')
                    setError(false)
                  }}
                >
                  {a('Aloita alusta', 'Start over')}
                </button>
              </>
            )}
            <button className="primary">
              {sent ? a('Vahvista vaihto', 'Confirm change') : a('Lähetä testikoodi', 'Send test code')}
            </button>
          </form>
        </details>
      )}
      <details>
        <summary>
          {a('Käytetyt kupongit', 'Used coupons')} · {m.receipts.length}
        </summary>
        {m.receipts.map((r, i) => (
          <p key={i}>
            {r.campus && (r.campus === 'pajulahti' ? 'Pajulahti · ' : 'Kisakallio · ')}
            {r.title[lang] || r.title.fi} · {date(r.usedAt)}
          </p>
        ))}
      </details>
      <div className="item-tools">
        <button onClick={() => edit({ revoke: true })}>{a('Sulje istunnot', 'End sessions')}</button>
        <button
          onClick={() => {
            if (confirm(a('Vahvista tilan muutos', 'Confirm status change')))
              edit({ suspended: !p.suspended })
          }}
        >
          {p.suspended ? a('Aktivoi', 'Reactivate') : a('Sulje jäsenyys', 'Suspend membership')}
        </button>
      </div>
    </section>
  )
}
