import { z } from 'zod'
import { seed } from './seed.js'
import { canSuggest } from './guideTranslations.js'
import { maxEntries, memoryLimit, memorySize, profileIssue } from './translationProfile.js'
import { contentId as key, contentText as text, contentDate as day } from './contentSchema.js'
const title = z.object({
  fi: text,
  en: text,
  sv: text.optional(),
  needsReview: z
    .array(z.enum(['en', 'sv']))
    .max(2)
    .optional(),
})
const image = z.string().regex(/^\/(images\/[\w-]+\.(svg|webp)|uploads\/[\da-f-]+\.webp)$/)
const url = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .or(z.literal(''))
const pos = z.number().min(0).max(1)
const item = z.object({ id: key, title, hidden: z.boolean().optional(), icon: text.optional() })
const list = (type) =>
  z
    .array(type)
    .max(500)
    .refine((a) => a.length === new Set(a.map((e) => e.id)).size, 'Duplicate IDs')
const target = z.union([
  url,
  z.string().regex(/^(?:(?:page|place|category):[\w-]+|tel:\+?[0-9 ()-]+|mailto:[^\s@]+@[^\s@]+)$/),
])
const link = item
  .extend({
    format: z.enum(['row', 'time', 'button']).optional(),
    cta: title.optional(),
    from: day.optional(),
    until: day.optional(),
    eventStart: day.optional(),
    exceptions: z.record(z.iso.date(), title).optional(),
    target: z.union([target, z.enum(['desk:email', 'desk:phone']), z.string().regex(/^topic:[\w-]+$/)]),
    showContact: z.boolean().optional(),
    body: title.optional(),
    photo: text.optional(),
    times: z.array(title).max(7).optional(),
  })
  .refine(
    (row) => !row.from || !row.until || row.from <= row.until,
    'Start date must be on or before end date',
  )
  .refine(
    (row) => !row.eventStart || !row.until || row.eventStart <= row.until,
    'Event start must be on or before the last day',
  )
const section = item.extend({
  body: title,
  photo: text.optional(),
  layout: z.enum([
    'quick',
    'today',
    'photos',
    'directory',
    'schedule',
    'map',
    'rows',
    'stay',
    'carousel',
    'features',
  ]),
  items: list(link),
})
const word = z.string().trim().min(1).max(100)
const entry = z.strictObject({ fi: word, en: word, sv: word })
const notes = z.string().max(800)
export const profileSchema = (limit = maxEntries) =>
  z
    .strictObject({
      organisation: notes,
      campus: notes,
      english: notes,
      swedish: notes,
      names: z.array(entry).max(limit),
      terms: z.array(entry).max(limit),
    })
    .refine((p) => !profileIssue(p))
const approved = z.string().max(8000).refine(canSuggest)
const translationData = {
  translationProfile: profileSchema().optional(),
  translationMemory: z
    .array(
      z.strictObject({
        key: z.string().min(1).max(1400),
        fi: approved,
        en: approved,
        sv: approved,
      }),
    )
    .max(memoryLimit)
    .refine((rows) => JSON.stringify(rows).length <= memorySize)
    .optional(),
}
const campus = z.object({
  ...translationData,
  name: title,
  city: title,
  phone: z.string().regex(/^\+?[0-9 ()-]{3,30}$/),
  email: z.email(),
  hero: text,
  map: z.object({ src: image.or(z.literal('')), pdf: url }),
  menu: list(link),
  categories: list(item.extend({ color: z.string().regex(/^#[\da-f]{6}$/i) })),
  media: list(
    item.extend({
      src: image,
      source: text,
      credit: text,
      caption: title,
      x: pos,
      y: pos,
      zoom: z.number().min(1).max(4),
    }),
  ),
  pages: list(item.extend({ body: title, photo: text, sections: list(section) })),
  places: list(
    item.extend({
      number: text,
      x: pos,
      y: pos,
      category: text,
      photo: text,
      body: title,
      hours: title,
      access: title,
      directions: title,
      items: list(link),
      gps: z
        .string()
        .refine((s) => {
          if (!s) return true
          const [a, b, ...rest] = s.split(',')
          return (
            rest.length === 0 &&
            !!a?.trim() &&
            !!b?.trim() &&
            Math.abs(Number(a)) <= 90 &&
            Math.abs(Number(b)) <= 180
          )
        })
        .optional(),
    }),
  ),
})
const shared = z.object({
  ...translationData,
  ui: z.object(Object.fromEntries(Object.keys(seed('shared').ui).map((k) => [k, title]))),
  showStyleBar: z.boolean().default(true),
  logo: image,
  brand: title,
})
export function validate(id, data) {
  if (id === 'shared' && data?.ui) return shared.parse({ ...data, ui: { ...seed('shared').ui, ...data.ui } })
  return (id === 'shared' ? shared : campus).parse(data)
}
// Build a separate guest projection. Invisible objects and stale references never reach a guest.
export function guideContent({ translationProfile, translationMemory, ...doc }) {
  return doc
}
export function published(raw) {
  const doc = guideContent(raw)
  if (doc.ui) return doc
  const active = (a) => a.filter((i) => !i.hidden)
  const pages = active(doc.pages),
    categories = active(doc.categories),
    media = active(doc.media)
  const has = (a, id) => a.some((i) => i.id === id)
  const places = active(doc.places).filter((i) => has(categories, i.category))
  const photo = (id) => (has(media, id) ? id : '')
  const topics = active(pages.find((i) => i.id === 'home')?.sections || [])
  function links(items) {
    return active(items)
      .filter(({ target }) => {
        const [kind, id] = target.split(':')
        const list = { page: pages, category: categories, place: places, topic: topics }[kind]
        return !Array.isArray(list) || has(list, id)
      })
      .map((i) => {
        const contact = i.target === 'desk:phone' ? doc.phone : i.target === 'desk:email' ? doc.email : null
        const data = contact
          ? {
              target: i.target === 'desk:phone' ? 'tel:' + contact.replaceAll(' ', '') : 'mailto:' + contact,
              ...(i.showContact ? { body: { fi: contact, en: contact } } : {}),
            }
          : {}
        return { ...i, ...data, photo: photo(i.photo) }
      })
  }
  return {
    ...doc,
    categories,
    media,
    hero: photo(doc.hero),
    menu: links(doc.menu),
    places: places.map((i) => ({ ...i, photo: photo(i.photo), items: links(i.items) })),
    pages: pages.map((i) => ({
      ...i,
      photo: photo(i.photo),
      sections: active(i.sections).map((s) => ({ ...s, photo: photo(s.photo), items: links(s.items) })),
    })),
  }
}
// Event links are checked at publication so staff can save unfinished cards.
// Other sections may legitimately point to downloadable programmes and guides.
export function validEventLinks(doc) {
  const events = doc.pages?.find((p) => p.id === 'home')?.sections.find((s) => s.id === 'events')
  if (!events || events.hidden) return true
  return events.items.every(({ hidden, target }) => {
    if (hidden) return true
    try {
      const { protocol, pathname } = new URL(target)
      return /^https?:$/.test(protocol) && !/\.pdf\/?$/i.test(decodeURIComponent(pathname))
    } catch {
      return false
    }
  })
}

export function ready(doc) {
  if (doc.ui) return true
  const live = published(doc)
  return (
    live.pages.some((i) => i.id === 'home') &&
    live.menu.length > 0 &&
    (!live.places.length ||
      live.pages.some((p) => p.id === 'map' && p.sections.some((s) => s.layout === 'map')))
  )
}
