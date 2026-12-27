import { weekdays } from '../contentSchema.js'
import { ContentError } from './contentClient.js'

// Narrow a read locally. IDs never form part of a URL.
export function selectContent(data, source, { pageId, sectionId, itemId }) {
  if (!pageId) return data
  let node = data[source].pages.find((p) => p.id === pageId)
  if (sectionId) node = node?.sections.find((s) => s.id === sectionId)
  if (itemId) node = node?.items.find((i) => i.id === itemId)
  if (!node) throw new ContentError('missingTarget', 'Check the page, section and item IDs in this version.')
  return { ...data, [source]: node }
}

function* entries(doc) {
  for (const page of doc.pages) {
    const pageId = page.id
    yield [page, { pageId }]
    for (const section of page.sections) {
      const sectionId = section.id
      yield [section, { pageId, sectionId }]
      for (const item of section.items) yield [item, { pageId, sectionId, itemId: item.id }]
    }
  }
}

// Search the whole saved schedule, including future exceptions and hidden draft cards.
// The guest search deliberately omits many of those entries.
export function searchContent(data, { source, query, limit, offset }) {
  const needle = query.normalize().toLowerCase()
  const matches = []
  let total = 0
  for (const [node, ids] of entries(data[source])) {
    function match(field, value, extra = {}) {
      if (typeof value !== 'string') return
      const text = value.normalize()
      const index = text.toLowerCase().indexOf(needle)
      if (index < 0) return
      total++
      if (total <= offset || matches.length >= limit) return
      const excerpt = text.slice(Math.max(0, index - 60), index + needle.length + 100)
      matches.push({ ...ids, field, ...extra, excerpt })
    }
    function translated(field, value, extra) {
      for (const lang of ['fi', 'en', 'sv']) match(field, value?.[lang], { lang, ...extra })
    }
    for (const field of ['title', 'body', 'cta']) translated(field, node[field])
    for (const field of ['id', 'from', 'until', 'eventStart']) match(field, node[field])
    node.times?.forEach((value, i) => {
      translated('times', value, { day: node.times.length === 1 ? 'daily' : weekdays[i] })
    })
    for (const [date, value] of Object.entries(node.exceptions || {})) {
      match('exceptions', date, { date })
      translated('exceptions', value, { date })
    }
  }
  const next = offset + matches.length
  return {
    scope: data.scope,
    source,
    ...(source === 'draft' ? { version: data.version } : {}),
    matches,
    total,
    nextOffset: next < total ? next : null,
  }
}
