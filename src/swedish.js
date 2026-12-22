// Only project these choices onto the Swedish demo. The other guides and the
// staff editor continue to use their original page and media records.
const eventPhotos = {
  christmas: '8',
  volleyball: 'volley',
  swimming: 'swimmer',
  aqua: '63',
  camp: 'shooting',
  conference: 'workshop',
}

export function swedishCampus(campus, scope, photos) {
  const pajulahti = scope === 'pajulahti'
  const food = pajulahti ? 'meal' : 'buffet'
  const arrival = pajulahti ? 'reception' : '34'
  const services = {
    arrive: arrival,
    food,
    wifi: 'workshop',
    activities: pajulahti ? 'training' : 'trail',
    events: pajulahti ? 'snow' : 'shooting',
    feedback: pajulahti ? 'guests' : 'fire',
  }
  const club = { target: 'page:oma-klubi', title: { sv: 'Oma Klubi' }, icon: 'Star' }
  function project(item, section) {
    if (section.layout === 'directory') {
      if (item.id === 'club') return { ...item, ...club }
      if (item.id === 'tips') return { ...item, icon: 'Info' }
      if (services[item.id]) return { ...item, photo: services[item.id] }
    }
    if (section.id === 'club' && item.id === 'join') {
      return {
        ...item,
        ...club,
        photo: pajulahti ? '30' : 'fire',
        body: { sv: 'Se ditt medlemskort, dina bokningar och förmåner under vistelsen.' },
        cta: { sv: 'Öppna Oma Klubi' },
      }
    }
    if (section.id === 'events' && eventPhotos[item.id]) return { ...item, photo: eventPhotos[item.id] }
    if (section.id === 'feedback' && item.id === 'feedback') return { ...item, photo: services.feedback }
    if (section.layout === 'today' && item.times) {
      return { ...item, photo: item.id === 'cafe' && !pajulahti ? 'coffee' : food }
    }
    return item
  }
  const banners = { arrival, dining: food, wifi: 'workshop' }
  const pages = campus.pages.map((page) => ({
    ...page,
    photo: banners[page.id] || page.photo,
    sections: page.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => project(item, section)),
    })),
  }))
  pages.push({ id: 'oma-klubi', title: club.title, photo: campus.hero, sections: [] })
  const menu = campus.menu.map((item) =>
    item.target === 'topic:club' ? { ...item, target: club.target } : item,
  )
  return { ...campus, menu, pages, media: campus.media.concat(photos || []) }
}
