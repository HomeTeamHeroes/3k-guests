import { onDate, timeOnDay } from './guestDay'

// Fold diacritics, whitespace and punctuation so Wi‑Fi, wi fi and wifi agree.
function fold(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

const keywords = {
  'page:wifi': 'wifi wlan internet trådlöst nätverk langaton verkko',
  'page:arrival': 'directions address osoite adress parkering pysäköinti parking',
  'page:oma-klubi': 'membership benefits jäsen edut kanta-asiakkuus medlem förmåner oma klubi club klubb',
  'topic:club': 'membership benefits jäsen edut medlem förmåner oma klubi',
}

export function searchGuide(campus, directory, query, date, t) {
  const home = campus.pages.find((p) => p.id === 'home')
  const term = fold(query)
  const matches = (...fields) =>
    fields.some((field) =>
      (typeof field === 'string' ? [field] : [field?.fi, field?.en, field?.sv]).some(
        (value) => value && fold(value).includes(term),
      ),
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
      return cards.filter(matchItem).map((card) => ({
        ...card,
        id: item.id + '/' + card.id,
        body: topic.title,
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
        ? t(row.title)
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
  return results
}
