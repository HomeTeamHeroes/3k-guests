import React, { useEffect, useLayoutEffect, useRef, useState, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/barlow-semi-condensed/latin-600.css'
import '@fontsource/barlow-semi-condensed/latin-700.css'
import '@fontsource/barlow-semi-condensed/latin-800.css'
import './style.css'
import {
  Guide,
  Icon,
  Lang,
  Photo,
  Action,
  guestLink,
  request,
  useGuide,
  guestDesign,
  guestLanguage,
  standardLogo,
  assetBase,
} from './common'
import { Guestbook, Stay, Stories, Dining } from './Guestbook'
import Programme from './Programme'
import { HoursRow, OpeningHours } from './Hours'
import { guestDate } from './guestDay'
import { searchGuide } from './guideSearch'
import { readPosition, positionGuide } from './readingPosition'
import './visitor.css'
import './hybrid.css'
import './glass.css'
const phone = import.meta.env.MODE === 'phone'
const demo = import.meta.env.MODE === 'demo' || phone
const hybrid = guestDesign === 'hybrid'
const OmaKlubi = demo && lazy(() => import('./OmaKlubi'))
const Admin = phone ? lazy(() => import('./PhoneAdmin')) : !demo && lazy(() => import('./Admin'))
const Survey = (!demo || phone) && lazy(() => import('./Survey'))
const CampusMap = !demo && lazy(() => import('./Map'))
const preview = !demo && location.pathname.startsWith('/preview')
const Home = (demo && !phone) || preview ? Guestbook : Programme
const base = demo ? import.meta.env.BASE_URL.slice(0, -1) : preview ? '/preview' : ''
const appPath = location.pathname.slice(phone ? base.length : 0).replace(/\/$/, '')
const campuses = ['pajulahti', 'kisakallio']
const styles = { glass: 'Glass', classic: 'Classic' }
// Staff previews shouldn't read or change the visitor's preferences.
function readPreference(key) {
  if (preview) return null
  try {
    return localStorage.getItem('guide.' + key)
  } catch {
    return null
  }
}
function savePreference(key, value) {
  if (preview) return
  try {
    localStorage.setItem('guide.' + key, value)
  } catch {
    // Keep the guide usable in browsers that block or limit storage.
  }
}
const getLang = () =>
  guestLanguage(new URLSearchParams(location.search).get('lang') || readPreference('language'))
function current() {
  const path = location.pathname.slice(base.length).replace(/\/index\.html$/, '/')
  const [id, page = 'home', poi] = path.split('/').filter(Boolean)
  const params = new URLSearchParams(location.search)
  const requested = params.get('ui')
  const ui = Object.hasOwn(styles, requested) ? requested : null
  return {
    id,
    page,
    poi,
    topic: location.hash.slice(1),
    category: params.get('category'),
    ui,
    style: ui || (readPreference('style') === 'classic' ? 'classic' : 'glass'),
  }
}
function Topography() {
  return (
    <svg
      className="contours"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 1440 940"
      fill="none"
    >
      {Array.from({ length: 26 }, (_, i) => (
        <g key={i} stroke="currentColor" strokeWidth="1">
          <path
            transform={'translate(' + -i * 9 + ' ' + -i * 10 + ')'}
            d="M -90 682 C 63 663 227 504 193 407 S 119 287 296 231 S 364 -12 549 -38 S 774 20 922 -105"
          />
          <path
            transform={'translate(' + i * 10 + ' ' + i * 9 + ')'}
            d="M 443 1044 C 571 838 715 1005 799 830 S 1072 840 1125 645 S 1146 459 1324 434 S 1365 200 1575 235"
          />
        </g>
      ))}
    </svg>
  )
}
function Brand() {
  const { data, t } = useGuide()
  const { logo, brand } = data.shared
  const standard = logo === '/images/logo.svg'
  return (
    <img
      className={standard ? 'wordmark' : 'custom-brand'}
      src={standard ? standardLogo() : logo}
      alt={t(brand)}
    />
  )
}
function StyleBanner() {
  const { t, style, changeStyle, bannerHidden, dismissStyleBanner } = useGuide()
  if (bannerHidden) return null
  return (
    <div className="style-banner" role="group" aria-labelledby="style-label">
      <span id="style-label">
        <Icon name="Palette" size={18} />
        {t({ fi: 'Ulkoasu', en: 'Style', sv: 'Utseende' })}
      </span>
      {Object.entries(styles).map(([value, name]) => (
        <button key={value} type="button" aria-pressed={style === value} onClick={() => changeStyle(value)}>
          <Icon name="Check" size={16} strokeWidth={2.25} />
          {name}
        </button>
      ))}
      <button
        className="style-dismiss"
        type="button"
        aria-label={t({
          fi: 'Piilota ulkoasun valinta',
          en: 'Hide style selector',
          sv: 'Dölj utseendeväljaren',
        })}
        onClick={dismissStyleBanner}
      >
        <Icon name="X" size={20} />
      </button>
    </div>
  )
}
function StylePicker({ footer = false }) {
  const { t, bannerHidden, style, changeStyle } = useGuide()
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const menu = useRef(null)
  const menuId = React.useId()
  const label = footer
    ? t({ fi: 'Vaihda ulkoasua', en: 'Change style', sv: 'Byt utseende' })
    : t({ fi: 'Näytä ulkoasun valinta', en: 'Show style selector', sv: 'Visa utseendeväljaren' })

  useLayoutEffect(() => {
    if (!open) return
    const picker = trigger.current.parentElement
    menu.current.querySelector('[aria-checked="true"]').focus({ preventScroll: true })
    const outside = (event) => {
      if (!picker.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  function close() {
    setOpen(false)
    trigger.current.focus({ preventScroll: true })
  }
  function handleKey(event) {
    const key = event.key
    if (open && (key === 'Escape' || key === 'Tab')) {
      if (key === 'Escape') event.preventDefault()
      close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return
    if (!open && (key === 'Home' || key === 'End')) return
    event.preventDefault()
    if (!open) return setOpen(true)
    const options = Array.from(menu.current.children)
    const index = options.indexOf(document.activeElement)
    const next =
      key === 'Home' ? 0 : key === 'End' ? options.length - 1 : index + (key === 'ArrowDown' ? 1 : -1)
    options[(next + options.length) % options.length].focus({ preventScroll: true })
  }
  if (!bannerHidden) return null
  return (
    <div className={footer ? 'style-picker footer-picker' : 'style-picker'} onKeyDown={handleKey}>
      <button
        ref={trigger}
        type="button"
        className={footer ? 'style-restore' : 'style-palette'}
        aria-label={label}
        title={footer ? undefined : label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon name="Palette" size={footer ? 18 : 20} />
        {footer && label}
      </button>
      {open && (
        <div ref={menu} className="style-menu" id={menuId} role="menu" aria-label={label}>
          {Object.entries(styles).map(([value, name]) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={style === value}
              tabIndex={-1}
              onClick={() => {
                close()
                changeStyle(value)
              }}
            >
              {name}
              {style === value && <Icon name="Check" size={18} strokeWidth={2.25} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
function LanguageTools() {
  const { u, lang, setLang } = useGuide()
  return (
    <>
      <StylePicker />
      <Lang {...{ lang, setLang }} label={u('language')} />
    </>
  )
}
function Selector({ data, choose, back }) {
  const { t, u, design, style, campusPath } = useGuide()
  return (
    <div
      className="selector"
      data-design={design}
      data-glass={design !== 'paper' || undefined}
      data-style={style}
    >
      <Topography />
      <StyleBanner />
      <header className="select-top">
        <Brand />
        <LanguageTools />
      </header>
      <main id="main" className="choose">
        <div className="intro">
          <span className="overline">{u('label')}</span>
          <h1>{u('choose')}</h1>
        </div>
        <div className="campuses">
          {campuses.map((id) => {
            const c = data[id],
              photo = c.media.find((m) => m.id === c.hero)
            return (
              <a
                key={id}
                href={campusPath(id)}
                onClick={(e) => {
                  e.preventDefault()
                  choose(id)
                }}
                className="campus-card"
              >
                <Photo image={photo} alt={t(photo?.title)} priority />
                <div className="campus-heading">
                  <div>
                    <h2>{t(c.name)}</h2>
                    <span>
                      <Icon name="MapPin" size={19} />
                      {t(c.city)}
                    </span>
                  </div>
                  <span className="round">
                    <Icon name="ArrowRight" size={26} />
                  </span>
                </div>
              </a>
            )
          })}
        </div>
        {back && (
          <button className="back" onClick={back}>
            <Icon name="ArrowLeft" />
            {u('back')}
          </button>
        )}
        <StylePicker footer />
      </main>
    </div>
  )
}
function Header() {
  const { t, u, c, go, scroller } = useGuide()
  const directory = c.pages.find((p) => p.id === 'services')
  const home = c.menu.find((i) => i.target === 'page:home')
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const surface = hybrid ? scroller.current : window
    const update = () => setScrolled((surface.scrollY ?? surface.scrollTop) > 8)
    update()
    surface.addEventListener('scroll', update, { passive: true })
    return () => surface.removeEventListener('scroll', update)
  }, [scroller])
  return (
    <header className={'guest-head' + (scrolled ? ' scrolled' : '')}>
      <div className="wrap guest-tools">
        <button
          className="logo"
          aria-label={home ? t(home.title) + ' · ' + t(c.name) : undefined}
          onClick={() => go('page:home')}
        >
          <Brand />
        </button>
        {directory && (
          <Action
            target="page:services"
            focusSearch
            className="contents-link"
            aria-label={u('guideSearch') || u('guideMenu') || t(directory.title)}
          >
            <Icon name="Search" size={24} />
          </Action>
        )}
        <LanguageTools />
      </div>
    </header>
  )
}
function PageHeading({ item }) {
  const { t, u, back, c, photo, openSelector } = useGuide()
  const image = photo(item?.photo || c.hero)
  return (
    <div className="page-banner">
      {image && <Photo image={image} alt={item?.photo ? t(image.title) : ''} priority />}
      <div className="wrap">
        <button className="circle" aria-label={u('back')} onClick={back}>
          <Icon name="ArrowLeft" />
        </button>
        <h1>{t(item?.title) || u('missing')}</h1>
        <button className="campus-switch" onClick={openSelector} aria-label={u('switch') + ' · ' + t(c.name)}>
          {t(c.name)}
          <Icon name="ChevronDown" size={17} />
        </button>
      </div>
    </div>
  )
}
function SearchResults({ query, search, list }) {
  const { t, u, photo, lang } = useGuide()
  const suggestions = {
    fi: ['Wi-Fi', 'Aamiainen', 'Pysäköinti', 'Sauna'],
    en: ['Wi-Fi', 'Breakfast', 'Parking', 'Sauna'],
    sv: ['Wi-Fi', 'Frukost', 'Parkering', 'Bastu'],
  }[lang]
  const resultLabel =
    list.length === 1
      ? t({ fi: 'tulos', en: 'result', sv: 'träff' })
      : t({ fi: 'tulosta', en: 'results', sv: 'träffar' })
  function suggest(value) {
    search(value)
    document.querySelector('.directory input')?.focus({ preventScroll: true })
  }
  return (
    <>
      {query && (
        <div className="search-summary">
          <span role="status">
            {list.length ? list.length + ' ' + resultLabel : lang === 'en' ? 'No results' : u('none')}
          </span>
          <button onClick={() => suggest('')}>{u('clear')}</button>
        </div>
      )}
      {query && !list.length && (
        <p className="search-hint">
          {t({
            fi: 'Kokeile lyhyempää hakusanaa tai valitse pikahaku.',
            en: 'Try a shorter search or choose a shortcut below.',
            sv: 'Prova ett kortare sökord eller välj en av genvägarna.',
          })}
        </p>
      )}
      {(!query || !list.length) && (
        <div
          className="suggestions"
          aria-label={t({ fi: 'Suositut haut', en: 'Popular searches', sv: 'Vanliga sökningar' })}
          role="group"
        >
          {suggestions.map((q) => (
            <button key={q} onClick={() => suggest(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
      {query && (
        <div className="guide-results">
          {list.map((i) => {
            const img = photo(i.photo)
            const detail = i.answer || t(i.body)
            const { link, badge } = guestLink(i.target, lang)
            return (
              <Action key={i.id} {...link} className="guide-result" data-result={i.id}>
                {img ? <Photo image={img} alt="" /> : <Icon name={i.icon || 'Info'} size={23} />}
                <span>
                  <strong>{t(i.title)}</strong>
                  {badge}
                  {detail && <small>{i.hours ? <HoursRow {...i.hours} /> : detail}</small>}
                </span>
                <Icon name={i.target?.startsWith('http') ? 'ArrowUpRight' : 'ChevronRight'} size={18} />
              </Action>
            )
          })}
        </div>
      )}
    </>
  )
}
function Section({ s, selectedCard }) {
  const { t, u, photo, c, date, lang } = useGuide()
  const isDir = s.layout === 'directory'
  const [query, setQuery] = useState(() => (isDir ? history.state?.query || '' : ''))
  function search(value) {
    setQuery(value)
    history.replaceState({ ...history.state, query: value }, '')
  }
  if (s.layout === 'stay') return <Stay s={s} />
  if (['carousel', 'features'].includes(s.layout)) return <Stories s={s} selectedCard={selectedCard} />
  if (['today', 'schedule'].includes(s.layout)) return <Dining s={s} />
  // The hybrid schedule already presents the menu before the weekly hours.
  if (hybrid && s.id === 'links' && s.items.every((i) => i.id === 'menu')) return null
  const term = query.trim()
  const list = isDir ? searchGuide(c, s, term, date, t) : s.items
  const hybridSearch = isDir && hybrid
  const receptionHours = s.id === 'reception' && t(s.title) && t(s.body)
  if (!demo && s.layout === 'map')
    return (
      <Suspense fallback={<Loading />}>
        <CampusMap />
      </Suspense>
    )
  return (
    <section id={'section-' + s.id} className={'block ' + s.layout}>
      {t(s.title) && (
        <div className="section-title">
          {receptionHours ? (
            <OpeningHours heading="h2" title={t(s.title)} value={t(s.body)} />
          ) : (
            <h2>{t(s.title)}</h2>
          )}
        </div>
      )}
      {!receptionHours && t(s.body) && <p>{t(s.body)}</p>}
      {isDir && (
        <label className="search">
          <Icon name="Search" />
          <input
            type="search"
            aria-label={u('guideSearch') || u('search')}
            placeholder={u('guideSearch') || u('search')}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      )}
      {hybridSearch && <SearchResults query={term} search={search} list={list} />}
      {isDir && !hybridSearch && !list.length && (
        <p role="status">{lang === 'en' ? 'No results' : u('none')}</p>
      )}
      {!(hybridSearch && term) && (
        <div className="tiles">
          {list.map((i) => {
            const img = photo(i.photo)
            const tile = ['photos', 'directory'].includes(s.layout)
            const { link, badge } = guestLink(i.target, lang)
            return (
              <Action key={i.id} className="tile" {...link} data-result={isDir ? i.id : undefined}>
                {img && <Photo image={img} alt={isDir ? '' : t(img.title)} />}
                <span className="tile-name">
                  <Icon name={i.icon} size={s.layout === 'quick' ? 24 : 21} />
                  <span>
                    <strong>{t(i.title)}</strong>
                    {badge}
                    {t(i.body) && <small>{t(i.body)}</small>}
                  </span>
                </span>
                {i.target && s.layout !== 'quick' && (
                  <Icon
                    name={i.target.startsWith('http') ? 'ArrowUpRight' : tile ? 'ArrowRight' : 'ChevronRight'}
                    size={19}
                  />
                )}
              </Action>
            )
          })}
        </div>
      )}
    </section>
  )
}
function Guest() {
  const [data, setData] = useState(),
    [error, setError] = useState(false)
  const [route, setRoute] = useState(current),
    [lang, setLang] = useState(getLang),
    [switching, switchCampus] = useState(false)
  const { id, page, poi, category, topic, ui, style } = route
  const [bannerHidden, setBannerHidden] = useState(() => readPreference('styleBannerDismissed') === 'true')
  const [now, setNow] = useState(() => new Date())
  const date = guestDate(now)
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60000)
    return () => clearInterval(interval)
  }, [])
  const scroller = useRef(null)
  const club = demo && page === 'oma-klubi'
  const c = campuses.includes(id) ? data?.[id] : undefined
  const t = (obj) => obj?.[lang] || obj?.fi || obj?.en || ''
  const u = (key) => t(data?.shared.ui[key])
  const photo = (id) => c?.media.find((m) => m.id === id)
  const pending = useRef({ saved: history.state?.position })
  function navigate(path, { replace = false, focusSearch = false, result } = {}) {
    const dest = new URL(path, location.origin)
    if (preview) dest.searchParams.set('lang', lang)
    if (dest.href === location.href && !switching && focusSearch) {
      const field = document.querySelector('.directory input')
      field?.scrollIntoView({ block: 'center' })
      field?.focus({ preventScroll: true })
      return
    }
    if (!replace) history.replaceState({ ...history.state, position: { ...readPosition(), result } }, '')
    const parent = replace ? history.state?.parent : id
    history[replace ? 'replaceState' : 'pushState']({ parent }, '', dest)
    pending.current = { focusSearch }
    setRoute(current())
    switchCampus(false)
  }
  function back() {
    if (history.state?.parent === id) history.back()
    else go('page:home', { replace: true })
  }
  // Carry explicit style links through navigation. Plain links use the saved preference.
  function campusPath(campus, suffix = '') {
    const path = base + '/' + campus + suffix + (demo ? '/?lang=' + lang : '')
    if (!ui) return path
    return path + (path.includes('?') ? '&' : '?') + 'ui=' + ui
  }
  function href(target) {
    const [kind, key] = target.split(':')
    if (kind === 'topic') return campusPath(id) + '#' + key
    if (!demo && kind === 'place') return campusPath(id, '/map/' + key)
    if (!demo && kind === 'category') return campusPath(id, '/map?category=' + key)
    return campusPath(id, key === 'home' ? '' : '/' + key)
  }
  // Repeated taps on the active tab take the guest to the top without
  // stacking duplicate destinations ahead of the previous screen.
  const go = (target, options) =>
    navigate(href(target), { replace: !topic && target === 'page:' + page, ...options })
  useEffect(() => {
    const guide = demo
      ? fetch(assetBase + 'guide.json', { cache: 'no-cache' }).then((response) => {
          if (!response.ok) throw new Error('Unable to load demo content')
          return response.json()
        })
      : request('guide' + (preview ? '?preview=1' : ''))
    guide.then(setData).catch(() => setError(true))
    const last = readPreference('campus')
    if (!demo && location.pathname === '/' && campuses.includes(last))
      navigate(campusPath(last), { replace: true })
    const previousRestoration = history.scrollRestoration
    history.scrollRestoration = 'manual'
    const pop = () => {
      pending.current = { saved: history.state?.position }
      if (demo) setLang(getLang())
      setRoute(current())
      switchCampus(false)
    }
    addEventListener('popstate', pop)
    return () => {
      history.scrollRestoration = previousRestoration
      removeEventListener('popstate', pop)
    }
  }, [])
  useEffect(() => {
    document.documentElement.lang = lang
    document.querySelector('meta[name="theme-color"]').content =
      guestDesign === 'paper' ? '#ffffff' : '#102e4c'
    savePreference('language', lang)
    if (demo || location.search.includes('lang=')) {
      const url = new URL(location.href)
      url.searchParams.set('lang', lang)
      history.replaceState(history.state, '', url)
    }
  }, [lang])
  useEffect(() => {
    if (campuses.includes(id)) savePreference('campus', id)
  }, [id])
  function changeLanguage(next) {
    if (next === lang) return
    pending.current = { saved: readPosition(), keepFocus: true }
    setLang(next)
  }
  function changeStyle(next) {
    // Only a deliberate selection changes the preference, never opening a shared URL.
    savePreference('style', next)
    if (next === style) return
    const url = new URL(location.href)
    url.searchParams.set('ui', next)
    history.replaceState(history.state, '', url)
    // Keep the current offset even on deep links. At the end, keep the footer in view.
    const { scrollTop, scrollHeight, clientHeight } = scroller.current || document.scrollingElement
    pending.current = {
      styleScroll: scrollTop,
      atBottom: scrollTop > 0 && scrollHeight - clientHeight - scrollTop <= 1,
    }
    setRoute(current())
  }
  function dismissStyleBanner() {
    savePreference('styleBannerDismissed', 'true')
    setBannerHidden(true)
    requestAnimationFrame(() => document.querySelector('.style-palette')?.focus({ preventScroll: true }))
  }
  useLayoutEffect(() => {
    if (pending.current.styleScroll !== undefined) {
      const surface = scroller.current || document.scrollingElement
      surface.scrollTop = pending.current.atBottom ? surface.scrollHeight : pending.current.styleScroll
      pending.current = {}
      return
    }
    if (!data || !c || switching) return
    const { saved, keepFocus, focusSearch } = pending.current
    pending.current = {}
    const surface = hybrid ? scroller.current : window
    const cancel = positionGuide(surface, saved, topic)
    if (!keepFocus) {
      const result =
        saved?.result &&
        Array.from(document.querySelectorAll('[data-result]')).find(
          (el) => el.dataset.result === saved.result,
        )
      const target = focusSearch
        ? document.querySelector('.directory input')
        : result || document.getElementById('topic-' + topic.split('/')[0])
      ;(target || document.getElementById('main'))?.focus({ preventScroll: true })
    }
    return cancel
  }, [route, lang, switching, data])
  const item = c?.pages.find((i) => i.id === page)
  useEffect(() => {
    if (data)
      document.title = [c && !switching ? t(item?.title) || u('missing') : u('choose'), u('label')].join(
        ' · ',
      )
  }, [item, lang, data, switching])
  if (error)
    return (
      <main className="center">
        <h2>
          {
            {
              fi: 'Oppaan lataaminen epäonnistui',
              en: 'Unable to load the guide',
              sv: 'Det gick inte att ladda guiden',
            }[lang]
          }
        </h2>
        <button className="primary" onClick={() => location.reload()}>
          {{ fi: 'Yritä uudelleen', en: 'Try again', sv: 'Försök igen' }[lang]}
        </button>
      </main>
    )
  if (!data) return <Loading />
  const context = {
    t,
    u,
    lang,
    setLang: changeLanguage,
    scope: id,
    c,
    data,
    go,
    back,
    href,
    photo,
    date,
    now,
    design: guestDesign,
    style,
    changeStyle,
    bannerHidden,
    dismissStyleBanner,
    campusPath,
    poi,
    category,
    openSelector: () => switchCampus(true),
    scroller,
  }
  const home = page === 'home',
    isMap = page === 'map'
  const activeTopic = home && c?.menu.find((i) => i.target === 'topic:' + topic.split('/')[0])
  const activeTab = activeTopic || c?.menu.find((i) => i.target === 'page:' + page)
  return (
    <Guide.Provider value={context}>
      <a className="skip" href="#main">
        {u('skip')}
      </a>
      {!c || switching ? (
        <Selector
          data={data}
          choose={(next) => {
            if (next === id) switchCampus(false)
            else navigate(campusPath(next, club ? '/oma-klubi' : ''))
          }}
          back={switching ? () => switchCampus(false) : null}
        />
      ) : (
        <div
          data-design={context.design}
          data-style={style}
          data-campus={id}
          data-page={page}
          data-glass={context.design !== 'paper' || undefined}
          className={'guide ' + (isMap ? 'map-page' : home ? 'home-page' : 'sub-page')}
        >
          {style === 'glass' && <Topography />}
          <div className="guest-content" ref={scroller}>
            {home && <StyleBanner />}
            <Header key={'header-' + id + '-' + page} />
            <main id="main" tabIndex="-1" key={id + page}>
              {home && item ? (
                <>
                  <Home page={item} Section={Section} topic={topic} />
                  <StylePicker footer />
                </>
              ) : (
                <>
                  <PageHeading item={item} />
                  <div className="page-sheet">
                    <div className="wrap">
                      {club && (
                        <Suspense fallback={<Loading />}>
                          <OmaKlubi motif={<Topography />} official={item?.official} />
                        </Suspense>
                      )}
                      {t(item?.body) && <p className="lead">{t(item.body)}</p>}
                      {item?.sections.map((s) => (
                        <Section key={s.id} s={s} />
                      ))}
                    </div>
                  </div>
                </>
              )}
            </main>
          </div>
          <nav className="tabs" aria-label={u('label')}>
            <div>
              {c.menu.map((i) => (
                <Action
                  key={i.id}
                  className="tab"
                  target={i.target}
                  aria-current={i === activeTab ? (activeTopic ? 'location' : 'page') : undefined}
                >
                  <Icon name={i.icon} size={23} />
                  {t(i.title)}
                </Action>
              ))}
            </div>
          </nav>
        </div>
      )}
    </Guide.Provider>
  )
}
function Loading() {
  return (
    <div className="center loading">
      <img width="66" src={import.meta.env.BASE_URL + 'mark.svg'} alt="Kolmen kampuksen urheiluopisto" />
    </div>
  )
}
createRoot(document.getElementById('root')).render(
  Survey && appPath === '/survey' ? (
    <Suspense fallback={<Loading />}>
      <Survey />
    </Suspense>
  ) : Admin && appPath.startsWith('/admin') ? (
    <Suspense fallback={<Loading />}>
      <Admin />
    </Suspense>
  ) : (
    <Guest />
  ),
)
