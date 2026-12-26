import { ratings } from './surveyLabels.js'

export const percent = (n, total) => (total ? Math.round((n * 100) / total) + '%' : '—')
export function summarize(rows) {
  const available = rows.filter((i) => i.status === 'ready' || i.status === 'sent')
  const responses = available.filter((i) => i.answers).sort((a, b) => b.responded - a.responded)
  const count = responses.length
  const scores = {}
  for (const key of Object.keys(ratings)) {
    const values = responses.map((i) => i.answers[key]).filter(Number.isInteger)
    const bins = [1, 2, 3, 4, 5].map((n) => values.filter((v) => v === n).length)
    const average = values.length ? (values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(2) : '—'
    scores[key] = { bins, average, count: values.length }
  }
  const promoters = responses.filter((i) => i.answers.recommend >= 9).length
  const detractors = responses.filter((i) => i.answers.recommend <= 6).length
  return {
    invited: available.length,
    responses,
    count,
    scores,
    responseRate: percent(count, available.length),
    satisfied: percent(scores.overall.bins[3] + scores.overall.bins[4], count),
    promoters,
    detractors,
    passives: count - promoters - detractors,
    nps: count ? Math.round((100 * (promoters - detractors)) / count) : '—',
  }
}

export function resultsCsv(responses) {
  const keys = [...Object.keys(ratings), 'recommend', 'comment']
  const rows = [
    ['campaign', 'mode', 'eventCode', 'checkOut', 'respondedUTC', ...keys],
    ...responses.map((r) => [
      r.campaign,
      r.mode,
      r.code,
      r.checkOut,
      new Date(r.responded).toISOString(),
      ...keys.map((k) => r.answers[k] ?? ''),
    ]),
  ]
  function cell(v) {
    const value = String(v)
    const safe = /^[\s\uFEFF]*[=+@-]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n')
}
