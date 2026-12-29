import { canSuggest, instituteName, targets } from './guideTranslations.js'

export const defaults = {
  organisation:
    'Sports and hospitality services in Finland for overnight guests, athletes, families, clubs and conference visitors. In English and Swedish use Pajulahti and Kisakallio alone, including in sentences. Never add “campus” to either name. Keep the name printed on facility signs. On first mention, add a short translated description of the facility using only confirmed facts.',
  campus: '',
  english: 'Use natural British English. Be warm, direct and concise. Keep mobile headings short.',
  swedish:
    'Use idiomatic Finland Swedish and familiar Finnish sports and hospitality terms. Avoid literal Finnish syntax.',
  names: [instituteName, ...['Pajulahti', 'Kisakallio', 'Oma Klubi'].map((fi) => ({ fi, en: fi, sv: fi }))],
  terms: [],
}
export const maxEntries = 60
export const memoryLimit = 200
export const memorySize = 300000
export const profileFields = ['organisation', 'campus', 'english', 'swedish']
export const termKey = (s) => s.trim().normalize('NFC').toLowerCase()

// A local entry replaces the shared translation of the same Finnish expression.
export function effectiveProfile(base, local) {
  const result = { ...defaults }
  const words = new Map()
  for (const layer of [base ?? defaults, local]) {
    if (!layer) continue
    for (const key of profileFields) if (layer[key]?.trim()) result[key] = layer[key].trim()
    for (const kind of ['terms', 'names']) {
      for (const entry of layer[kind]) words.set(termKey(entry.fi), { kind, entry })
    }
  }
  for (const kind of ['names', 'terms'])
    result[kind] = [...words.values()].filter((w) => w.kind === kind).map((w) => w.entry)
  return result
}

export function profileIssue(p) {
  if (!p) return
  const keys = new Set()
  for (const key of profileFields) if (p[key].trim() && !canSuggest(p[key])) return 'private'
  for (const entry of [...p.names, ...p.terms]) {
    const key = termKey(entry.fi)
    if (!key || !entry.en.trim() || !entry.sv.trim()) return 'blank'
    if (keys.has(key)) return 'duplicate'
    if (Object.values(entry).some((x) => !canSuggest(x))) return 'private'
    keys.add(key)
  }
}

// Only short, public Finnish headings qualify. Never include a sibling's body or links.
export function placement({ path, trail, value }) {
  const field =
    path[0] === 'ui'
      ? 'ui.' + path[1]
      : ['times', 'exceptions'].includes(path.at(-2))
        ? path.at(-2)
        : path.at(-1)
  const headings = trail
    .map((node) => node.title?.fi?.trim())
    .filter((t) => t && t !== value.fi && t.length <= 120 && canSuggest(t))
  return { area: path[0], field, headings }
}

// IDs, not row positions, keep a match stable across moves inside the same section.
export function memoryKey(row) {
  const { path, trail } = row
  const route = path.map((step, i) => (typeof step === 'number' && path[i - 1] !== 'times' ? '*' : step))
  return JSON.stringify([route, trail.map((node) => node.id), placement(row).headings])
}

export function findMemory(row, memory = []) {
  if (!memory.length) return
  const key = memoryKey(row)
  return memory.find((m) => m.key === key && m.fi === row.value.fi)
}

export function remember(row, memory = []) {
  const entry = { key: memoryKey(row), ...row.text }
  return [entry, ...memory.filter((m) => m.key !== entry.key || m.fi !== entry.fi)].slice(0, memoryLimit)
}

const patterns = new Map()
function contains(text, term) {
  if (!term.trim()) return false
  if (patterns.has(term)) return patterns.get(term).test(text)
  const escaped = term.trim().replace(/[.*+?^$|{}()[\]\\]/g, '\\$&')
  const pattern = new RegExp('(?<![\\p{L}\\p{N}])' + escaped + '(?![\\p{L}\\p{N}])', 'iu')
  if (patterns.size >= 512) patterns.clear()
  patterns.set(term, pattern)
  return pattern.test(text)
}
export function relevantWords(profile, texts) {
  const copy = texts.join('\n')
  const pick = (rows) =>
    rows.filter(
      (r) =>
        contains(copy, r.fi) ||
        (termKey(r.fi) === termKey(instituteName.fi) &&
          /\bkolmen kampuksen urheiluopisto(?:n|a|ssa|sta|on|lla|lta|lle|na|ksi)\b/iu.test(copy)),
    )
  return { ...profile, names: pick(profile.names), terms: pick(profile.terms) }
}

const tokens = (s, re) => (s.match(re) || []).sort().join('|')
const figures = (s) =>
  tokens(s.replace(/(\d)[:,](?=\d)/g, '$1.').replace(/\b0+(?=\d)/g, ''), /\d+(?:\.\d+)*/g)
const units = (s) => tokens(s.replace(/\b(?:euros?|euroa|eur)\b/gi, '€'), /[%€$£]/g)
const slots = (s) => tokens(s, /\{\{?[^{}\n]+\}\}?/g)
export function quality(fi, target, lang, words) {
  if (!fi?.trim() || !target?.trim()) return []
  const flags = []
  if (figures(fi) !== figures(target)) flags.push('figures')
  if (units(fi) !== units(target)) flags.push('units')
  if (slots(fi) !== slots(target)) flags.push('slots')
  if (fi.split('\n').length !== target.split('\n').length) flags.push('lines')
  if (words?.names.some((r) => !target.includes(r[lang]))) flags.push('names')
  if (
    /\b(?:campus(?:et)? (?:Pajulahti|Kisakallio)|(?:Pajulahti|Kisakallio)[ -]campus(?:et)?)\b/iu.test(
      target,
    ) &&
    !flags.includes('names')
  )
    flags.push('names')
  if (words?.terms.some((r) => !contains(target, r[lang]))) flags.push('terms')
  return flags
}
export function reviewCopy(text, profile) {
  const words = relevantWords(profile, [text.fi])
  return Object.fromEntries(targets.map((lang) => [lang, quality(text.fi, text[lang], lang, words)]))
}
