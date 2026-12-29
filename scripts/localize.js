import swedish from './sv.json' with { type: 'json' }
import { copyFields } from '../guideTranslations.js'

function originalSwedish({ fi, en }) {
  if (/^\d{1,2}:\d{2}(–\d{1,2}:\d{2})?$/.test(en))
    return en.replace(/\b(\d{1,2}):/g, (_, hour) => hour.padStart(2, '0') + '.')
  if (Object.hasOwn(swedish, en)) return swedish[en]
  if (/^(Rooms|Hotel|Parking) \d/.test(en))
    return en.replace(/^\w+/, (key) => ({ Rooms: 'Rum', Hotel: 'Hotell', Parking: 'Parkering' })[key])
  if (fi === en) return en
}

// Only send matches for this staff member's visible draft. Keep legacy
// translations virtual until edited, and never write them into a snapshot.
export function draftDictionary(doc) {
  const entries = []
  for (const { value } of copyFields(doc)) {
    if (value.sv !== undefined) continue
    const sv = originalSwedish(value)
    if (sv) entries.push([value.en, sv])
  }
  return Object.fromEntries(entries)
}

export function addSwedish(value, strict = false) {
  if (!value || typeof value !== 'object') return
  if (typeof value.fi === 'string' && typeof value.en === 'string') {
    delete value.needsReview
    const sv = value.sv ?? originalSwedish(value)
    if (strict && sv === undefined) throw new Error('Missing Swedish translation for ' + value.en)
    value.sv = sv?.trim() ? sv : value.en || value.fi
    return
  }
  for (const child of Object.values(value)) addSwedish(child, strict)
}
