// Guide copy only. A guest fallback is never an editable translation.
export const languages = ['fi', 'en', 'sv']
export const targets = ['en', 'sv']
export const maxBatch = 8
export const maxSource = 8000
export const instituteName = {
  fi: 'Kolmen kampuksen urheiluopisto',
  en: 'Three-Campus Sports Institute',
  sv: 'Kolmen kampuksen urheiluopisto',
}

// Keep contact details, links and likely codes out of translation requests.
export function canSuggest(text) {
  return (
    text.trim().length > 0 &&
    text.length <= maxSource &&
    !/@|https?:\/\/|www\.|\d{6}|(?:\d[ ()-]*){9}|\b(?:salasana|ovikoodi|pin-koodi)\b/i.test(text)
  )
}

export function translated(value, dictionary = {}) {
  const { fi, en } = value
  const sv = value.sv ?? (Object.hasOwn(dictionary, en) ? dictionary[en] : '')
  return { fi, en, sv }
}

export function translationStatus(value, dictionary) {
  const text = translated(value, dictionary)
  const used = languages.some((code) => text[code].trim())
  const missing = used ? languages.filter((code) => !text[code].trim()) : []
  const stale = targets.filter((code) => text[code].trim() && value.needsReview?.includes(code))
  return { text, used, missing, stale }
}

// Review flags are attached to the field, so moving a card or restoring a version
// also moves its review state. An editor can confirm an unchanged translation.
export function editCopy(value, patch, dictionary) {
  const next = { ...value, ...patch }
  const changed = next.fi !== value.fi
  const text = translated(next, dictionary)
  const stale = targets.filter(
    (code) =>
      text[code].trim() && !Object.hasOwn(patch, code) && (changed || value.needsReview?.includes(code)),
  )
  if (stale.length) next.needsReview = stale
  else delete next.needsReview
  return next
}

export function copyFields(doc) {
  const fields = []
  function visit(node, path, trail) {
    if (!node || typeof node !== 'object') return
    if (typeof node.fi === 'string' && typeof node.en === 'string') {
      fields.push({ value: node, path, trail })
      return
    }
    const parents = node.id ? [...trail, node] : trail
    for (const [key, child] of Object.entries(node)) {
      if (!path.length && (key === 'translationProfile' || key === 'translationMemory')) continue
      visit(child, [...path, key], parents)
    }
  }
  visit(doc, [], [])
  return fields
}

// Paths come only from the current in-memory document, never from an AI response.
export function replaceCopy(node, [key, ...rest], value) {
  if (key === undefined) return value
  const result = Array.isArray(node) ? [...node] : { ...node }
  result[key] = replaceCopy(node[key], rest, value)
  return result
}
