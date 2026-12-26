// Only substitute reviewed equivalents of the original public links. A staff
// change (including a booking query or fragment) must keep its exact target.
const site = 'https://www.kolmekampusta.fi/'
const shop = 'https://kauppa.kolmekampusta.fi/'
const pages = {
  'kampukset/pajulahti': 'pajulahti-campus',
  'kampukset/kisakallio': 'kisakallio-campus',
  'meista/tilat/ravintola-iso-kukkanen/pajulahden-ruokalista':
    'meista/tilat/ravintola-iso-kukkanen/pajulahden-ruokalista',
  'meista/tilat/ravintola-sport/kisakallion-ruokalista':
    'meista/tilat/ravintola-sport/kisakallion-ruokalista',
  'meista/tilat/pajulahden-rantasaunat': 'pajulahtis-lakeside-saunas',
  'vapaa-aika/aktiviteetit/lakepoolpajulahti': 'leisure/activities/lake-pool-pajulahti',
  'meista/tilat/pajulahden-jaahalli': 'pajulahti-ice-hall',
  ulkoliikunta: 'leisure/activities/outdoor-exercise',
  hieronta: 'massage-services',
  'vapaa-aika/aktiviteetit/seikkailupuisto': 'leisure/activities/adventure-park',
  'meista/tilat/ravintola-fanni': 'restaurant-fanni',
  'kisakallion-kampuksen-jarjestyssaannot': 'general-regulations-kisakallio-campus',
  'meista/tilat/kisakallion-rantasauna': 'leisure/activities/kisakallio-lakeside-sauna',
  'vapaa-aika/aktiviteetit/kisakallion-sporttipassi': 'leisure/activities',
  'vapaa-aika/aktiviteetit/valine-ja-kenttavuokraus': 'leisure/activities/equipment-and-field-rental',
  'meista/tilat/karnaistenkorpi': 'karnaistenkorpi',
  'meista/tilat/taito-360-motoristen-taitojen-harjoittelu-ja-kuntoilualue':
    'taito-360-motor-skills-training-area',
  'meista/tilat/cafe-kimallus': 'meista/tilat/cafe-kimallus',
  'tapahtumat/motor-skills-acquisition-conference-2027': 'events/motor-skills-acquisition-conference-2027',
  'tulevat-tapahtumat': 'upcoming-events',
}
const destinations = new Map([
  ...Object.entries(pages).map(([fi, en]) => [site + 'fi/' + fi, { en: site + 'en/' + en }]),
  [shop + '?campus=pajulahti', { en: shop + 'en/?campus=pajulahti' }],
  [
    shop + 'tuote/paarakennuksen-kuntosalin-kertakortti/',
    { en: shop + 'en/tuote/main-building-gym-single-visit/' },
  ],
  [
    shop + 'tuote/yleisouinti-pajulahden-uimahallissa/',
    { en: shop + 'en/tuote/public-swimming-at-the-pajulahti-swimming-pool/' },
  ],
  [shop + 'tuote/pajulahden-palautumishuone/', { en: shop + 'en/tuote/pajulahti-recovery-room/' }],
  ['https://www.lsl.fi/', { en: 'https://www.lsl.fi/in-english/' }],
  [
    'https://www.matkahuolto.fi/',
    { en: 'https://www.matkahuolto.fi/en', sv: 'https://www.matkahuolto.fi/sv' },
  ],
  [site + 'fi/vapaa-aika/kanta-asiakkuus', {}],
  [site + 'fi/lahelta-piti-tilanteen-ilmoituslomake', {}],
  ['https://cdn.digitalguest.com/pdf/Pajulahti/Lis%C3%A4palvelut%20mainos_hinnasto_2027.pdf', {}],
])

export function guestDestination(target, lang) {
  const links = destinations.get(target)
  if (!links && !target?.startsWith(site + 'fi/tapahtumat/')) return { target }
  if (lang === 'sv' && links?.sv) return { target: links.sv, hrefLang: 'sv' }
  if ((lang === 'en' || lang === 'sv') && links?.en) return { target: links.en, hrefLang: 'en' }
  return { target, hrefLang: 'fi' }
}
