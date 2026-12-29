import { guestDate } from './guestDay.js'

// The report is derived from one authorised draft. Never dereference a staff URL
// or copy a private link, draft text or contact into a query string.
export const categories = ['links', 'dates', 'photos', 'missing', 'quality', 'review']
const visible = (rows = []) => rows.filter((x) => !x.hidden)
const ids = (rows) => new Set(visible(rows).map((r) => r.id))
const validPhone = (v) => /^\+?[\d ()-]+$/.test(v) && v.replace(/\D/g, '').length >= 3
const validEmail = (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)

export function linkIssue(target, destinations, event = false) {
  if (!target) return event ? 'eventLink' : null
  if (/^https?:\/\//i.test(target)) {
    try {
      const url = new URL(target)
      if (url.username || url.password || /\s/.test(target)) return 'badLink'
      if (event && /\.pdf\/?$/i.test(decodeURIComponent(url.pathname))) return 'eventLink'
      return null
    } catch {
      return 'badLink'
    }
  }
  if (event) return 'eventLink'
  const [kind, id, extra] = target.split(':')
  if (extra !== undefined || !id) return 'badLink'
  if (kind === 'tel') return validPhone(id) ? null : 'badPhone'
  if (kind === 'mailto') return validEmail(id) ? null : 'badEmail'
  if (kind === 'desk' && ['email', 'phone'].includes(id)) return null
  if (!Object.hasOwn(destinations, kind)) return 'badLink'
  return destinations[kind].has(id) ? null : 'destination'
}

export function readiness({ doc, report, pending = 0, today = guestDate(), pilot = false }) {
  const tasks = []
  const external = []
  function add(group, reason, target, info = {}) {
    tasks.push({ group, reason, ...target, ...info })
  }
  if (pending)
    add('review', 'assistant', {
      section: 'assistant',
      detail: String(pending),
    })
  if (report.issue) add('quality', 'profile', { section: 'translations' })
  const mapPage = doc.pages?.find((p) => p.id === 'map')
  const skipMap = (row) =>
    pilot &&
    (['places', 'categories'].includes(row.path[0]) ||
      row.trail.some((part) => part.layout === 'map' || part === mapPage))
  for (const row of report.fields) {
    if (skipMap(row)) continue
    const target = {
      section: 'translations',
      field: row.id,
      row,
      hidden: row.trail.some((p) => p.hidden),
    }
    if (row.missing.length) add('missing', 'translation', target, { langs: row.missing })
    if (row.stale.length) add('review', 'changed', target, { langs: row.stale })
    const langs = ['en', 'sv'].filter((l) => row.warnings[l]?.length)
    if (langs.length) add('quality', 'warning', target, { langs })
  }
  if (!doc.pages) return { tasks, external }
  const pages = visible(doc.pages).filter((p) => !pilot || p.id !== 'map')
  const home = pages.find((p) => p.id === 'home')
  const category = ids(doc.categories)
  const places = visible(doc.places).filter((p) => category.has(p.category))
  const destinations = {
    page: ids(pages),
    topic: ids(home?.sections?.filter((s) => !pilot || s.layout !== 'map')),
    place: ids(places),
    category,
  }
  const media = new Map(visible(doc.media).map((m) => [m.id, m]))
  const nav = { section: 'nav', title: doc.name }
  if (!validEmail(doc.email || '')) add('links', 'email', nav)
  if (!validPhone(doc.phone || '')) add('links', 'phone', nav)
  if (!home) add('links', 'home', { section: 'pages' })
  if (!visible(doc.menu).length) add('links', 'menu', nav)
  function photo(id, target, expected = false) {
    if (!id && !expected) return
    const image = media.get(id)
    if (!image?.src) add('photos', id ? 'brokenPhoto' : 'photo', target)
    else if (/placeholder|fallback|\/mark\.svg/i.test(image.src)) add('photos', 'placeholder', target)
  }
  photo(doc.hero, nav, true)
  function links(items, parent, section) {
    for (const item of visible(items)) {
      const event = parent.page === 'home' && section?.id === 'events'
      const target = {
        ...parent,
        card: item.id,
        title: item.title,
        parent: parent.title,
      }
      const issue = linkIssue(item.target, destinations, event)
      if (issue) add('links', issue, target)
      else if (/^https?:\/\//i.test(item.target)) external.push({ ...target, url: item.target })
      if (item.until && item.until < today) add('dates', 'expired', target, { detail: item.until })
      else if (item.eventStart && item.eventStart < today && !item.until)
        add('dates', 'past', target, { detail: item.eventStart })
      else if (item.until && (item.from > item.until || item.eventStart > item.until))
        add('dates', 'range', target)
      const exceptions = Object.keys(item.exceptions || {})
        .filter((day) => day < today)
        .sort()
      if (exceptions.length) add('dates', 'exceptions', target, { detail: exceptions.at(-1) })
      photo(item.photo, target, ['photos', 'carousel'].includes(section?.layout))
    }
  }
  links(doc.menu, nav)
  for (const p of pages) {
    const target = { section: 'pages', page: p.id, title: p.title }
    photo(p.photo, target)
    for (const s of visible(p.sections)) {
      if (pilot && s.layout === 'map') continue
      const group = { ...target, block: s.id, title: s.title, parent: p.title }
      photo(s.photo, group)
      links(s.items, group, s)
    }
  }
  if (!pilot)
    for (const place of places) {
      const target = { section: 'places', place: place.id, title: place.title }
      photo(place.photo, target, true)
      links(place.items, target)
    }
  return { tasks, external }
}
