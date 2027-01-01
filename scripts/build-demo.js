import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'vite'
import { published, validate, validEventLinks } from '../model.js'
import { seed } from '../seed.js'
import { addSwedish } from './localize.js'
import { demoCampus } from './demoCampus.js'
import photos from './demo-photos.json' with { type: 'json' }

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
const clubTitle = { fi: 'Oma Klubi', en: 'Oma Klubi' }
function demoItems(items, services, pageId) {
  return items.flatMap((item) => {
    const { target } = item
    if (target === 'topic:club') {
      return [{ ...item, target: 'page:oma-klubi', title: pageId ? clubTitle : item.title }]
    }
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
  const { name, city, hero, media, menu, pages } = sample(id)
  // Keep the real membership site accessible from the sample dashboard.
  const home = pages.find((page) => page.id === 'home')
  const joinCard = home.sections.find((s) => s.id === 'club').items.find((item) => item.id === 'join')
  pages.push({
    id: 'oma-klubi',
    title: clubTitle,
    photo: hero,
    sections: [],
    official: joinCard.target,
  })
  Object.assign(joinCard, {
    title: clubTitle,
    target: 'page:oma-klubi',
    body: {
      fi: 'Katso jäsenkorttisi, varauksesi ja vierailusi aikana voimassa olevat edut.',
      en: 'See your membership card, bookings and benefits during your stay.',
    },
    cta: { fi: 'Avaa Oma Klubi', en: 'Open Oma Klubi' },
  })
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

addSwedish(guide, true)
const extraPhotos = Object.entries(photos).map(([id, { title, source, x = 0.5, y = 0.5, zoom = 1 }]) => {
  const file = 'images/sv-' + id + '.webp'
  files.add(file)
  return {
    id,
    title,
    src: '/' + file,
    source,
    credit: 'Kolmen kampuksen urheiluopisto',
    x,
    y,
    zoom,
  }
})
for (const id of campuses) guide[id] = demoCampus(guide[id], id, extraPhotos)
await build({
  mode: 'demo',
  base: process.env.DEMO_BASE_PATH || '/3k-guests/',
  plugins: [
    {
      name: 'sample-robots',
      transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex, nofollow' } }],
    },
  ],
  build: { outDir, copyPublicDir: false },
})
await writeFile(join(outDir, 'guide.json'), JSON.stringify(guide))
await mkdir(join(outDir, 'images'), { recursive: true })
for (const file of files) await copyFile(join('public', file), join(outDir, file))

// The sample and phone app have the same guest deep links.
export async function writeRoutes(root, extra = []) {
  for (const route of [...routes, ...extra]) {
    await mkdir(join(root, route), { recursive: true })
    await copyFile(join(root, 'index.html'), join(root, route, 'index.html'))
  }
}
await writeRoutes(outDir)
