import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  Copy,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react'
import { request, useGuide } from './common'
import './klubiAccess.css'

export function testAddress() {
  const id = crypto.randomUUID().replaceAll('-', '').slice(0, 24)
  return 'test-' + id + '@klubi.example.invalid'
}

export default function KlubiAccess({ wallet, panel, show, email }) {
  const { scope, lang } = useGuide()
  const { data, busy, error, session } = wallet
  const t = (fi, en, sv) => ({ fi, en, sv })[lang]
  const campus = scope === 'kisakallio' ? 'Kisakallio' : 'Pajulahti'
  const pilot = data.klubiMail === 'pilot'
  const [delivered, setDelivered] = useState(false)
  const signedIn = !!data.member
  const login = t('Kirjaudu tai liity Klubiin', 'Sign in or join Klubi', 'Logga in eller gå med i Klubben')
  const join = t('Liity Klubiin', 'Join Klubi', 'Gå med i Klubben')
  const recover = t('Palauta tilin käyttö', 'Recover account', 'Återställ åtkomst')
  const [address, setAddress] = useState('')
  const [register, setRegister] = useState(null)
  const marketingLabel = t(
    'Haluan saada sähköpostitse Klubin etuja, tarjouksia ja uutisia.',
    'Email me Klubi benefits, offers and news.',
    'Jag vill få förmåner, erbjudanden och nyheter från Klubben via e-post.',
  )
  const [pending, setPending] = useState(false)
  const [sending, setSending] = useState(false)
  const [until, wait] = useState(0)
  const [code, setCode] = useState('')
  const [mail, setMail] = useState(null)
  const [failure, report] = useState('')
  const [copied, copy] = useState(false)
  const otp = useRef()
  const working = busy || sending
  const legacy = panel === 'legacy'
  const alert = failure || error
  const path = 'offers/' + scope
  const message = {
    'restricted-address': t(
      'Käytä testiin hyväksyttyä sähköpostia tai luo testiosoite.',
      'Use the approved email address or generate a test address.',
      'Använd den godkända e-postadressen eller skapa en testadress.',
    ),
    delivery: t(
      'Koodin lähetys epäonnistui. Yritä uudelleen hetken kuluttua.',
      'We couldn’t send the code. Try again shortly.',
      'Koden kunde inte skickas. Försök igen om en stund.',
    ),
    rate: t('Yritä viiden minuutin kuluttua.', 'Try again in five minutes.', 'Försök igen om fem minuter.'),
    'test-address': t(
      'Käytä tässä esikatselussa vain luotua testiosoitetta.',
      'Use only a generated test address in this preview.',
      'Använd bara en skapad testadress här.',
    ),
    'invalid-code': t(
      'Koodi on virheellinen tai vanhentunut. Tarkista uusin koodi tai pyydä uusi.',
      'Invalid or expired code. Check the latest code or request another.',
      'Koden är fel eller har gått ut. Kontrollera den senaste koden eller begär en ny.',
    ),
    reception: t('Ota yhteyttä vastaanottoon.', 'Please contact reception.', 'Kontakta receptionen.'),
    validation: t(
      'Tarkista nimi ja hyväksy ehdot.',
      'Check your name and accept the terms.',
      'Kontrollera namnet och godkänn villkoren.',
    ),
    'join-first': t(
      'Ei tiliä. Aloita alusta ja liity Klubiin.',
      'No account here yet. Start again to join Klubi.',
      'Du har inget konto här än. Välj Gå med i Klubben.',
    ),
    unavailable: t(
      'Tarkista kampus, sähköposti ja koodi.',
      'Check the campus, email and code.',
      'Kontrollera campus, e-post och kod.',
    ),
    cooldown: t(
      'Odota 30 sekuntia ennen uutta koodia.',
      'Wait 30 seconds before requesting another code.',
      'Vänta 30 sekunder innan du begär en ny kod.',
    ),
  }
  useEffect(() => {
    if (!until) return
    const id = setTimeout(() => wait(0), Math.max(0, until - Date.now()))
    return () => clearTimeout(id)
  }, [until])
  useEffect(() => {
    if (pending) otp.current?.focus()
  }, [pending])
  useEffect(() => {
    if (!panel) {
      setRegister(null)
      setAddress('')
      setPending(false)
      setMail(null)
      setCode('')
      report('')
      copy(false)
    }
  }, [panel])
  function choose(step) {
    setRegister(null)
    setPending(false)
    setMail(null)
    setCode('')
    report('')
    show(step)
  }
  async function send() {
    setSending(true)
    report('')
    wallet.clearError()
    try {
      const result = await request(path + '/code', { email: address, intent: panel, lang })
      setDelivered(result.delivery === 'email')
      setCode('')
      setMail(null)
      setPending(true)
      wait(Date.now() + 30000)
    } catch (e) {
      report(e.message)
    } finally {
      setSending(false)
    }
  }
  async function inbox() {
    setSending(true)
    try {
      setMail(await request(path + '/test-inbox', {}))
    } catch (e) {
      report(e.message)
    } finally {
      setSending(false)
    }
  }
  async function submit(e) {
    e.preventDefault()
    if (working) return
    const form = new FormData(e.currentTarget)
    if (legacy) return session({ email: address, access: form.get('access').trim() })
    if (register)
      return session(
        {
          email: address,
          lang,
          firstName: form.get('firstName'),
          lastName: form.get('lastName'),
          marketing: form.has('marketing'),
          terms: form.has('terms'),
          remember: register.remember,
        },
        'register',
      )
    if (!pending) return send()
    report('')
    const remember = form.has('remember')
    if ((await session({ email: address, intent: panel, code, remember }, 'verify'))?.register) {
      setRegister({ remember })
      setCode('')
      setMail(null)
    }
  }
  return (
    <div className="klubi-access">
      <div className="klubi-card">
        <div className="klubi-campus">
          <Star size={15} aria-hidden /> {data.sharedKlubi ? 'Pajulahti · Kisakallio' : campus}
        </div>
        <h2>{t('Oma Klubi', 'My Klubi', 'Min Klubb')}</h2>
        <p role="status">
          {signedIn ? (
            <>
              <BadgeCheck size={18} aria-hidden />
              {t('Olet kirjautunut sisään', 'You’re signed in', 'Du är inloggad')}
            </>
          ) : (
            t(
              'Jäsenedut ja käytetyt kupongit myös uudella puhelimella.',
              'Access your benefits and coupon history on any phone.',
              'Se dina förmåner och använda kuponger också på en ny telefon.',
            )
          )}
        </p>
        <div className="klubi-actions">
          <button
            type="button"
            disabled={working}
            aria-expanded={['login', 'account', 'recover', 'legacy'].includes(panel)}
            onClick={() => choose(panel ? '' : signedIn ? 'account' : 'login')}
          >
            {signedIn ? 'Klubi' : login}
            <ChevronDown size={17} aria-hidden />
          </button>
        </div>
      </div>
      {panel && (
        <div className="klubi-panel">
          <div className="klubi-heading">
            <h3>
              {signedIn
                ? t('Oma tili', 'My account', 'Mitt konto')
                : legacy
                  ? t('Vastaanoton koodi', 'Reception code', 'Kod från receptionen')
                  : register
                    ? join
                    : panel === 'recover'
                      ? recover
                      : login}
            </h3>
            <button
              type="button"
              disabled={working}
              aria-label={t('Sulje', 'Close', 'Stäng')}
              onClick={() => choose('')}
            >
              <X size={20} />
            </button>
          </div>
          {signedIn ? (
            <>
              {data.account && (
                <>
                  <strong>
                    {data.account.firstName} · {t('Jäsennumero', 'Member ID', 'Medlemsnummer')}{' '}
                    {data.account.id}
                  </strong>
                  {data.account.receipts?.length > 0 && (
                    <details>
                      <summary>
                        {t(
                          'Käytetyt kupongit molemmilla kampuksilla',
                          'Used coupons at both campuses',
                          'Använda kuponger på båda campusen',
                        )}{' '}
                        · {data.account.receipts.length}
                      </summary>
                      {data.account.receipts.map((r, i) => (
                        <p key={i}>
                          <strong>{r.campus === 'pajulahti' ? 'Pajulahti' : 'Kisakallio'}</strong> ·{' '}
                          {r.title[lang] || r.title.fi} ·{' '}
                          {new Date(r.usedAt).toLocaleString(lang, { timeZone: 'Europe/Helsinki' })}
                        </p>
                      ))}
                    </details>
                  )}
                  {data.testAddress && (
                    <label className="klubi-remember">
                      <input
                        type="checkbox"
                        checked={data.account.marketing}
                        disabled={working}
                        onChange={(e) => session({ marketing: e.target.checked, lang }, 'marketing')}
                      />
                      {marketingLabel}
                    </label>
                  )}
                </>
              )}
              {data.testAddress && (
                <div className="klubi-test">
                  <small>
                    {t(
                      'Testiosoite toiselle laitteelle',
                      'Test address for a second device',
                      'Testadress för en annan enhet',
                    )}
                  </small>
                  <strong id="klubi-test-address">{data.testAddress}</strong>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(data.testAddress)
                        copy(true)
                      } catch {
                        copy(false)
                        window
                          .getSelection()
                          ?.selectAllChildren(document.getElementById('klubi-test-address'))
                      }
                    }}
                  >
                    <Copy size={16} aria-hidden />
                    {copied
                      ? t('Kopioitu', 'Copied', 'Kopierad')
                      : t('Kopioi osoite', 'Copy address', 'Kopiera adress')}
                  </button>
                </div>
              )}
              <p>
                {t(
                  'Kirjaudu ulos yhteiskäyttöiseltä laitteelta. Kuponkihistoriasi säilyy tililläsi.',
                  'Sign out on shared devices. Your receipt history stays in your account.',
                  'Logga ut på delade enheter. Din kuponghistorik finns kvar på ditt konto.',
                )}
              </p>
              <button type="button" className="secondary" disabled={working} onClick={() => session()}>
                <LogOut size={18} aria-hidden />
                {t('Kirjaudu ulos Klubista', 'Sign out of Klubi', 'Logga ut ur Klubben')}
              </button>
              <button
                className="klubi-link"
                type="button"
                disabled={working}
                onClick={() => session({}, 'logout-all')}
              >
                {t(
                  'Kirjaudu ulos kaikilta laitteilta',
                  'Sign out on all devices',
                  'Logga ut på alla enheter',
                )}
              </button>
            </>
          ) : (
            <form onSubmit={submit}>
              <fieldset key={register ? 'register' : pending ? 'verify' : 'address'} disabled={working}>
                {register ? (
                  <>
                    <div className="klubi-test">
                      <BadgeCheck size={18} aria-hidden /> {t('Vahvistettu', 'Verified', 'Verifierad')}
                      <strong>{address}</strong>
                    </div>
                    <p>
                      {t(
                        'Käytä vain keksittyä nimeä.',
                        'Use a fictional name only.',
                        'Använd endast ett påhittat namn.',
                      )}
                    </p>
                    <label>
                      {t('Etunimi', 'First name', 'Förnamn')}
                      <input name="firstName" required autoComplete="off" maxLength={80} />
                    </label>
                    <label>
                      {t('Sukunimi', 'Last name', 'Efternamn')}
                      <input name="lastName" required autoComplete="off" maxLength={80} />
                    </label>
                    <details>
                      <summary>
                        {t(
                          'Testijäsenyyden ehdot ja tietosuoja',
                          'Test terms and privacy notice',
                          'Testvillkor och dataskydd',
                        )}
                      </summary>
                      <p>
                        {delivered
                          ? t(
                              'Testitili on maksuton. Eduilla ei ole rahallista arvoa. Tallennamme testinimen, sähköpostin ja kuponkihistorian myös varmuuskopioihin. Brevo lähettää vain vahvistuskoodit. Vastaanotto auttaa tietojen korjauksessa ja tilin poistossa.',
                              'This test account is free. Benefits have no cash value. We store your test name, email and coupon history, including in backups. Brevo sends verification codes only. Reception can help with corrections and deletion.',
                              'Testkontot är kostnadsfritt. Förmånerna saknar penningvärde. Vi sparar testnamn, e-post och kuponghistorik även i säkerhetskopior. Brevo skickar bara verifieringskoder. Receptionen hjälper till med rättelser och radering.',
                            )
                          : t(
                              'Testitili on maksuton. Eduilla ei ole rahallista arvoa. Tallennamme nimen, testiosoitteen, valinnat ja kuponkihistorian. Vastaanotto voi korjata tietoja ja auttaa tilin poistossa. Sähköposteja ei lähetetä.',
                              'This test account is free. Benefits have no cash value. We store the name, test email, preferences and coupon history. Reception can correct data and help with deletion. No emails are sent.',
                              'Testkontot är kostnadsfritt. Förmånerna saknar penningvärde. Vi sparar namn, testadress, val och kuponghistorik. Receptionen kan rätta uppgifter och hjälpa med radering. Ingen e-post skickas.',
                            )}
                      </p>
                    </details>
                    <label className="klubi-remember">
                      <input name="terms" type="checkbox" required />
                      {t(
                        'Hyväksyn testijäsenyyden ehdot',
                        'I accept the test membership terms',
                        'Jag godkänner testvillkoren',
                      )}
                    </label>
                    {!delivered && (
                      <label className="klubi-remember">
                        <input name="marketing" type="checkbox" />
                        {marketingLabel} {t('(valinnainen)', '(optional)', '(frivilligt)')}
                      </label>
                    )}
                    <button className="primary" type="submit">
                      {join}
                      <ArrowRight size={17} aria-hidden />
                    </button>
                    <button className="klubi-link" type="button" onClick={() => choose('login')}>
                      {t('Aloita alusta', 'Start over', 'Börja om')}
                    </button>
                  </>
                ) : !pending ? (
                  <>
                    {!legacy && (
                      <div className="klubi-test">
                        <strong>{t('Testitila', 'Test mode', 'Testläge')}</strong>
                        <p>
                          {pilot
                            ? t(
                                'Saat koodin testiin hyväksyttyyn sähköpostiisi Brevon kautta. Luotu testiosoite käyttää selaimen testipostia.',
                                'Brevo sends a code to your approved email. Generated addresses use the browser’s test inbox.',
                                'Brevo skickar en kod till din godkända e-postadress. Skapade testadresser använder webbläsarens testinkorg.',
                              )
                            : t(
                                'Koodi näkyy selaimen testipostissa. Pidä testiosoite omana tietonasi, sillä sillä pääsee testitilillesi.',
                                'Codes appear in the browser’s test inbox. Keep your test address private. Anyone here who knows it can sign in.',
                                'Koden visas i webbläsarens testinkorg. Håll testadressen privat. Alla här som känner till den kan logga in.',
                              )}
                        </p>
                        {panel === 'login' && (
                          <button type="button" onClick={() => setAddress(testAddress())}>
                            {t('Luo testiosoite', 'Generate test address', 'Skapa testadress')}
                          </button>
                        )}
                      </div>
                    )}

                    {panel === 'recover' && (
                      <p>
                        {t(
                          'Uusi koodi kirjaa sinut ulos muilta laitteilta, kun vahvistat sen. Käytetyt kupongit säilyvät.',
                          'Verifying the new code signs you out on other devices and preserves your coupon history.',
                          'När du bekräftar koden loggas du ut på andra enheter. Kuponghistoriken sparas.',
                        )}
                      </p>
                    )}
                    <label>
                      {t('Jäsenen sähköposti', 'Member email', 'Medlemmens e-post')}
                      <input
                        ref={email}
                        type="email"
                        name="email"
                        autoComplete={pilot ? 'email' : 'off'}
                        autoCapitalize="none"
                        maxLength={254}
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                      />
                    </label>
                    {legacy && (
                      <label>
                        {t('Klubi-koodi', 'Klubi code', 'Klubbkod')}
                        <input type="password" autoComplete="off" name="access" required />
                      </label>
                    )}
                    <button type="submit" className="primary">
                      {legacy
                        ? t('Kirjaudu Klubiin', 'Sign in to Klubi', 'Logga in i Klubben')
                        : t('Lähetä koodi', 'Send code', 'Skicka kod')}
                      <ArrowRight size={17} aria-hidden />
                    </button>
                    {panel === 'login' && (
                      <>
                        <button type="button" className="klubi-link" onClick={() => choose('recover')}>
                          {recover}
                        </button>
                        <button type="button" className="klubi-link" onClick={() => choose('legacy')}>
                          <KeyRound size={15} aria-hidden />
                          {t(
                            'Käytä vastaanoton koodia',
                            'Use a reception code',
                            'Använd en kod från receptionen',
                          )}
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <p>
                      {t(
                        'Syötä osoitteeseen lähetetty koodi 10 minuutin kuluessa.',
                        'Enter the code sent to this address within 10 minutes.',
                        'Ange koden som skickats till adressen inom 10 minuter.',
                      )}{' '}
                      <strong>{address}</strong>
                    </p>
                    {delivered ? (
                      <p role="status">
                        {t(
                          'Tarkista myös roskaposti. Syötä koodi tässä selaimessa.',
                          'Check your spam folder too. Enter the code in this browser.',
                          'Kontrollera även skräpposten. Ange koden i denna webbläsare.',
                        )}
                      </p>
                    ) : (
                      <div className="klubi-test">
                        <button
                          type="button"
                          aria-expanded={!!mail}
                          onClick={() => (mail ? setMail(null) : inbox())}
                        >
                          <Mail size={18} aria-hidden />
                          {t('Testiposti', 'Test inbox', 'Testinkorg')}
                        </button>
                        {mail && (
                          <div role="status">
                            <p>{mail.text}</p>
                            <button
                              type="button"
                              onClick={() => {
                                setCode(mail.code)
                                setMail(null)
                                otp.current?.focus()
                              }}
                            >
                              {t('Täytä koodi', 'Fill code', 'Fyll i koden')}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    <label>
                      {t('Kertakoodi', 'One-time code', 'Engångskod')}
                      <input
                        ref={otp}
                        name="code"
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))}
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        pattern="[0-9]{6}"
                        maxLength={6}
                        required
                        placeholder="000000"
                      />
                    </label>
                    <label className="klubi-remember">
                      <input type="checkbox" name="remember" />
                      {t(
                        'Muista tämä laite 90 päivää',
                        'Remember this device for 90 days',
                        'Kom ihåg enheten i 90 dagar',
                      )}
                    </label>
                    <small>
                      {t(
                        'Valitse vain omalla laitteellasi.',
                        'Only select this on your own device.',
                        'Välj bara på din egen enhet.',
                      )}
                    </small>
                    <button type="submit" className="primary">
                      <ShieldCheck size={18} aria-hidden />
                      {t('Vahvista ja jatka', 'Verify and continue', 'Bekräfta och fortsätt')}
                    </button>
                    <div className="klubi-options">
                      <button type="button" className="klubi-link" onClick={() => choose(panel)}>
                        {t('Vaihda osoite', 'Change address', 'Byt adress')}
                      </button>
                      <button type="button" className="klubi-link" disabled={!!until} onClick={send}>
                        {t('Lähetä uudelleen', 'Resend code', 'Skicka igen')}
                      </button>
                    </div>
                  </>
                )}
              </fieldset>
            </form>
          )}
          {alert && (
            <p role="alert">
              {message[alert] ||
                t(
                  'Pyyntö epäonnistui. Yritä uudelleen.',
                  'Request failed. Try again.',
                  'Begäran misslyckades. Försök igen.',
                )}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
