// Choose demo imagery once for all languages. Staff-managed guides use their own photos.
const eventPhotos = {
  christmas: '8',
  volleyball: 'volley',
  swimming: 'swimmer',
  aqua: '63',
  camp: 'shooting',
  conference: 'workshop',
}

export function demoCampus(campus, scope, photos) {
  const pajulahti = scope === 'pajulahti'
  const food = pajulahti ? 'meal' : 'buffet'
  const arrival = pajulahti ? 'reception' : '34'
  const media = campus.media.concat(photos)
  // Keep the full room in booking details and the full event photo on the
  // carousel. A different crop can reference the same file without copying it.
  function crop(id, x, y, zoom = 1, variant = id) {
    const index = media.findIndex((m) => m.id === id)
    if (index < 0) throw new Error('Missing demo image: ' + id)
    const framed = { ...media[index], id: variant, x, y, zoom }
    if (variant === id) media[index] = framed
    else media.push(framed)
  }
  if (pajulahti) {
    crop('45', 0.4, 0.78, 1, 'hotel-card')
    crop('63', 0.76, 0.58, 1.07)
    crop('71', 0.78, 0.84, 1.23)
    crop('30', 0.49, 0.57)
    crop('bike', 0.21, 0.52)
    crop('snow', 0.5, 0.32)
  } else {
    crop('35', 0.4, 0.79, 1, 'hotel-card')
    crop('57', 0.72, 0.55, 1.65, 'sauna-heater')
    crop('v50', 0.47, 0.63, 1.16)
    crop('56', 0.61, 0.61, 1.36)
    crop('shooting', 0.5, 0.31, 1, 'event-tile')
    crop('trail', 0.76, 0.49)
  }
  const services = {
    arrive: arrival,
    food,
    wifi: 'wifi',
    activities: pajulahti ? 'training' : 'trail',
    rooms: 'hotel-card',
    events: pajulahti ? 'snow' : 'event-tile',
    feedback: pajulahti ? 'guests' : '',
    club: pajulahti ? '30' : 'fire',
  }
  const assignments = {
    guide: { arrive: arrival, wifi: services.wifi },
    tips: { wifi: services.wifi, smoke: pajulahti ? '44' : '34' },
    activities: pajulahti ? { hire: 'bike' } : { winter: 'sauna-heater' },
    rooms: pajulahti ? { hotel: services.rooms, extras: arrival } : { omena: services.rooms },
    events: { ...eventPhotos, calendar: pajulahti ? 'v22' : 'v61' },
    club: { join: services.club },
    feedback: { feedback: services.feedback },
  }
  // Until we have accurate facility photos, use the service icon over a
  // subdued campus background. Search and list rows show only the icon.
  const backdrops = pajulahti
    ? { activities: { gym: 'v44', massage: '33', recovery: '22' }, rooms: { wash: '22' } }
    : { tips: { pharmacy: '34' }, activities: { gym: '21', pass: 'v51' } }
  function project(item, section) {
    const directory = section.layout === 'directory'
    if (directory && item.id === 'tips') return { ...item, icon: 'Info' }
    const backdrop = backdrops[section.id]?.[item.id]
    if (backdrop) {
      const icon = item.id === 'massage' ? 'PersonStanding' : item.icon
      return { ...item, icon, photo: '', backdrop }
    }
    const photo = (directory ? services : assignments[section.id])?.[item.id]
    if (photo !== undefined) return { ...item, photo }
    if (section.layout === 'today' && item.times) {
      return { ...item, photo: item.id === 'cafe' && !pajulahti ? 'coffee' : food }
    }
    return item
  }
  const banners = { arrival, dining: food, wifi: services.wifi }
  const pages = campus.pages.map((page) => ({
    ...page,
    photo: banners[page.id] || page.photo,
    sections: page.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => project(item, section)),
    })),
  }))
  return { ...campus, pages, media }
}
