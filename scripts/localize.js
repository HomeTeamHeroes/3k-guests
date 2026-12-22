import swedish from './sv.json' with { type: 'json' }

// Only enrich the guest response. Staff documents stay bilingual.
export function addSwedish(value, strict = false) {
  if (!value || typeof value !== 'object') return
  if (typeof value.fi === 'string' && typeof value.en === 'string') {
    const text = value.en
    if (/^\d{1,2}:\d{2}(–\d{1,2}:\d{2})?$/.test(text)) {
      value.sv = text.replace(/\b(\d{1,2}):/g, (_, hour) => hour.padStart(2, '0') + '.')
    } else if (Object.hasOwn(swedish, text)) value.sv = swedish[text]
    else if (/^(Rooms|Hotel|Parking) \d/.test(text)) {
      value.sv = text.replace(/^\w+/, (key) => ({ Rooms: 'Rum', Hotel: 'Hotell', Parking: 'Parkering' })[key])
    } else if (text === value.fi || !strict) value.sv = text || value.fi
    else throw new Error('Missing Swedish translation for ' + text)
    return
  }
  for (const child of Object.values(value)) addSwedish(child, strict)
}
