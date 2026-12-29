import { isDeepStrictEqual } from 'node:util'
import { weekdays } from './contentSchema.js'
import { upgradeGuestbook } from './guestbook.js'
import { validate } from './model.js'
import { editCopy } from './guideTranslations.js'
import { draftDictionary } from './scripts/localize.js'

// Reads fill in old starter content. Keep those defaults out of the stored draft,
// even when a batch edits a different language of the same field.
export function draftCopies(json) {
  return { stored: JSON.parse(json), visible: upgradeGuestbook(JSON.parse(json)) }
}

export function checkDraft(id, { stored, visible }, version, limit) {
  // Use the schema for validation only. Its output can reorder or drop older fields.
  validate(id, stored)
  validate(id, visible)
  for (const draft of [stored, visible]) {
    if (Buffer.byteLength(JSON.stringify({ version, draft })) > limit)
      return { status: 413, error: 'draftTooLarge' }
  }
  const json = JSON.stringify(stored)
  // A legacy default may depend on the wording of another field. Never silently
  // change a second field or accept a value that would disappear on the next read.
  if (!isDeepStrictEqual(upgradeGuestbook(JSON.parse(json)), visible))
    return { status: 422, error: 'legacyConflict' }
  return { json }
}

// Keep the same field choices as the card editor. No generic property paths or array replacements.
function allowsField(section, item, field) {
  if (field === 'title' || field === 'body') return true
  if (field === 'cta') return item.target && ['carousel', 'features'].includes(section.layout)
  if (field === 'eventStart') return section.id === 'events'
  if (field === 'from' || field === 'until')
    return ['today', 'stay', 'carousel', 'features'].includes(section.layout)
  if (field === 'times' || field === 'exceptions')
    return (
      item.times?.length &&
      (section.id === 'activities' || (section.layout === 'today' && item.format !== 'button'))
    )
  return false
}

// Resolve by stable IDs for both editing and recovery. Never create a date entry during a lookup.
export function draftField(draft, { pageId, sectionId, itemId, field, day, date }) {
  if (itemId && !sectionId) return { status: 422, error: 'validation' }
  const page = draft.pages.find((p) => p.id === pageId)
  const section = sectionId && page?.sections.find((s) => s.id === sectionId)
  const item = itemId && section?.items.find((i) => i.id === itemId)
  if (!page || (sectionId && !section) || (itemId && !item)) return { status: 404, error: 'missingTarget' }
  if (pageId === 'map' || section?.layout === 'map' || !allowsField(section, item, field))
    return { status: 422, error: 'invalidField' }

  let target = item || section || page
  let property = field
  if (field === 'times') {
    target = item.times
    const slots = target.length === 1 ? ['daily'] : weekdays
    property = slots.length === target.length ? slots.indexOf(day) : -1
    if (property < 0) return { status: 422, error: 'invalidDay' }
  } else if (field === 'exceptions') {
    target = item.exceptions || {}
    property = date
  }
  return { target, property, item, trail: [page, section, item].filter(Boolean) }
}

// Compare with what the editor saw. Apply only the changed languages to each copy.
export function applyDraftChanges({ stored, visible }, changes) {
  const seen = new Set()
  const summary = []
  for (const [index, change] of changes.entries()) {
    const { value, ...selector } = change
    const { pageId, sectionId, itemId, field, day, date } = selector
    const key = [pageId, sectionId, itemId, field, day, date].join('/')
    if (seen.has(key)) return { status: 422, error: 'duplicateChange', index }
    seen.add(key)
    const location = draftField(visible, selector)
    if (location.error) return { ...location, index }
    const current = location.target[location.property]
    if (typeof value === 'string') {
      if (current === value) continue
    } else {
      const languages = Object.keys(value).filter((lang) => current?.[lang] !== value[lang])
      if (!languages.length) continue
      selector.languages = languages
    }
    const saved = draftField(stored, selector)
    if (saved.error) return { status: 422, error: 'legacyConflict', index }
    for (const { target, property, item } of [location, saved]) {
      if (field === 'exceptions') item.exceptions = target
      if (selector.languages) {
        const copy = target[property] ?? { fi: '', en: '' }
        const patch = Object.fromEntries(selector.languages.map((lang) => [lang, value[lang]]))
        target[property] = editCopy(copy, patch, draftDictionary(copy))
      } else target[property] = value
    }
    summary.push(selector)
  }
  return { changes: summary }
}
