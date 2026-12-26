// The hybrid has an independent scroller. Remember the section as well as the
// pixel position so a translated page can have a different height.
export function readPosition() {
  const top = window.scrollY || document.querySelector('.guest-content')?.scrollTop || 0
  const area = Array.from(document.querySelectorAll('.book-slot, .block[id]')).find((el) => {
    const rect = el.getBoundingClientRect()
    return top > 0 && rect.bottom > 105 && rect.top < innerHeight / 2
  })
  const slides = {}
  for (const dot of document.querySelectorAll('.story-dots [aria-current]')) {
    const section = dot.closest('.book-slot')
    if (section) slides[section.id] = dot.dataset.slide
  }
  const dayOpen = document.querySelector('.day-details')?.open
  return { top, anchor: area?.id, offset: area?.getBoundingClientRect().top, slides, dayOpen }
}

export function positionGuide(surface, saved, topic) {
  const [id, cardId] = topic.split('/')
  const section = id ? document.getElementById('topic-' + id) : null
  const card =
    section &&
    cardId &&
    Array.from(section.querySelectorAll('.features [data-card]')).find((el) => el.dataset.card === cardId)
  const anchor = saved?.anchor && document.getElementById(saved.anchor)
  // Keep the campus name above the check-in and checkout panel in view.
  const dest = card || section?.closest('.welcome') || section
  let cancelled = false
  const place = () => {
    if (cancelled) return
    if (anchor) {
      // On short phones, reaching the last dot can put the heading under the header.
      const gap =
        anchor === section && saved.offset >= 0 ? parseFloat(getComputedStyle(anchor).scrollMarginTop) : 0
      const offset = gap ? Math.max(gap, saved.offset) : saved.offset
      surface.scrollBy(0, anchor.getBoundingClientRect().top - offset)
    } else if (!saved && dest) dest.scrollIntoView({ block: 'start' })
    else surface.scrollTo(0, saved?.top || 0)
  }
  place()
  // Reading positions can change after the translated headings acquire fonts.
  const after = surface === window ? window.scrollY : surface.scrollTop
  if (anchor || dest)
    document.fonts.ready.then(() => {
      if (Math.abs((surface === window ? window.scrollY : surface.scrollTop) - after) < 2) place()
    })
  return () => {
    cancelled = true
  }
}
