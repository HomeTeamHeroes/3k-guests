// Context photos for the original cards that lack their own image. These are
// media IDs, so editors still control visibility, cropping and replacements.
const defaults = {
  pajulahti: {
    tips: { change: '45', departure: '45', wifi: '43', smoke: '33' },
    activities: { recovery: '33' },
    rooms: { wash: '22', extras: '8', quiet: '46' },
  },
  kisakallio: {
    tips: { wifi: '38', smoke: 'v35', pharmacy: '34', rules: 'v46' },
    activities: { gym: '34' },
    rooms: { quiet: 'v35' },
  },
}

// Resolve only from visible media and the current set of dated cards.
// Do not persist inferred choices, so removing the last photo restores text cards.
export function storyPhotos(scope, campus, section, cards, lang) {
  const media = new Map(campus.media.filter((m) => !m.hidden).map((m) => [m.id, m]))
  const images = new Map(cards.map((card) => [card.id, media.get(card.photo)]))
  // Use the fireplace for Christmas so the skiers are unique to the winter break.
  if (
    lang === 'sv' &&
    scope === 'pajulahti' &&
    section.id === 'events' &&
    images.has('christmas') &&
    media.has('8')
  ) {
    images.set('christmas', media.get('8'))
  }
  if (section.layout !== 'carousel') return images
  const first = cards.find((card) => images.get(card.id))
  if (!first) return images
  const suggestions = defaults[scope]?.[section.id]
  for (const card of cards) {
    if (images.get(card.id)) continue
    const [type, id] = (card.target || '').split(':')
    const linked = type === 'place' ? campus.places : type === 'page' ? campus.pages : []
    const destination = linked.find((entry) => !entry.hidden && entry.id === id)
    const image =
      media.get(destination?.photo) ||
      media.get(suggestions?.[card.id]) ||
      media.get(section.photo) ||
      media.get(campus.hero) ||
      images.get(first.id)
    images.set(card.id, image)
  }
  return images
}
