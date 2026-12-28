// The static phone sandbox has only fictional records. Live access decisions run in coupons.js.
import { sampleCoupons, sampleMember, guestTags } from './couponSamples.js'
import { availableCoupon, wallet } from '../couponRules.js'
import { tags, couponInput, memberInput } from '../couponModel.js'
import { guestDate } from '../src/guestDay.js'

export function seedOffers(data) {
  if (data.coupons) return
  data.members = [{ ...sampleMember, id: 1 }]
  data.nextMember = 2
  data.coupons = sampleCoupons().map((c, i) => ({ ...c, id: i + 1 }))
  data.nextCoupon = data.coupons.length + 1
  for (const p of data.stays) if (p.sample) p.tags = guestTags(p.id - 1)
}

export function previewOffers(data, url, body, key) {
  const [resource, scope, action, number] = url.split('/')
  const id = Number(number)
  const memberKey = key + '.member'
  if (resource === 'offers') {
    if (action === 'logout') {
      sessionStorage.removeItem(memberKey)
      return { ok: true }
    }
    if (action === 'login') {
      const match = data.members.find(
        (m) => m.email === body.email.trim().toLowerCase() && m.access === body.access.trim().toLowerCase(),
      )
      if (!match) throw new Error('unavailable')
      sessionStorage.setItem(memberKey, match.access)
      return { ok: true }
    }
    const now = guestDate()
    const member = data.members.find((m) => m.access === sessionStorage.getItem(memberKey))
    const stay =
      scope === 'pajulahti' &&
      data.stays.find(
        (s) =>
          s.access === sessionStorage.getItem(key) &&
          s.checkIn <= now &&
          now <= s.checkOut &&
          data.programmes.some((p) => p.visible && p.code === s.code),
      )
    const coupons = scope === 'pajulahti' ? data.coupons : []
    const uses = (data.couponUses ??= [])
    const used = uses
      .filter(
        (record) =>
          record.scope === scope &&
          (record.memberId ? record.memberId === member?.id : !record.stayId || record.stayId === stay?.id),
      )
      .map((record) => record.receipt)
    // The static sandbox only contains sample data and has no server-side fingerprint.
    const version = (value) => value
    if (action === 'use') {
      const rule = coupons.find((item) => item.id === body.id)
      const usedAt = Date.now()
      const active = availableCoupon(rule, member, stay, usedAt, version, { demo: true })
      if (body.cashier !== true || !active || active.offer.version !== body.version)
        throw new Error('changed')
      const previous = used.find((item) => item.id === body.id)
      if (previous) return { ...previous, alreadyUsed: true }
      const {
        memberId,
        stayId,
        offer: { id, title, benefit },
      } = active
      const receipt = { id, title, benefit, usedAt }
      uses.unshift({ scope, memberId, stayId, receipt })
      return receipt
    }
    return {
      ...wallet(coupons, member, stay, !!data.members.length, Date.now(), used, version, { demo: true }),
      sample: member?.id === 1,
      trySample: data.members.some(
        (m) => m.id === 1 && m.access === sampleMember.access && m.email === sampleMember.email,
      ),
    }
  }
  if (resource !== 'surveys' || scope !== 'pajulahti') return
  const access = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16)
  const change = (array, row) => {
    const index = array.findIndex((x) => x.id === row.id)
    if (index === -1) throw new Error('changed')
    array[index] = { ...array[index], ...row }
    return { id: row.id }
  }
  switch (action) {
    case 'tags':
      return change(data.stays, { id, tags: tags.parse(body.tags) })
    case 'coupon': {
      const c = couponInput.parse(body)
      if (c.id) return change(data.coupons, c)
      c.id = data.nextCoupon++
      data.coupons.unshift(c)
      return { id: c.id }
    }
    case 'remove-coupon':
      data.coupons = data.coupons.filter((c) => c.id !== id)
      return { ok: true }
    case 'member': {
      const m = memberInput.parse(body)
      if (data.members.some((x) => x.email === m.email && x.id !== m.id)) throw new Error('duplicate')
      if (m.id) return change(data.members, m)
      const row = { ...m, id: data.nextMember++, access: access() }
      data.members.push(row)
      return { id: row.id, access: row.access }
    }
    case 'remove-member':
      data.members = data.members.filter((m) => m.id !== id)
      data.couponUses = data.couponUses?.filter((item) => item.memberId !== id)
      return { ok: true }
    case 'rotate': {
      const code = access()
      change(data.members, { id, access: code })
      return { access: code }
    }
  }
}
