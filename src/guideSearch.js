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
      'sisäänkirjautuminen',
      'sisäänkirjautumisaika',
      'sisäänkirjautuminen aika',
      'huoneen saa',
      'check-in',
      'check-in time',
      'when can I check in',
      'incheckning',
      'incheckningstid',
      'checka in',
    ],
    [
      'uloskirjautuminen',
      'uloskirjautumisaika',
      'huoneen luovutus',
      'luovutusaika',
      'check-out',
      'check-out time',
      'when is check-out',
      'utcheckning',
      'utcheckningstid',
      'checka ut',
    ],
    [
      'pysäköinti',
      'parkki',
      'parkkipaikka',
      'autopaikka',
      'pysäköintialue',
      'car park',
      'car parking',
      'parking lot',
      'parkera',
      'p-plats',
      'parkeringsplats',
    ],
    ['aamiainen', 'aamupala', 'aamupalan', 'breakfast time', 'breakfast hours', 'frukosttid', 'frukosttider'],
    ['vastaanotto', 'respa', 'front desk', 'reception', 'receptionen'],
    [
      'wifi',
      'netti',
      'vierasverkko',
      'guest network',
      'wireless',
      'gästnät',
      'gästnätverk',
      'salasana',
      'wifi salasana',
      'wifin salasana',
      'verkon salasana',
      'wlan salasana',
      'password',
      'wifi password',
      'guest wifi',
      'wifi code',
      'lösenord',
      'wifi-lösenord',
      'lösenord till wifi',
      'gästwifi',
    ],
    [
      'gym',
      'sali',
      'punttisali',
      'kuntosali',
      'kuntosalin aukioloajat',
      'kuntosali aukioloajat',
      'salin aukioloajat',
      'fitness room',
      'fitness centre',
      'gym hours',
      'gym opening hours',
      'gym times',
      'gymmet',
      'träningslokal',
      'gymtider',
      'gym öppettider',
      'gymmets öppettider',
    ],
    [
      'välinevuokraus',
      'vuokraa välineitä',
      'välineiden vuokraus',
      'rent equipment',
      'equipment hire',
      'hyr utrustning',
      'hyra utrustning',
    ],
    [
      'oma klubi',
      'klubi',
      'jäsenedut',
      'klubiedut',
      'club',
      'member benefits',
      'membership benefits',
      'club benefits',
      'klubb',
      'medlemsförmåner',
      'klubbförmåner',
    ],
  ].flatMap(([word, ...terms]) => terms.map((term) => [fold(term), fold(word)])),
)

const keywords = {
  'page:wifi': 'wifi wlan internet trådlöst nätverk langaton verkko',
  'page:arrival': 'directions address osoite adress parkering pysäköinti parking',
  'page:oma-klubi': 'membership benefits jäsen edut kanta-asiakkuus medlem förmåner oma klubi club klubb',
  'topic:club': 'membership benefits jäsen edut medlem förmåner oma klubi club klubb',
  'activities/hire': 'välinevuokraus vuokraamo equipment rental hyra utrustning uthyrning',
  'activities/swim': 'uimahalli uima-allas swimming pool simhall',
  'activities/winter': 'avanto avantouinti winter swimming vinterbad',
  'activities/gym': 'kuntosali gym träning',
}

// Retain the plain-text answer as well as the two fields used for layout.
function hoursAnswer(label, value) {
  return { answer: label + ' · ' + value, hours: { label, value } }
}

// Use the card itself, including staff edits and holiday overrides. Avoid breaking
// a time like 15.30 or the date at the start of an event description.
export function cardAnswer(card, date, t) {
  const schedule = card.times?.length && t(timeOnDay(card, date))
  if (schedule) return hoursAnswer(t({ fi: 'Tänään', en: 'Today', sv: 'I dag' }), schedule)
  const body = t(card.body).trim()
  return { answer: card.eventStart ? body : body.split(/\n|(?<!\bkl\.)(?<=[.!?])\s+/i)[0] }
}

export function searchGuide(campus, directory, query, date, t) {
  const home = campus.pages.find((p) => p.id === 'home')
  const typed = fold(query)
  const term = aliases.get(typed) || typed
  const values = (field) => (typeof field === 'string' ? [field] : [field?.fi, field?.en, field?.sv])
  const matches = (...fields) =>
    fields.some((field) =>
      values(field).some((value) => {
        if (!value) return false
        const text = fold(value)
        // A short synonym may also be the start of an unrelated word
        // ("klubb" in "klubbor"). Use complete words for this fallback.
        return (
          text.includes(term) ||
          (term !== typed &&
            text.includes(typed) &&
            value.split(/[^\p{L}\p{N}]+/u).some((word) => fold(word) === typed))
        )
      }),
    )
  const matchItem = (i) => matches(i.title, i.body, i.cta)
  // Keep the tip searchable, but send guests straight to the Wi-Fi page
  // when the directory already links there.
  const wifi =
    directory.items.some((i) => i.target === 'page:wifi') && campus.pages.some((p) => p.id === 'wifi')
  const wifiTip = (card) => wifi && card.target === 'page:wifi'
  const wifiMatch =
    wifi &&
    onDate(home?.sections.find((s) => s.id === 'tips')?.items || [], date).some(
      (card) => wifiTip(card) && matchItem(card),
    )
  const results = directory.items.flatMap((item) => {
    const [kind, id] = item.target.split(':')
    const topic = kind === 'topic' && home?.sections.find((s) => s.id === id)
    if (kind === 'topic' && !topic) return []
    const cards = topic && ['carousel', 'features'].includes(topic.layout) ? onDate(topic.items, date) : null
    if (cards && !cards.length) return []
    if (!query) return [item]
    if (!term) return []
    const direct = matchItem(item) || matches(keywords[item.target]) || (id === 'wifi' && wifiMatch)
    if (cards && !direct) {
      return cards
        .filter(
          (card) =>
            !(id === 'tips' && wifiTip(card)) &&
            (matchItem(card) ||
              matches(keywords[id + '/' + card.id], card.times?.length ? timeOnDay(card, date) : null)),
        )
        .map((card) => {
          const { answer, hours } = cardAnswer(card, date, t)
          return {
            ...card,
            id: item.id + '/' + card.id,
            answer: answer || t(topic.title),
            hours,
            target: item.target + '/' + card.id,
          }
        })
    }
    const page = kind === 'page' && campus.pages.find((p) => p.id === id)
    if (!page) return direct ? [item] : []
    // Schedules use the same dated rows as today's home preview.
    const sections = page.sections
      .map((s) => (s.layout === 'schedule' ? home?.sections.find((a) => a.layout === 'today') : s))
      .filter(Boolean)
    const row = sections.flatMap((s) => onDate(s.items, date)).find(matchItem)
    if (!direct && !row && !matchItem(page) && !sections.some(matchItem)) return []
    let answer = t(page.body).split('\n')[0]
    if (row && !(id === 'wifi' && direct)) {
      if (row.times?.length) return [{ ...item, ...hoursAnswer(t(row.title), t(timeOnDay(row, date))) }]
      answer = [t(row.title), t(row.body)].filter(Boolean).join(' · ')
    }
    return [{ ...item, answer }]
  })
  // Additional linked pages such as Contact are not always in the tile grid.
  if (!term) return results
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
  // Rank named services ahead of incidental references in descriptions.
  // Keep the directory order for ties.
  function rank(result) {
    if (term === 'vastaanotto' && result.target === 'page:help') return 0
    if (term === 'omaklubi' && ['topic:club', 'page:oma-klubi'].includes(result.target)) return 0
    if (values(result.title).some((v) => v && [term, typed].includes(fold(v)))) return 1
    if (matches(result.title, keywords[result.target], keywords[result.id])) return 2
    return 3
  }
  results.sort((a, b) => rank(a) - rank(b))
  const stay = home?.sections.find((s) => s.layout === 'stay')
  if (!stay) return results
  const times = onDate(stay.items, date)
    .filter((row) => row.format === 'time' && matches(row.title))
    .map((row) => ({
      ...row,
      id: stay.id + '/' + row.id,
      target: 'topic:' + stay.id,
      ...hoursAnswer(t({ fi: 'Tänään', en: 'Today', sv: 'I dag' }), t(row.body)),
    }))
  return [...times, ...results]
}
