import photos from './photos.json' with { type: 'json' }
import { guestbook } from './guestbook.js'
const t = (fi = '', en = fi) => ({ fi, en })
import facilityLinks from './facilities.json' with { type: 'json' }
const photoNames = {
  v0: t('Hiihtäjät metsässä', 'Skiers in the forest'),
  v1: t('Rantalentopalloa Pajulahdessa', 'Beach volleyball at Pajulahti'),
  v3: t('Tennispelaaja massakentällä', 'Tennis player on a clay court'),
  v10: t('Pajulahden opistotasoinen huone', 'Campus room at Pajulahti'),
  v12: t('Hopeapaju-hotellin julkisivu', 'Hotel Hopeapaju exterior'),
  v22: t('Pajulahden auditorio', 'Pajulahti auditorium'),
  v35: t('Lohjanjärven maisema', 'View of Lake Lohjanjärvi'),
  v36: t('Retkeilijät Karnaistenkorvessa', 'Hikers in the Karnainen forest'),
  v41: t('Rantamakasiinin noutopöytä', 'Buffet at Rantamakasiini'),
  v42: t('Seurue minigolfkentällä', 'Group playing mini golf'),
  v43: t('Pelaajia tennishallissa', 'Players at the indoor tennis court'),
  v44: t('Kamppailuareenan tatamit', 'Mats at the combat sports arena'),
  v46: t('Katajarinteen huoneistohotelli', 'Katajarinne apartments'),
  v47: t('Katajarinteen huone', 'Room in Katajarinne'),
  v50: t('Kisakallion padelkenttä', 'Padel court at Kisakallio'),
  v51: t('Aidattu ministadion', 'Enclosed mini stadium'),
  v53: t('Kaksi ulkokoripallokenttää', 'Two outdoor basketball courts'),
  v54: t('Kisakallion hiekkakenttä', 'Sand volleyball court at Kisakallio'),
  v55: t('Kisakallion tekonurmi', 'Kisakallio artificial grass pitch'),
  v60: t('Kisakallion jääkiekkokaukalo', 'Ice rink at Kisakallio'),
  v61: t('Susi Training Centerin koripallokenttä', 'Basketball court at Susi Training Center'),
  v66: t('Pajulahden liikuntahalli', 'Pajulahti sports hall'),
  v68: t('Jää Pajulahden jäähallissa', 'Ice at Pajulahti ice rink'),
  v69: t('Nikula-hallin puinen sali', 'Wooden sports court in Nikula Hall'),
  v73: t('Pajulahden rantasaunan lauteet', 'Lakeside sauna at Pajulahti'),
  8: t('Seurue Pajulahden takkahuoneessa', 'Group by the fireplace at Pajulahti'),
  21: t('Kisakallion kampus Lohjanjärven rannalla', 'Kisakallio campus on Lake Lohjanjärvi'),
  22: t(
    'Pajulahden kampus ja Iso-Kukkanen ilmasta',
    'Pajulahti campus and Lake Iso-Kukkanen from above',
  ),
  24: t('Ravintola Sportin buffet', 'Buffet at Restaurant Sport'),
  30: t('Pelaajat padelkentällä', 'Players on the padel court'),
  31: t('Pajulahden ravintolan buffet', 'Buffet at Pajulahti'),
  33: t('Koivuja Pajulahden rannassa', 'Birch trees on the Pajulahti shore'),
  34: t('Kisakallion punakattoiset rakennukset', 'Red-roofed buildings at Kisakallio'),
  35: t('Hotelli Omenatarhan huone', 'Room at Hotel Omenatarha'),
  38: t('Rantarinteen huone', 'Room at Rantarinne'),
  43: t('Kalliopaju-hotellin julkisivu', 'Hotel Kalliopaju exterior'),
  44: t('Puistopajun majoitusrakennus', 'Puistopaju accommodation'),
  45: t('Huone Rantapajussa', 'Room in Rantapaju'),
  46: t('Kangaspaju mäntyjen keskellä', 'Kangaspaju among the pines'),
  53: t('Frisbeegolfia Pajulahdessa', 'Disc golf at Pajulahti'),
  56: t('TAITO 360 -alue ilmasta', 'TAITO 360 from above'),
  57: t('Kisakallion rantasaunan lauteet', 'Lakeside sauna at Kisakallio'),
  58: t('Pajulahti-hallin sisäkenttä', 'Indoor pitch in Pajulahti Hall'),
  63: t('Pajulahden uima-allas', 'Swimming pool at Pajulahti'),
  70: t('Lake Pool Pajulahden laituri', 'Lake Pool Pajulahti jetty'),
  71: t('Kiipeilijä seikkailupuistossa', 'Climber at the adventure park'),
}
const base = 'https://www.kolmekampusta.fi/fi'
const shared = {
  label: t('Vierasopas', 'Guest guide'),
  choose: t('Valitse kampus', 'Choose your campus'),
  switch: t('Vaihda kampusta', 'Switch campus'),
  language: t('Kieli', 'Language'),
  today: t('Tänään', 'Today'),
  search: t('Hae kohdetta', 'Search places'),
  places: t('Kohteet', 'Places'),
  all: t('Kaikki', 'All'),
  list: t('Luettelo', 'List'),
  map: t('Kartta', 'Map'),
  legend: t('Karttamerkit', 'Map legend'),
  zoomIn: t('Lähennä', 'Zoom in'),
  zoomOut: t('Loitonna', 'Zoom out'),
  reset: t('Sovita kartta', 'Fit map'),
  close: t('Sulje', 'Close'),
  more: t('Lisää', 'More'),
  back: t('Takaisin', 'Back'),
  none: t('Ei hakutuloksia', 'No matching places'),
  clear: t('Tyhjennä haku', 'Clear search'),
  original: t('Virallinen aluekartta (PDF)', 'Official site map (PDF)'),
  unavailable: t('Kartta ei ole saatavilla.', 'Map unavailable.'),
  hours: t('Aukioloajat', 'Opening hours'),
  directions: t('Reittiohjeet', 'Directions'),
  access: t('Esteettömyys', 'Accessibility'),
  missing: t('Sivua ei löytynyt', 'Page not found'),
  error: t('Oppaan lataaminen epäonnistui.', 'Unable to load the guide.'),
  retry: t('Yritä uudelleen', 'Try again'),
  expand: t('Näytä ryhmän kohteet', 'Show places in this group'),
  pin: t('Näytä kartalla', 'Show on map'),
  skip: t('Siirry sisältöön', 'Skip to content'),
}
const menu = (id, title, icon, target = 'page:' + id) => ({ id, title, icon, target })
const card = (id, title, icon, target = '', photo = '', body = t(), extra = {}) => ({
  ...menu(id, title, icon, target),
  photo: String(photo),
  body,
  ...extra,
})
const section = (id, title, layout, items, body = t()) => ({ id, title, layout, items, body })
const page = (id, title, sections = [], body = t(), photo = '') => ({
  id,
  title,
  sections,
  body,
  photo: String(photo),
})
const placesP = [
  ['reception', 10, 842, 282, 'info', 'Vastaanotto', 'Reception', 'Phone', 22],
  ['start', 11, 769, 279, 'info', 'Starttiaula', 'Start lobby', 'Info'],
  ['hall', 19, 422, 489, 'sport', 'Pajulahti-halli', 'Pajulahti Hall', 'Dumbbell', 58],
  ['parking', 'P', 725, 245, 'info', 'Pysäköinti', 'Parking', 'ParkingCircle'],
  ['pool', 17, 744, 264, 'sport', 'Uimahalli', 'Indoor swimming pool', 'Waves', 63],
  [
    'sauna',
    18,
    869,
    313,
    'nature',
    'Rantasaunat ja takkahuone',
    'Lakeside saunas and fireplace lounge',
    'Flame',
    8,
  ],
  [
    'park',
    38,
    502,
    365,
    'nature',
    'Seikkailupuiston sisäänkäynti',
    'Adventure park entrance',
    'Trees',
    71,
  ],
  [
    'tickets',
    39,
    491,
    284,
    'nature',
    'Seikkailupuiston lipunmyynti',
    'Adventure park tickets',
    'Ticket',
    71,
  ],
  ['lake', 43, 870, 341, 'nature', 'Lake Pool Pajulahti', 'Lake Pool Pajulahti', 'Waves', 70],
  ['padel', 28, 626, 338, 'sport', 'Padelkenttä', 'Padel court', 'Dumbbell', 30],
  ['gym', 40, 695, 358, 'sport', 'Ulkokuntoilulaitteet', 'Outdoor gym', 'Dumbbell'],
  ['tennis', 27, 622, 361, 'sport', 'Tenniskentät', 'Tennis courts'],
  ['ice', 16, 509, 406, 'sport', 'Jäähalli', 'Ice rink'],
  ['arena', 12, 702, 302, 'sport', 'Nikula-halli', 'Nikula Hall'],
  ['combat', 13, 739, 114, 'sport', 'Kamppailuareena', 'Combat sports arena'],
  ['tennishall', 14, 644, 329, 'sport', 'Tennishalli', 'Indoor tennis'],
  ['sports', 15, 745, 90, 'sport', 'Liikuntahalli', 'Sports hall'],
  ['fire', 20, 547, 542, 'nature', 'Pajunpesä-parilaavu', 'Pajunpesä campfire site', 'Flame'],
  ['kota', 21, 895, 181, 'nature', 'Loue-kota', 'Loue campfire hut', 'Flame'],
  ['paahtimo', 22, 673, 303, 'info', 'Paahtimo', 'Paahtimo'],
  ['pitch', 23, 550, 270, 'sport', 'Nurmikenttä', 'Grass pitch'],
  ['turf', 24, 771, 179, 'sport', 'Keinonurmikenttä', 'Artificial turf pitch'],
  ['beachfootball', 25, 776, 309, 'sport', 'Rantajalkapallokenttä', 'Beach football'],
  ['track', 26, 776, 148, 'sport', 'Yleisurheilukenttä', 'Athletics track'],
  ['campfire', 29, 548, 561, 'nature', 'Nuotiopaikka', 'Campfire site', 'Flame'],
  ['canoe', 30, 737, 361, 'nature', 'Melontaranta', 'Canoe launch', 'Waves'],
  ['mini', 31, 715, 355, 'sport', 'Minigolf', 'Mini golf'],
  ['volley', 32, 673, 371, 'sport', 'Rantalentopallokenttä', 'Beach volleyball'],
  ['play', 33, 804, 310, 'nature', 'Leikkikenttä', 'Playground'],
  ['disc', 34, 761, 340, 'nature', 'Frisbeegolf', 'Disc golf', 'Trees', 53],
  ['yard', 35, 732, 343, 'nature', 'Pihapelikenttä', 'Outdoor games'],
  ['stone', 36, 766, 114, 'sport', 'Kivituhkakenttä', 'Gravel pitch'],
  ['shore', 37, 793, 333, 'nature', 'Rantakenttä', 'Beach field'],
  ['ski', 41, 626, 257, 'nature', 'Lassien kuntopolut ja hiihtoladut', 'Fitness trails and ski tracks'],
  ['outdoor', 42, 460, 371, 'nature', 'Ulkoilureitistö', 'Outdoor trails'],
  ...[
    'Silmu 1',
    'Silmu 2',
    'Silmu 3',
    'Silmu 4',
    'Rantapaju',
    'Hopeapaju',
    'Kangaspaju',
    'Kalliopaju',
    'Puistopaju',
  ].map((name, i) => [
    'stay' + i,
    i + 1,
    [862, 837, 843, 865, 869, 733, 480, 807, 431][i],
    [273, 250, 209, 243, 198, 321, 350, 252, 357][i],
    'stay',
    name,
    name,
    'Bed',
    [0, 0, 0, 0, 45, 0, 46, 43, 44][i],
  ]),
]
const placesK = [
  ['reception', '', 439, 640, 'info', 'Vastaanotto', 'Reception', 'Phone', 34],
  ['parking', 'P', 474, 721, 'info', 'Pysäköinti', 'Parking', 'ParkingCircle'],
  ['sauna', '', 483, 191, 'nature', 'Rantasauna', 'Lakeside sauna', 'Flame', 57],
  ['beach', '', 399, 195, 'nature', 'Uimaranta', 'Swimming beach', 'Waves'],
  ['canoe', '', 256, 219, 'nature', 'Kanootit', 'Canoes', 'Waves'],
  ['makasiini', '', 343, 255, 'info', 'Rantamakasiini', 'Rantamakasiini', 'Utensils'],
  ['track', '', 634, 198, 'nature', 'Kuntorata', 'Fitness trail'],
  ['hut', '', 610, 387, 'nature', 'Kotamäki', 'Kotamäki'],
  ['trails', '', 178, 1186, 'nature', 'Karnaisten korven retkeilypolut', 'Karnainen forest trails'],
  ['laavu', '', 445, 1154, 'nature', 'Laavu', 'Lean-to shelter', 'Flame'],
  ['games', '', 726, 532, 'nature', 'Pelialue', 'Games area'],
  ['volley', '', 370, 354, 'sport', 'Beachvolleykenttä', 'Beach volleyball'],
  ['tennis', '', 322, 631, 'sport', 'Tennis', 'Tennis'],
  ['padel', '', 454, 826, 'sport', 'Padel', 'Padel'],
  ['taito', '', 386, 725, 'sport', 'TAITO 360 -taitoalue', 'TAITO 360 skills park', 'Dumbbell', 56],
  ['mini', '', 357, 687, 'sport', 'Mini-stadion', 'Mini stadium'],
  ['turf', '', 522, 812, 'sport', 'Tekonurmi', 'Artificial turf'],
  ['ice', '', 400, 940, 'sport', 'Jäähalli ja curling', 'Ice rink and curling'],
  ['handball', '', 407, 1060, 'sport', 'Käsipallohalli', 'Handball hall'],
  ['basket', '', 480, 1030, 'sport', 'Susi Training Center', 'Susi Training Center'],
  ['basket3', '', 533, 1021, 'sport', '3 × 3 -kentät', '3 × 3 basketball courts'],
  ['rantarinne', '', 531, 485, 'stay', 'Rantarinne', 'Rantarinne', 'Bed', 38],
  ['omena', '', 695, 650, 'stay', 'Hotelli Omenatarha', 'Hotel Omenatarha', 'Bed', 35],
  ['koivu', '', 622, 761, 'stay', 'Koivupiha', 'Koivupiha'],
  ['campus', '', 320, 840, 'stay', 'Kampus', 'Kampus'],
  ['villas', '', 130, 440, 'stay', 'Villa Basket', 'Villa Basket'],
  ...[
    ['SSO', 44, 315],
    ['Kaarina', 92, 442],
    ['Katajanoksa', 198, 305],
    ['Olotila', 209, 352],
    ['Kallio', 242, 376],
    ['Koivu', 259, 342],
  ].map(([villa, x, y]) => ['villa-' + villa, '', x, y, 'stay', 'Villa ' + villa, 'Villa ' + villa]),
  ...[
    [314, 753],
    [292, 681],
    [268, 767],
    [228, 724],
  ].map(([x, y], i) => ['hotel' + i, i + 1, x, y, 'stay', 'Hotelli ' + (i + 1), 'Hotel ' + (i + 1)]),
  ...[
    [52, 505],
    [510, 598],
    [626, 575],
    [653, 889],
    [577, 952],
    [384, 809],
    [241, 803],
  ].map(([x, y], i) => [
    'park' + i,
    'P',
    x,
    y,
    'info',
    'Pysäköinti ' + (i + 2),
    'Parking ' + (i + 2),
    'ParkingCircle',
  ]),
]
export function seed(id) {
  return guestbook(baseGuide(id), id)
}
function baseGuide(id) {
  if (id === 'shared')
    return {
      ui: { ...shared },
      showStyleBar: true,
      logo: '/images/logo.svg',
      brand: t('Kolmen kampuksen urheiluopisto', 'Three Campuses Sports Institute'),
    }
  const p = id === 'pajulahti'
  const name = p ? 'Pajulahti' : 'Kisakallio',
    city = p ? 'Lahti' : 'Lohja',
    hero = p ? 22 : 21
  const address = p ? 'Pajulahdentie 167, 15560 Nastola' : 'Kaarina Karin tie 4, 08360 Lohja'
  const phone = p ? '+358 44 775 5313' : '+358 19 31511',
    email = id + '@kolmekampusta.fi'
  const categories = [
    ['info', 'Palvelut', 'Services', 'Info', '#24457f'],
    ['stay', 'Majoitus', 'Accommodation', 'Bed', '#765698'],
    ['sport', 'Liikunta', 'Sports', 'Dumbbell', '#176e65'],
    ['nature', 'Ulkoilu', 'Outdoors', 'Trees', '#915328'],
  ].map(([id, fi, en, icon, color]) => ({ id, title: t(fi, en), icon, color }))
  const places = (p ? placesP : placesK).map(([id, num, x, y, category, fi, en, icon, photo]) => ({
    id,
    number: String(num),
    title: t(fi, en),
    category,
    x: p ? (x - 339) / 580 : x / 884,
    y: p ? y / 642 : (y - 130) / 1078,
    icon: icon || '',
    photo: photo ? String(photo) : '',
    body: t(),
    hours: t(),
    access: t(),
    directions: t(),
    items: [],
  }))
  const find = (id) => places.find((l) => l.id === id)
  const call = card('call', t('Soita vastaanottoon', 'Call reception'), 'Phone', 'desk:phone')
  const service = (id, fi, en, icon, point, photo = '', body = t()) =>
    card(id, t(fi, en), icon, 'place:' + point, photo, body)
  const mealLink = card(
    'menu',
    t('Katso ruokalista', 'View menu'),
    'Utensils',
    base +
      '/meista/tilat/ravintola-' +
      (p ? 'iso-kukkanen/pajulahden' : 'sport/kisakallion') +
      '-ruokalista',
  )
  const dining = card('dining', t('Ruokailu', 'Dining'), 'Utensils', 'page:dining')
  const reception = find('reception')
  reception.hours = t('Avoinna ympäri vuorokauden', 'Open 24 hours')
  reception.directions = t(address)
  reception.body = t(
    'Vastaanotto ja ravintola sijaitsevat päärakennuksessa.',
    'Reception and the restaurant are in the main building.',
  )
  reception.items = [
    call,
    dining,
    card(
      'route',
      t('Avaa reittiohjeet', 'Get directions'),
      'Navigation',
      'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(address),
    ),
  ]
  if (p) {
    find('hall').body = t(
      'Pajulahti-hallissa on sisäkenttä ja kuntosali. Kysy vapaita vuoroja vastaanotosta.',
      'Pajulahti Hall has an indoor pitch and a gym. Ask reception about available times.',
    )
    find('hall').directions = t(
      'Aluekartan kohde 19, jäähallin lounaispuolella.',
      'Number 19 on the site map, southwest of the ice rink.',
    )
    find('hall').items = [call]
    find('stay7').access = t(
      'Esteetön kulku päärakennuksesta yhdyskäytävää pitkin.',
      'Step-free access via a connecting corridor from the main building.',
    )
    find('start').body = t(
      'Auditorio, kokous- ja luokkatilat sekä liikuntatiloja.',
      'Auditorium, meeting rooms, classrooms and sports facilities.',
    )
  } else {
    find('makasiini').body = t(
      'Tilausravintola Lohjanjärven rannalla.',
      'Private dining on the shore of Lake Lohjanjärvi.',
    )
    find('basket').body = t('Koripallon harjoituskeskus.', 'Basketball training centre.')
  }
  const facilities = p
    ? {
        ski: 0,
        volley: 1,
        disc: 2,
        tennis: 3,
        padel: 4,
        stay0: 10,
        stay1: 10,
        stay2: 10,
        stay3: 10,
        stay6: 11,
        stay5: 12,
        stay4: 13,
        start: 22,
        stay7: 37,
        stay8: 38,
        mini: 42,
        tennishall: 43,
        combat: 44,
        pitch: 63,
        sports: 66,
        ice: 68,
        arena: 69,
        pool: 72,
        sauna: 73,
        hall: 74,
      }
    : {
        taito: 6,
        sauna: 7,
        beach: 35,
        trails: 36,
        villas: 39,
        makasiini: 41,
        rantarinne: 45,
        hotel0: 47,
        hotel1: 47,
        hotel2: 46,
        hotel3: 46,
        omena: 48,
        padel: 50,
        mini: 51,
        basket3: 53,
        volley: 54,
        turf: 55,
        ice: 60,
        basket: 61,
      }
  for (const point of places) {
    const n = facilities[point.id]
    if (photos['v' + n]) point.photo = 'v' + n
    if (facilityLinks[n])
      point.items.unshift(
        card('details', t('Lisätietoja', 'More information (FI)'), 'ExternalLink', facilityLinks[n]),
      )
    if (!point.items.length) point.items.push(call)
    if (point.category === 'stay')
      point.items.push(service('desk', 'Vastaanotto', 'Reception', 'MapPin', 'reception'))
    if (point.id.startsWith('park') && point.category === 'info')
      point.body = t(
        'Pysäköintialue on merkitty aluekarttaan P-tunnuksella. Tarkista rajoitukset paikan päällä.',
        'The site map marks parking areas with a P. Check the signs when you arrive.',
      )
  }
  if (p) {
    for (const [index, rooms] of [
      '1201–1217, 1301–1319, 1401–1407',
      '501–511, 550–565, 512–513',
      '3101–3109, 3201–3213, 3301–3313',
      '60–68, 70–79, 80–88, 89–92',
      '101–114',
      '601–620',
      '711–716',
      '8101–8106, 8201–8206, 8301–8312, 8401–8412',
      '9A101–9A108, 9A201–9A208',
    ].entries()) {
      find('stay' + index).body = t('Huoneet ' + rooms, 'Rooms ' + rooms)
    }
    for (const index of [6, 8]) {
      const building = find('stay' + index)
      const label = building.title.fi
      building.number += 'A'
      building.title = t(label + ' A')
      const wings =
        index === 6
          ? [
              ['B', 480, 327, '721–726'],
              ['E', 450, 331, '751–756'],
            ]
          : [
              ['B', 411, 340],
              ['C', 389, 329],
              ['D', 377, 306],
            ]
      for (const [wing, x, y, space] of wings) {
        const rooms = space || '9' + wing + '101–9' + wing + '108, 9' + wing + '201–9' + wing + '208'
        places.push({
          ...building,
          id: building.id + wing,
          number: String(index + 1) + wing,
          title: t(label + ' ' + wing),
          x: (x - 339) / 580,
          y: y / 642,
          body: t('Huoneet ' + rooms, 'Rooms ' + rooms),
        })
      }
    }
    for (const [n, x, y] of [
      [2, 741, 71],
      [3, 808, 185],
      [4, 671, 287],
      [5, 485, 394],
    ]) {
      places.push({
        ...find('parking'),
        id: 'parking' + n,
        title: t('Pysäköinti ' + n, 'Parking ' + n),
        x: (x - 339) / 580,
        y: y / 642,
      })
    }
    find('ice').directions = t(
      'Aluekartan kohde 16 Pajulahti-hallin koillispuolella.',
      'Number 16 on the site map, northeast of Pajulahti Hall.',
    )
    find('lake').directions = t(
      'Rannassa, rantasaunojen vieressä.',
      'On the shore beside the lakeside saunas.',
    )
    find('sauna').body = t(
      'Rantasaunat ja takkahuone sijaitsevat hotellien vieressä. Tarkista varaustilanne vastaanotosta.',
      'The lakeside saunas and fireplace lounge are next to the hotels. Check availability with reception.',
    )
  } else {
    find('sauna').directions = t(
      'Lohjanjärven rannassa uimarannan vieressä.',
      'On the shore of Lake Lohjanjärvi next to the swimming beach.',
    )
    find('taito').body = t(
      'Ulkoliikunta-alue motoristen taitojen ja kunnon harjoitteluun.',
      'An outdoor area for developing movement skills and fitness.',
    )
    find('ice').body = t(
      'Jäähalli ja curlingrata sijaitsevat Susi Training Centerin vieressä.',
      'The ice rink and curling sheets are next to Susi Training Center.',
    )
  }
  const cards = [
    card('arrive', t('Saapuminen', 'Getting here'), 'Navigation', 'page:arrival', p ? 33 : 34),
    card('food', dining.title, 'Utensils', 'page:dining', p ? 31 : 24),
    card('wifi', t('Wi-Fi'), 'Wifi', 'page:wifi', p ? 43 : 38),
  ]
  const meal = (id, fi, en, icon, time) =>
    card(id, t(fi, en), icon, 'page:dining', '', t(), {
      times: time.map((s) => (s === '*' ? t('Tilauksesta', 'On request') : t(s))),
    })
  const meals = [
    meal(
      'breakfast',
      'Aamiainen',
      'Breakfast',
      'Coffee',
      p ? ['7.15–9.30'] : ['7.30–9.30', ...Array(6).fill('7.00–9.30')],
    ),
    meal(
      'lunch',
      'Lounas',
      'Lunch',
      'Utensils',
      p ? ['11.00–13.30'] : [...Array(5).fill('11.00–13.30'), '11.00–14.00', '11.00–14.00'],
    ),
    meal(
      'dinner',
      'Päivällinen',
      'Dinner',
      'Moon',
      p
        ? [
            '16.30–19.00',
            '16.30–19.00',
            '16.30–19.00',
            '16.30–19.00',
            '16.30–20.00',
            '16.30–19.00',
            '16.00–18.00',
          ]
        : [...Array(4).fill('16.00–18.00'), '16.00–19.00', '16.00–19.00', '*'],
    ),
  ]
  const today = section('today', shared.today, 'today', meals)
  const arrival = section('arrive', t(), 'rows', [
    service('map', 'Näytä kartalla', 'Show on map', 'Map', 'reception'),
    reception.items[2],
    card(
      'bus',
      t('Bussiaikataulut', 'Bus timetables'),
      'Bus',
      p ? 'https://www.lsl.fi/' : 'https://www.matkahuolto.fi/',
    ),
  ])
  return {
    name: t(name),
    city: t(city),
    phone,
    email,
    hero: String(hero),
    media: [
      ...new Set([
        ...(p ? [22, 31, 33, 43, 44, 45, 46, 8, 30, 53, 58, 63, 70, 71] : [21, 24, 34, 35, 38, 56, 57]),
        ...places.map((i) => i.photo).filter((n) => n.startsWith('v')),
      ]),
    ].map((n) => ({
      id: String(n),
      ...photos[n],
      title: photoNames[n],
      credit: 'Kolmen kampuksen urheiluopisto',
      caption: t(),
      x: 0.5,
      y: 0.5,
      zoom: 1,
    })),
    map: {
      src: '/images/' + id + '.svg',
      pdf:
        'https://www.kolmekampusta.fi/sites/default/files/' +
        (p ? '2026-05/pajulahti_opaskartta_2026_fi-en-a3.pdf' : '2025-10/kisakallio_kartta_25.pdf'),
    },
    categories,
    places,
    pages: [
      page('home', t('Tervetuloa ' + (p ? 'Pajulahteen' : 'Kisakallioon'), 'Welcome to ' + name), [
        section('quick', t(), 'quick', [
          card('open', t('Avaa kartta', 'Open map'), 'Map', 'page:map'),
          dining,
          call,
        ]),
        today,
      ]),
      page('map', t('Kampuskartta', 'Campus map'), [section('campusmap', t(), 'map', [])]),
      page('services', t('Palvelut', 'Services'), [section('all', t(), 'directory', cards)]),
      page('help', t('Miten voimme auttaa?', 'How can we help?'), [
        section(
          'reception',
          reception.title,
          'rows',
          [
            { ...call, showContact: true },
            {
              ...card('email', t('Lähetä sähköpostia', 'Send email'), 'Mail', 'desk:email'),
              showContact: true,
            },
            service('show', 'Näytä kartalla', 'Show on map', 'Map', 'reception', '', t(address)),
          ],
          reception.hours,
        ),
        section('guide', t('Hyödyllisiä linkkejä', 'Useful links'), 'rows', [
          cards.find((i) => i.id === 'wifi'),
          cards.find((i) => i.id === 'arrive'),
          card('web', t('Kampuksen verkkosivut', 'Campus website'), 'Globe', base + '/kampukset/' + id),
        ]),
      ]),
      page(
        'arrival',
        t('Saapuminen', 'Getting here'),
        [arrival],
        t(
          address + '\nBussit kulkevat kampukselle päivittäin ' + (p ? 'Lahdesta.' : 'Lohjalta.'),
          address + '\nDaily buses run to campus from ' + city + '.',
        ),
        hero,
      ),
      page(
        'wifi',
        t('Wi-Fi'),
        [section('contact', t(), 'rows', [call])],
        t('Kysy vierasverkon tiedot vastaanotosta.', 'Ask reception for guest Wi-Fi details.'),
      ),
      page(
        'dining',
        dining.title,
        [
          section(
            'meals',
            t(
              p ? 'Ravintola Iso-Kukkanen' : 'Ravintola Sport',
              p ? 'Restaurant Iso-Kukkanen' : 'Restaurant Sport',
            ),
            'schedule',
            [],
            t(
              'Ravintola on päärakennuksessa. Loma-aikoina aukioloajat voivat muuttua.',
              'The restaurant is in the main building. Holiday hours may vary.',
            ),
          ),
          section('links', t(), 'rows', [
            mealLink,
            service('location', 'Näytä kartalla', 'Show on map', 'Map', 'reception'),
          ]),
        ],
        t(),
        p ? 31 : 24,
      ),
    ],
  }
}
