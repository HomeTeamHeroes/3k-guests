const params = new URLSearchParams(location.search)
const view = params.get('view') || 'home'
const lang = params.get('lang') === 'fi' ? 'fi' : 'en'
const t = (fi, en) => (lang === 'fi' ? fi : en)
const el = (selector) => document.querySelector(selector)
const phone = import.meta.env?.MODE === 'phone'
async function request(endpoint, data) {
  if (phone) return (await import('../phoneData.js')).request(endpoint, data)
  const res = await fetch(
    '/api/' + endpoint,
    data && {
      method: 'POST',
      headers: { 'X-Guide': 'staff', 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    },
  )
  if (!res.ok) throw new Error(endpoint)
  return res.json()
}
const post = (endpoint, data = {}) => request(endpoint, data)
document.documentElement.lang = lang
if (lang === 'fi')
  document.querySelectorAll('[data-fi]').forEach((node) => (node.textContent = node.dataset.fi))
el('#languages [lang=' + lang + ']').setAttribute('aria-current', 'page')
const root = phone ? '/demo/' : '/demo'
el('#logo').href = root + '?lang=' + lang
const logo = el('#logo img')
logo.alt = t('Kolmen kampuksen urheiluopisto', 'Three-Campus Sports Institute')
logo.src = lang === 'en'
  ? new URL('../../assets/brand/logos/three-campus-sports-institute-logo-white.svg', import.meta.url).href
  : new URL('../../assets/brand/logos/kolmen-kampuksen-urheiluopisto-logo-valkoinen.svg', import.meta.url).href
if (phone) {
  el('footer p').textContent = t(
    'Käytä vain kuvitteellisia tietoja. Muutokset tallentuvat tähän selaimeen. Sähköposteja ei lähetetä.',
    'Use fictional data only. Changes stay in this browser. No email is sent.',
  )
}
function problem() {
  const error = el('#problem')
  error.hidden = false
  error.textContent = t(
    'Näkymää ei voi avata. Palaa demoon ja palauta esimerkkitiedot.',
    'Unable to open this view. Return to the demo and reset the sample data.',
  )
}

async function start() {
  const { active, invited, responses } = await request('demo')
  const guest = el('#guest')
  for (const [index, p] of active.entries()) {
    const status = p.survey ? t(' · Avoin kysely', ' · Survey open') : ''
    guest.add(new Option(p.name + status, index))
  }
  const requested = active.find((p) => String(p.id) === params.get('guest'))
  const selected = requested || active.find((p) => p.survey) || active[0]
  guest.selectedIndex = active.indexOf(selected)

  function linkPages(person) {
    document.querySelectorAll('[data-view]').forEach((link) => {
      const target = link.dataset.view
      const query = new URLSearchParams({ lang })
      if (target !== 'home') query.set('view', target)
      if (person && ['guest', 'login', 'survey'].includes(target)) query.set('guest', person.id)
      if ((!person && ['guest', 'login'].includes(target)) || (target === 'survey' && !person?.survey)) {
        link.removeAttribute('href')
        link.setAttribute('aria-disabled', 'true')
      } else {
        link.href = root + '?' + query
        link.removeAttribute('aria-disabled')
      }
      if (
        target === view ||
        (view === 'people' && target === 'admin') ||
        (view === 'login' && target === 'guest')
      )
        link.setAttribute('aria-current', 'page')
    })
    el('#credentials').textContent = person
      ? person.email + t(' · Koodi ', ' · Code ') + person.access
      : t('Ei osallistujia', 'No active guests')
    el('#recipient').textContent = person?.survey
      ? t('Vastaaja', 'Responding as') + ' · ' + person.name
      : t(
          'Valitulla vieraalla ei ole avointa kyselyä. Valitse toinen osallistuja.',
          'This guest has no open survey. Choose another participant.',
        )
  }
  linkPages(selected)
  if (view === 'home') {
    el('main').hidden = false
    el('#total').textContent = active.length
    el('#invites').textContent = invited
    el('#answers').textContent = responses
    el('#rate').textContent = invited ? Math.round((100 * responses) / invited) + '%' : '—'
    guest.onchange = () => linkPages(active[guest.selectedIndex])
    el('#reset').onclick = async () => {
      if (
        !confirm(
          t(
            'Korvataanko tämän demon vieraat, ohjelmat, kutsut ja vastaukset esimerkkitiedoilla?',
            'Replace the guests, programmes, invitations and responses in this demo with the original samples?',
          ),
        )
      )
        return
      try {
        await post('demo/reset')
        if (!phone) localStorage.removeItem('guestbook.public-coupons.pajulahti')
        location.reload()
      } catch {
        problem()
      }
    }
    return
  }
  document.body.classList.add('viewer')
  el('nav').hidden = false
  el('#languages').hidden = true
  let path
  if (view === 'admin' || view === 'people') {
    if (!phone) await post('demo/admin')
    localStorage.setItem('staff.language', lang)
    path = '/admin/surveys' + (view === 'admin' ? '/results' : '')
  } else if (view === 'public') {
    await post('visit/pajulahti/close')
    await post('offers/pajulahti/logout')
    path = '/pajulahti?lang=' + lang + '#coupons'
  } else if (view === 'survey') {
    if (!selected?.survey) return problem()
    path = '/survey?lang=' + lang + '#' + selected.survey.split('#')[1]
  } else if (selected && ['guest', 'login'].includes(view)) {
    if (view === 'guest') await post('visit/pajulahti', { email: selected.email, access: selected.access })
    else {
      await post('visit/pajulahti/close')
      el('#notice').hidden = false
      el('#notice').textContent = el('#credentials').textContent
    }
    path = '/pajulahti?lang=' + lang + '#programme'
  } else return problem()
  const frame = el('iframe')
  if (phone) {
    const url = new URL(path, location.origin)
    url.pathname = '/demo/app' + url.pathname + '/'
    frame.src = url.href
  } else frame.src = path
  frame.hidden = false
}
start().catch(problem)
window.addEventListener('pageshow', (event) => {
  if (event.persisted && view === 'home') location.reload()
})
