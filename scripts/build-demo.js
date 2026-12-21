import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'
import { published, validate, validEventLinks } from '../model.js'
import { seed } from '../seed.js'
import swedish from './sv.json' with { type: 'json' }
import photos from './sv-photos.json' with { type: 'json' }

// Reuse a translation wherever the same guest copy appears. Fail the demo build if
// a new sentence is missing. Names, phone numbers and addresses can be identical.
function addSwedish(value) {
  if (!value || typeof value !== 'object') return
  if (typeof value.fi === 'string' && typeof value.en === 'string') {
    const text = value.en
    if (/^\d{1,2}:\d{2}(–\d{1,2}:\d{2})?$/.test(text)) {
      value.sv = text.replace(/\b(\d{1,2}):/g, (_, hour) => hour.padStart(2, '0') + '.')
    } else if (Object.hasOwn(swedish, text)) value.sv = swedish[text]
    else if (text === value.fi) value.sv = text
    else throw new Error('Missing Swedish translation for ' + text)
    return
  }
  Object.values(value).forEach(addSwedish)
}

// Assemble only the public sample. Never read a staff database, uploads or credentials.
const outDir = 'dist-demo'
const campuses = ['pajulahti', 'kisakallio']
const sample = (id) => published(validate(id, seed(id)))
const guide = { shared: sample('shared') }
for (const key of [
  'places',
  'map',
  'legend',
  'zoomIn',
  'zoomOut',
  'reset',
  'original',
  'unavailable',
  'directions',
  'pin',
]) {
  delete guide.shared.ui[key]
}
const files = new Set(['mark.svg', 'images/logo.svg', 'images/logo-color.svg'])
const routes = []
function demoItems(items, services, pageId) {
  return items.flatMap((item) => {
    const { target } = item
    if (target === 'page:map' && item.format === 'button') {
      return [
        { id: 'services', icon: 'Grid2X2', title: services.title, target: 'page:services', format: 'button' },
      ]
    }
    if (target === 'page:map' || item.icon === 'Map') return []
    if (target.startsWith('https://www.google.com/maps/')) {
      // Only the external directions banner belongs in the map-free guest demo.
      if (
        pageId !== 'arrival' ||
        item.id !== 'route' ||
        !target.startsWith('https://www.google.com/maps/dir/')
      )
        return []
    }
    // Keep useful instructions like free parking and laundry without their map actions.
    if (/^(place|category):/.test(target)) return [{ ...item, target: '', cta: undefined }]
    return [item]
  })
}
for (const id of campuses) {
  routes.push(join(id, 'oma-klubi'))
  const { name, city, hero, media, menu, pages } = sample(id)
  const services = pages.find((page) => page.id === 'services')
  const demoPages = pages
    .filter((page) => page.id !== 'map')
    .map((page) => {
      routes.push(page.id === 'home' ? id : join(id, page.id))
      const sections = page.sections
        .filter((section) => section.layout !== 'map')
        .map((section) => ({
          ...section,
          items: demoItems(section.items, services, page.id),
        }))
      return { ...page, sections }
    })
  guide[id] = { name, city, hero, media, menu: demoItems(menu, services), pages: demoPages }
  if (!validEventLinks(guide[id])) throw new Error('Invalid event link for ' + id)
  for (const { src } of media) {
    if (!/^\/images\/[a-z\d-]+\.webp$/i.test(src)) throw new Error('Unexpected demo photo path')
    files.add(src.slice(1))
  }
}

addSwedish(guide)
guide.svPhotos = Object.entries(photos).map(([id, { title, source }]) => {
  const file = 'images/sv-' + id + '.webp'
  files.add(file)
  return {
    id,
    title: { sv: title },
    src: '/' + file,
    source,
    credit: 'Kolmen kampuksen urheiluopisto',
    x: 0.5,
    y: 0.5,
    zoom: 1,
  }
})
await build({
  mode: 'demo',
  base: '/3k-guests/',
  build: { outDir, copyPublicDir: false },
})
await writeFile(join(outDir, 'guide.json'), JSON.stringify(guide))
await mkdir(join(outDir, 'images'), { recursive: true })
for (const file of files) await copyFile(join('public', file), join(outDir, file))

// Pages serves directories directly. Every deep link must also work on a fresh load.
for (const route of routes) {
  await mkdir(join(outDir, route), { recursive: true })
  await copyFile(join(outDir, 'index.html'), join(outDir, route, 'index.html'))
}
