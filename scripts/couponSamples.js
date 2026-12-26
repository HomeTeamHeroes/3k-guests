import { couponInput } from '../couponModel.js'
import { guestDate } from '../src/guestDay.js'

export const sampleMember = {
  name: 'Elin Lind',
  email: 'elin.lind@example.com',
  access: '0842084208420842',
  tags: ['business', 'vip'],
}
export const guestTags = (index) => [['vip'], ['staff'], ['business']][index] || []
const tr = (fi, en, sv) => ({ fi, en, sv })
export function sampleCoupons(now = new Date()) {
  const time = (offset) => guestDate(new Date(now.getTime() + offset * 86400000)) + 'T09:00'
  const common = {
    from: time(-1),
    until: time(3),
    enabled: true,
    tags: [],
    event: '',
    terms: tr(
      'Näytä kuponki kahvilassa. Vain demo.',
      'Show at the café. Sample only.',
      'Visa i caféet. Endast demo.',
    ),
  }
  return [
    {
      title: tr('Kahvi ja korvapuusti', 'Coffee and cinnamon bun', 'Kaffe och kanelbulle'),
      benefit: '−15 %',
      code: 'KAHVI15',
      audience: 'public',
    },
    {
      title: tr('Klubin välipala', 'Klubi snack', 'Klubbens mellanmål'),
      benefit: '−2 €',
      code: 'KLUBI2',
      audience: 'member',
      until: '',
    },
    {
      title: tr('Jouluglögi', 'Christmas glögi', 'Julglögg'),
      benefit: '−50 %',
      code: 'JOULU50',
      audience: 'event',
      event: 'JOULU26',
      tags: ['vip'],
    },
    {
      title: tr('Lounasetu', 'Lunch special', 'Lunchförmån'),
      benefit: '−10 %',
      code: 'LOUNAS10',
      audience: 'tagged',
      tags: ['business', 'staff'],
    },
    {
      title: tr('Aamupala kahdelle', 'Breakfast for two', 'Frukost för två'),
      benefit: '−5 €',
      code: 'AAMU5',
      audience: 'public',
      from: time(2),
      until: time(9),
    },
  ].map((c) => couponInput.parse({ ...common, ...c }))
}
