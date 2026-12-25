import { onDate, timeOnDay } from './guestDay.js'

// Fold diacritics, whitespace and punctuation so Wi‑Fi, wi fi and wifi agree.
function fold(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

// Match the whole folded query so short aliases like "sali" do not alter longer words.
const aliases = new Map(
  [
    [
      'pysäköinti',
      'parkki',
      'parkkipaikka',
      'pysäköintialue',
      'car park',
      'parking lot',
      'parkera',
      'p-plats',
      'parkeringsplats',
    ],
    ['aamiainen', 'aamupala', 'aamupalan', 'breakfast time', 'breakfast hours', 'frukosttid', 'frukosttider'],
    ['vastaanotto', 'respa', 'front desk', 'reception', 'receptionen'],
    ['wifi', 'netti', 'vierasverkko', 'guest network', 'wireless', 'gästnät', 'gästnätverk'],
    ['gym', 'sali', 'punttisali', 'fitness room', 'fitness centre', 'gymmet', 'träningslokal'],
  ].flatMap(([word, ...terms]) => terms.map((term) => [fold(term), fold(word)])),
)

const keywords = {
  'page:wifi': 'wifi wlan internet trådlöst nätverk langaton verkko',
  'page:arrival': 'directions address osoite adress parkering pysäköinti parking',
  'page:oma-klubi': 'membership benefits jäsen edut kanta-asiakkuus medlem förmåner oma klubi club klubb',
  'topic:club': 'membership benefits jäsen edut medlem förmåner oma klubi',
  'activities/hire': 'välinevuokraus vuokraamo equipment rental hyra utrustning uthyrning',
  'activities/swim': 'uimahalli uima-allas swimming pool simhall',
  'activities/winter': 'avanto avantouinti winter swimming vinterbad',
  'activities/gym': 'kuntosali gym träning',
}

// Use the card itself, including staff edits and holiday overrides. Avoid breaking
// a time like 15.30 or the date at the start of an event description.
export function cardAnswer(card, date, t) {
  const schedule = card.times?.length && t(timeOnDay(card, date))
  if (schedule) return t({ fi: 'Tänään', en: 'Today', sv: 'I dag' }) + ' · ' + schedule
  const body = t(card.body).trim()
  if (card.eventStart) return body
  return body.split(/\n|(?<=[.!?])\s+/)[0]
}

export function searchGuide(campus, directory, query, date, t) {
  const home = campus.pages.find((p) => p.id === 'home')
  const typed = fold(query)
  const term = aliases.get(typed) || typed
  const matches = (...fields) =>
    fields.some((field) =>
      (typeof field === 'string' ? [field] : [field?.fi, field?.en, field?.sv]).some((value) => {
        if (!value) return false
        const text = fold(value)
        return text.includes(term) || (term !== typed && text.includes(typed))
      }),
    )
  const matchItem = (i) => matches(i.title, i.body, i.cta)
  const results = directory.items.flatMap((item) => {
    const [kind, id] = item.target.split(':')
    const topic = kind === 'topic' && home?.sections.find((s) => s.id === id)
    if (kind === 'topic' && !topic) return []
    const cards = topic && ['carousel', 'features'].includes(topic.layout) ? onDate(topic.items, date) : null
    if (cards && !cards.length) return []
    if (!query) return [item]
    if (!term) return []
    const direct = matchItem(item) || matches(keywords[item.target])
    if (cards && !direct) {
      return cards
        .filter(
          (card) =>
            matchItem(card) ||
            matches(keywords[id + '/' + card.id], card.times?.length ? timeOnDay(card, date) : null),
        )
        .map((card) => ({
          ...card,
          id: item.id + '/' + card.id,
          answer: cardAnswer(card, date, t) || t(topic.title),
          target: item.target + '/' + card.id,
        }))
    }
    const page = kind === 'page' && campus.pages.find((p) => p.id === id)
    if (!page) return direct ? [item] : []
    // Schedules use the same dated rows as today's home preview.
    const sections = page.sections
      .map((s) => (s.layout === 'schedule' ? home?.sections.find((a) => a.layout === 'today') : s))
      .filter(Boolean)
    const row = sections.flatMap((s) => onDate(s.items, date)).find(matchItem)
    if (!direct && !row && !matchItem(page) && !sections.some(matchItem)) return []
    const answer = row?.times?.length
      ? t(row.title) + ' · ' + t(timeOnDay(row, date))
      : row
        ? [t(row.title), t(row.body)].filter(Boolean).join(' · ')
        : t(page.body)?.split('\n')[0]
    return [{ ...item, answer }]
  })
  // Additional linked pages such as Contact are not always in the tile grid.
  if (term) {
    for (const p of campus.pages) {
      if (
        ['home', 'services', 'map'].includes(p.id) ||
        directory.items.some((i) => i.target === 'page:' + p.id)
      )
        continue
      const extraItem = (i) => !directory.items.some((r) => r.target === i.target) && matchItem(i)
      if (matchItem(p) || p.sections.some((s) => matchItem(s) || onDate(s.items, date).some(extraItem))) {
        results.push({ ...p, id: 'page/' + p.id, target: 'page:' + p.id, icon: 'Info' })
      }
    }
  }
  // A page where reception is mentioned in passing should follow the contact page.
  if (term === 'vastaanotto') {
    const contact = results.findIndex((r) => r.target === 'page:help')
    if (contact > 0) results.unshift(...results.splice(contact, 1))
  }
  return results
}
