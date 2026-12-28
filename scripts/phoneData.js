// Static Vercel preview only. Nothing here authenticates a real guest or contacts a server.
import { guestDate } from '../src/guestDay.js'
import {
  activitySelection,
  answers,
  campaign,
  campaignPlan,
  localMinute,
  programme,
  readStays,
  renderMail,
} from '../surveyModel.js'
import { event, samples } from './surveySamples.js'
import { guestPlanner, validEntries } from '../activityPlan.js'
import { seedOffers, previewOffers } from './phoneCoupons.js'

const key = '3k.joulu-preview.v1'
const random = () => crypto.randomUUID().replaceAll('-', '')
const byDate = (field) => (a, b) => a[field].localeCompare(b[field]) || a.id - b.id
const available = (i) => i.status === 'ready' && !i.responded && i.expires > Date.now()

function plan(data, settings, now) {
  if (settings.mode !== 'local') throw new Error('disabled')
  const previous = new Set(data.invitations.filter((i) => i.status !== 'cancelled').map((i) => i.stay))
  const people = data.stays
    .filter(
      (p) =>
        (settings.code === '*' || settings.code === p.code) &&
        p.checkOut >= settings.from &&
        (!settings.until || p.checkOut <= settings.until),
    )
    .map((p) => ({
      ...p,
      previous: previous.has(p.id),
      title: data.programmes.find((e) => p.code === e.code)?.title,
    }))
    .sort(byDate('checkOut'))
  return campaignPlan(people, settings, now, 'pajulahti', 'Pajulahti', (value) => value)
}

function schedule(data, settings, audience, now) {
  const id = data.campaigns.length + 1
  data.campaigns.unshift({ id, ...settings, created: now.getTime() })
  for (const p of audience)
    data.invitations.push({
      id: data.invitations.length + 1,
      campaign: id,
      stay: p.id,
      code: p.code,
      checkOut: p.checkOut,
      mode: 'local',
      due: p.due,
      title: p.title || p.code,
      status: 'scheduled',
    })
  return { id }
}

// Process due test mail when the sandbox opens or refreshes. There is no background delivery.
function tick(data, now) {
  const minute = localMinute(now)
  for (const i of data.invitations) {
    if (i.status === 'scheduled' && i.due <= minute)
      Object.assign(i, {
        status: 'ready',
        processed: now.getTime(),
        expires: now.getTime() + 30 * 86400000,
        token: random(),
      })
  }
}

function initialData() {
  const { start, stays, campaigns, responses } = samples()
  const data = {
    programmes: [event],
    stays: stays.map((p, index) => ({ ...p, id: index + 1, sample: true })),
    campaigns: [],
    invitations: [],
    smtp: false,
    next: stays.length + 1,
  }
  for (const settings of campaigns) schedule(data, settings, plan(data, settings, start).audience, start)
  tick(data, start)
  const ready = data.invitations.filter((i) => i.status === 'ready')
  responses.forEach((value, i) => Object.assign(ready[i + 5], value))
  return data
}

function message(data, invite) {
  if (!invite || !available(invite)) throw new Error('unavailable')
  const person = data.stays.find((p) => p.id === invite.stay)
  const settings = data.campaigns.find((c) => c.id === invite.campaign)
  return {
    email: person.email,
    ...renderMail(settings, person, 'Pajulahti', invite.title),
    path: '/demo/app/survey/?lang=' + settings.lang + '#' + invite.token,
  }
}

function handle(data, url, body) {
  const result = previewOffers(data, url, body, key)
  if (result) return result
  const { stays, programmes, invitations } = data
  const today = guestDate()
  const current = (p) => p.checkIn <= today && today <= p.checkOut
  if (url === 'demo') {
    const ready = invitations.filter((i) => i.code === event.code && i.status === 'ready')
    return {
      invited: ready.length,
      responses: ready.filter((i) => i.responded).length,
      active: stays
        .filter((p) => p.sample && current(p))
        .map((p) => {
          const invite = ready.find((i) => i.stay === p.id && available(i))
          return {
            id: p.id,
            email: p.email,
            name: p.name,
            access: p.access,
            survey: invite ? message(data, invite).path : null,
          }
        }),
    }
  }
  if (url === 'visit/kisakallio') return { enabled: false }
  if (url === 'visit/pajulahti/close') {
    sessionStorage.removeItem(key)
    return { ok: true }
  }
  if (url === 'visit/pajulahti' || url === 'visit/pajulahti/plan') {
    const editing = url.endsWith('/plan')
    const login = body && !editing
    const access = login ? body.access.trim().toLowerCase() : sessionStorage.getItem(key)
    const p = stays.find(
      (p) => current(p) && p.access === access && (!login || p.email === body.email.trim().toLowerCase()),
    )
    const course = p && programmes.find((c) => c.visible && c.code === p.code)
    const view = () => guestPlanner(course?.planner, p, p?.entries || [], (s) => s)
    if (editing) {
      const proposed = activitySelection.parse(body)
      const planner = view()
      if (!planner) throw new Error('unavailable')
      if (planner.version !== proposed.version) throw new Error('changed')
      const entries = validEntries(proposed.entries, planner.activities, p)
      if (entries.length !== proposed.entries.length) throw new Error('validation')
      p.entries = entries
      return view()
    }
    if (login) {
      if (!course) throw new Error('unavailable')
      sessionStorage.setItem(key, access)
    }
    return {
      enabled: programmes.some((c) => c.visible),
      programme: course && { ...course, planner: view(), checkIn: p.checkIn, checkOut: p.checkOut },
    }
  }
  if (url === 'survey') {
    const invite = invitations.find((i) => i.token && i.token === body.token)
    if (invite?.responded) throw new Error('answered')
    if (!invite || !available(invite)) throw new Error('unavailable')
    if (body.answers) Object.assign(invite, { answers: answers.parse(body.answers), responded: Date.now() })
    return { campus: 'Pajulahti', title: invite.title }
  }
  const [resource, scope, action, number] = url.split('/')
  if (resource !== 'surveys' || scope !== 'pajulahti') throw new Error('missing')
  const id = Number(number)
  const stay = stays.find((p) => p.id === id)
  switch (action) {
    case undefined:
      return {
        ...data,
        members: data.members.map(({ id, name, email, tags }) => ({ id, name, email, tags })),
        stays: [...stays].sort(byDate('checkOut')).reverse(),
        invitations: [...invitations].sort(byDate('due')),
      }
    case 'programme': {
      const course = programme.parse(body)
      data.programmes = [...programmes.filter((c) => c.code !== course.code), course].sort(byDate('title'))
      return { ok: true }
    }
    case 'import': {
      const { rows, error, row } = readStays(body.csv)
      if (error) throw Object.assign(new Error(error), { row })
      const identity = (p) => JSON.stringify([p.email, p.checkIn, p.checkOut, p.code])
      const known = new Set(stays.map(identity))
      let count = 0
      for (const p of rows) {
        if (known.has(identity(p))) continue
        known.add(identity(p))
        if (body.save) stays.push({ ...p, id: data.next++, access: random().slice(0, 12) })
        count++
      }
      return { count, skipped: rows.length - count, codes: [...new Set(rows.map((p) => p.code))] }
    }
    case 'access':
      if (!stay) throw new Error('changed')
      return { access: stay.access }
    case 'remove':
      if (!stay) throw new Error('changed')
      data.stays = stays.filter((p) => p !== stay)
      data.couponUses = data.couponUses?.filter((item) => item.stayId !== id)
      for (const i of invitations.filter((i) => i.stay === id)) {
        i.stay = null
        i.token = null
        if (i.status === 'scheduled') i.status = 'cancelled'
      }
      return { ok: true }
    case 'campaign': {
      const now = new Date()
      const settings = campaign.parse(body.settings)
      const { audience, preview } = plan(data, settings, now)
      if (!body.confirmation) return preview
      if (!audience.length || preview.fingerprint !== body.confirmation) throw new Error('changed')
      return schedule(data, settings, audience, now)
    }
    case 'cancel': {
      const pending = invitations.filter(
        (i) => i.campaign === id && !i.responded && ['scheduled', 'ready'].includes(i.status),
      )
      for (const i of pending) Object.assign(i, { status: 'cancelled', token: null })
      return { count: pending.length }
    }
    case 'outbox':
      return message(
        data,
        invitations.find((i) => i.id === id),
      )
    default:
      throw new Error('missing')
  }
}

export function request(url, body) {
  if (url === 'demo/reset') {
    sessionStorage.removeItem(key + '.member')
    sessionStorage.removeItem(key)
    localStorage.removeItem(key)
    return { ok: true }
  }
  const saved = localStorage.getItem(key)
  const data = saved ? JSON.parse(saved) : initialData()
  seedOffers(data)
  // Keep previous demo edits when an existing review browser first gains the planner.
  const original = data.programmes.find((p) => p.code === event.code)
  if (original && !original.planner) original.planner = event.planner
  tick(data, new Date())
  try {
    const result = handle(data, url, body)
    const next = JSON.stringify(data)
    if (next !== saved) localStorage.setItem(key, next)
    return result
  } catch (e) {
    if (e.name === 'ZodError') throw new Error('validation')
    throw e
  }
}
