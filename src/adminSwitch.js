// Only public challenges cross hosts. Each private verifier stays on the
// destination in this tab, and the sender requires a matching user action.
const campuses = ['pajulahti', 'kisakallio']
const origin = (campus) => 'https://' + campus + '-guide-stg-1228.vercel.app'
const current = campuses.find((id) => origin(id) === location.origin)
const peer = campuses.find((id) => id !== current)
const key = '3k.admin.switch'
const hex = (bytes) => Array.from(bytes, (n) => n.toString(16).padStart(2, '0')).join('')
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const remember = (data) => sessionStorage.setItem(key, JSON.stringify({ ...data, until: Date.now() + 120000 }))
const go = (step, state, detail) =>
  location.replace(origin(peer) + '/admin#switch-' + step + '.' + state + (detail ? '.' + detail : ''))

export function chooseCampus(id, lang, section) {
  if (!current || id !== peer) throw Error('campus')
  const state = random()
  remember({ state, step: 'offer' })
  const page = ['surveys', 'translations', 'readiness'].includes(section) ? section : 'pages'
  go('start', state, lang + '-' + page)
}

export async function continueSwitch(request) {
  const fragment = location.hash
  if (!current || !fragment.startsWith('#switch-')) return null
  history.replaceState(null, '', '/admin')
  const match = /^#switch-(start|offer|accept)\.([a-f0-9]{64})(?:\.([a-z0-9-]+))?$/.exec(fragment)
  if (!match) throw Error('campus')
  const [, step, state, detail] = match
  if (step === 'start') {
    if (!/^(fi|en)-(pages|surveys|translations|readiness)$/.test(detail)) throw Error('campus')
    const [lang, page] = detail.split('-')
    const verifier = random()
    const proof = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
    remember({ state, step: 'accept', verifier, lang, page })
    go('offer', state, hex(new Uint8Array(proof)))
    return { navigating: true }
  }
  const pending = JSON.parse(sessionStorage.getItem(key))
  if (pending?.state !== state || pending.step !== step || pending.until <= Date.now()) throw Error('campus')
  sessionStorage.removeItem(key)
  if (step === 'offer') {
    await request('admin-switch/offer', { challenge: detail })
    go('accept', state)
    return { navigating: true }
  }
  await request('admin-switch/accept', { verifier: pending.verifier })
  history.replaceState(null, '', pending.page === 'pages' ? '/admin' : '/admin/' + pending.page)
  return { lang: pending.lang }
}
