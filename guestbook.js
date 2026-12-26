// Content for the guest directory. Keep place data for wayfinding, separate from the stay guide.
const t = (fi = '', en = fi) => ({ fi, en })
const site = 'https://www.kolmekampusta.fi/fi'
const shop = 'https://kauppa.kolmekampusta.fi/'
const read = t('Lue lisää', 'Learn more')
const view = t('Tutustu', 'Explore')
const tickets = t('Katso vuorot ja liput', 'Times and tickets')
const item = (id, title, body, icon, photo = '', target = '', cta = read, extra = {}) => ({
  id,
  title,
  body,
  icon,
  photo: String(photo),
  target,
  cta,
  ...extra,
})
const deck = (id, title, items, layout = 'carousel', options = {}) => ({
  id,
  title,
  layout,
  body: t(),
  items,
  ...options,
})
const dated = (from, until) => ({ from, until })
const nav = (id, title, icon, target) => ({ id, title, icon, target })
function events(p) {
  const event = (id, title, dates, eventStart, end, photo, slug) =>
    item(
      id,
      title,
      t(...dates),
      'CalendarDays',
      photo,
      site + '/tapahtumat/' + slug,
      t('Katso tapahtuma', 'Event details'),
      { ...dated('', end), eventStart },
    )
  const upcoming = p
    ? [
        event(
          'christmas',
          t('Joulu Pajulahdessa', 'Christmas at Pajulahti'),
          [
            '23.–28.12.2026 · Majoitus, ateriat ja ohjelma',
            '23–28 Dec 2026 · Accommodation, meals and activities',
          ],
          '2026-12-23',
          '2026-12-28',
          'v0',
          'pajulahden-joulu',
        ),
        event(
          'volleyball',
          t('Lentopalloleiri koululaisille', 'School holiday volleyball camp'),
          [
            '28.–30.12.2026 · 3.–6. luokat',
            '28–30 Dec 2026 · Setting and attacking drills for pupils in grades 3–6.',
          ],
          '2026-12-28',
          '2026-12-30',
          'v66',
          'valipaivien-lentopalloleiri-3-6-luokkalaisille',
        ),
        event(
          'swimming',
          t('Jani Sievisen uintileiri', 'Swimming camp with Jani Sievinen'),
          [
            '9.–10.1.2027 · Aikuisille',
            '9–10 Jan 2027 · Individual coaching for adult swimmers of all levels.',
          ],
          '2027-01-09',
          '2027-01-10',
          63,
          'jani-sievisen-uintileiri-aikuisille-pajulahdessa',
        ),
        event(
          'aqua',
          t('AquaFiilis'),
          [
            '18.–22.1.2027 · Pajulahti',
            '18–22 Jan 2027 · Water workouts and sauna evenings for guests aged 60+.',
          ],
          '2027-01-18',
          '2027-01-22',
          70,
          'aquafiilis-pajulahdessa-0',
        ),
        event(
          'winter',
          t('Talven perhepaketti', 'Winter family break'),
          [
            '20.–28.2.2027 · Talvilomaviikko',
            '20–28 Feb 2027 · Outdoor activities and swimming for the whole family.',
          ],
          '2027-02-20',
          '2027-02-28',
          'v0',
          'talven-perhepaketti-pajulahdessa-vko-8',
        ),
      ]
    : [
        event(
          'camp',
          t('STC Shooting Camp'),
          [
            '22.–24.2.2027 · Hiihtolomaleiri',
            '22–24 Feb 2027 · Learn to beat a defender in one-on-one basketball.',
          ],
          '2027-02-22',
          '2027-02-24',
          'v61',
          'hiihtoloman-stc-shooting-camp',
        ),
        event(
          'conference',
          t('Motor Skills Acquisition Conference'),
          [
            '17.–19.3.2027 · Kisakallio',
            '17–19 Mar 2027 · Talks and demonstrations on motor learning.',
          ],
          '2027-03-17',
          '2027-03-19',
          56,
          'motor-skills-acquisition-conference-2027',
        ),
      ]
  return deck('events', t('Kurssit ja tapahtumat', 'Courses and events'), [
    ...upcoming,
    item(
      'calendar',
      t('Tapahtumakalenteri', 'Event calendar'),
      t('Löydä tulevat leirit, kurssit ja tapahtumat.', 'Explore upcoming camps, courses and events.'),
      'CalendarDays',
      p ? 58 : 'v51',
      site + '/tulevat-tapahtumat',
      t('Avaa kalenteri', 'View calendar'),
    ),
  ])
}

// Each activity can carry the same weekly schedule and dated overrides as meals.
// The text includes access restrictions, so a changing-room slot never implies a hot sauna.
function dailyActivities(p) {
  const range = (start, end) => t(start.replace(':', '.') + '–' + end.replace(':', '.'), start + '–' + end)
  const dec = (start, end, value) =>
    Object.fromEntries(
      Array.from({ length: end - start + 1 }, (_, i) => [
        '2026-12-' + String(i + start).padStart(2, '0'),
        value,
      ]),
    )
  if (p) {
    const sauna = t('19.00–22.00 · majoittujille', '19:00–22:00 · overnight guests')
    const seasonal = t('Tarkista vuoro vastaanotosta', 'Ask reception about sauna times')
    const swim = range('18:00', '21:00')
    const noSwim = t('Ei yleisöuintia', 'No public swimming')
    return {
      saunas: {
        times: [seasonal, seasonal, sauna, seasonal, sauna, sauna, seasonal],
        exceptions: {
          ...dec(23, 29, sauna),
          '2026-12-31': t('19.00–00.00 · majoittujille', '19:00–00:00 · overnight guests'),
        },
      },
      lake: { times: [t('Uinti ja sauna samalla lipulla', 'One ticket for swimming and sauna')] },
      gym: {
        times: [
          t('7.00–21.00 · Kamppailuareena, huonekortilla', '07:00–21:00 · Combat Arena, room key required'),
        ],
      },
      swim: {
        times: [noSwim, swim, noSwim, swim, noSwim, range('19:00', '21:30'), noSwim],
        exceptions: dec(7, 22, t('Suljettu vuosihuollon vuoksi', 'Closed for annual maintenance')),
      },
      hire: { times: [t('Varaukset vastaanotosta tai verkosta', 'Book at reception or online')] },
    }
  }
  const changing = t('7.00–9.00 · vain pukuhuoneet', '07:00–09:00 · changing rooms only')
  const winter = t('14.00–15.30 · sauna lämmin', '14:00–15:30 · heated sauna')
  const noSession = t('Ei yleisövuoroa', 'No public session')
  return {
    winter: { times: [changing, noSession, changing, noSession, noSession, winter, winter] },
    gym: { times: [t('7.00–21.00 · tarkista ryhmävaraukset', '07:00–21:00 · Subject to group bookings')] },
    hire: { times: [t('10.00–18.00 · varmista saatavuus', '10:00–18:00 · confirm availability')] },
    sauna: { times: [t('Yksityisvuoro · varaa etukäteen', 'Private sauna · book in advance')] },
  }
}

function activities(p) {
  const section = deck(
    'activities',
    t('Aktiviteetit ja lisäpalvelut', 'Activities and services'),
    p
      ? [
          item(
            'saunas',
            t('Rantasaunat', 'Lakeside saunas'),
            t(
              'Talvikaudella majoittujat saunovat maksutta keskiviikkoisin, perjantaisin ja lauantaisin klo 19–22. Tarkista juhlapyhien vuorot vastaanotosta.',
              'In winter, overnight guests can use the sauna free on Wednesdays, Fridays and Saturdays from 19:00 to 22:00. Check holiday times at reception.',
            ),
            'Flame',
            'v73',
            site + '/meista/tilat/pajulahden-rantasaunat',
          ),
          item(
            'lake',
            t('Lake Pool Pajulahti'),
            t(
              'Virkistäydy järvessä ja lämmittele saunassa samalla lipulla.',
              'A single ticket covers a dip in the lake and a visit to the sauna.',
            ),
            'Waves',
            70,
            site + '/vapaa-aika/aktiviteetit/lakepoolpajulahti',
            tickets,
          ),
          item(
            'gym',
            t('Kuntosalit', 'Gyms'),
            t(
              'Pääset majoittujana Kamppailuareenan kuntosalille huonekortilla maksutta klo 7–21. Päärakennuksen salille tarvitset erillisen lipun.',
              'Combat Arena gym\nFree for overnight guests with a room key.\n\nMain building gym\nA separate ticket is required.',
            ),
            'Dumbbell',
            'v44',
            shop + 'tuote/paarakennuksen-kuntosalin-kertakortti/',
            t('Päärakennuksen salilippu', 'Gym ticket'),
          ),
          item(
            'swim',
            t('Yleisöuinti', 'Public swimming'),
            t(
              'Ti ja to klo 18–21, la klo 19–21.30. Altaasta poistutaan puoli tuntia ennen sulkemista.',
              'Tue and Thu 18:00–21:00, Sat 19:00–21:30. Swimming ends 30 minutes before closing.',
            ),
            'Waves',
            63,
            shop + 'tuote/yleisouinti-pajulahden-uimahallissa/',
            tickets,
          ),
          item(
            'hire',
            t('Välinevuokraus', 'Equipment rental'),
            t(
              'Kysy pyöriä, mailoja ja muita välineitä vastaanotosta tai varaa ne verkossa.',
              'Ask reception about bikes, rackets and other equipment.',
            ),
            'Bike',
            30,
            shop + '?campus=pajulahti',
            t('Verkkokauppaan', 'Browse equipment'),
          ),
          item(
            'ice',
            t('Yleisöluistelu', 'Public skating'),
            t(
              'Tarkista jäähallin vapaat vuorot ennen lähtöä. Yleisövuoroille ei oteta mailoja.',
              'Check the ice rink schedule before you go. Leave hockey sticks off the ice during public sessions.',
            ),
            'Ticket',
            'v68',
            site + '/meista/tilat/pajulahden-jaahalli',
            t('Katso vuorot', 'View sessions'),
          ),
          item(
            'trails',
            t('Luontopolut', 'Nature trails'),
            t(
              'Lähde kävelylle Lapakistoon tai Lassen luontopoluille.',
              'Explore Lapakisto or follow the Lasse nature trails.',
            ),
            'Trees',
            33,
            site + '/ulkoliikunta',
          ),
          item(
            'massage',
            t('Hieronta', 'Massage'),
            t(
              'Varaa hetki palautumiselle Pajulahden hierojilta.',
              'Book a recovery session with the campus massage team.',
            ),
            'Heart',
            8,
            site + '/hieronta',
            t('Tutustu ja varaa', 'Details and booking'),
          ),
          item(
            'recovery',
            t('Palautumishuone', 'Recovery room'),
            t(
              'Varaa oma hetki palautumiseen. Katso palvelun sisältö ja osta käynti verkkokaupasta.',
              'Take some time to recover. Check what’s included and buy a visit online.',
            ),
            'Heart',
            '',
            shop + 'tuote/pajulahden-palautumishuone/',
            t('Tutustu ja osta', 'Details and tickets'),
          ),
          item(
            'park',
            t('Seikkailupuisto', 'Adventure park'),
            t(
              'Tarkista kauden aukioloajat ja sopiva kiipeilyreitti ennen vierailua.',
              'Check seasonal opening times and choose a climbing route before your visit.',
            ),
            'Trees',
            71,
            site + '/vapaa-aika/aktiviteetit/seikkailupuisto',
          ),
        ]
      : [
          item(
            'winter',
            t('Talviuinti ja sauna', 'Winter swimming and sauna'),
            t(
              'Sauna on lämmin la ja su klo 14–15.30. Ma ja ke klo 7–9 käytössä ovat vain pukuhuoneet. Kausi päättyy 28.3.2027.',
              'Sauna on Sat and Sun 14:00–15:30. Changing rooms only on Mon and Wed 07:00–09:00. Season ends 28 March 2027.',
            ),
            'Waves',
            'v35',
            site + '/meista/tilat/kisakallion-rantasauna',
            tickets,
            dated('', '2027-03-28'),
          ),
          item(
            'pass',
            t('Sporttipassi', 'Sports pass'),
            t(
              'Liiku ja ulkoile omaan tahtiin. Passi on voimassa 24 tuntia.',
              'Choose your activities and explore the outdoors with a 24-hour pass.',
            ),
            'Ticket',
            'v51',
            site + '/vapaa-aika/aktiviteetit/kisakallion-sporttipassi',
            t('Tutustu passiin', 'Explore the pass'),
          ),
          item(
            'gym',
            t('Kuntosali', 'Gym'),
            t(
              'Majoittujana treenaat maksutta klo 7–21. Ryhmävaraukset voivat rajoittaa käyttöä. Kysy päivän tilanne vastaanotosta.',
              'Overnight guests train free. Ask reception about availability before you go.',
            ),
            'Dumbbell',
            '',
            'desk:phone',
            t('Soita vastaanottoon', 'Call reception'),
          ),
          item(
            'hire',
            t('Välineet ja kentät', 'Equipment rental and courts'),
            t(
              'Varaa pyörä, padelvuoro tai melontavälineet.',
              'Rent a bike or paddling equipment, or book a padel court.',
            ),
            'Bike',
            'v50',
            site + '/vapaa-aika/aktiviteetit/valine-ja-kenttavuokraus',
            t('Katso vaihtoehdot', 'View rentals and courts'),
          ),
          item(
            'trails',
            t('Karnaistenkorpi', 'Karnainen forest'),
            t(
              'Valitse merkitty luontopolku, lasten tarinapolku tai maastopyöräreitti.',
              'Choose a marked nature trail, a story trail for children or a mountain biking route.',
            ),
            'Trees',
            'v36',
            site + '/meista/tilat/karnaistenkorpi',
          ),
          item(
            'sauna',
            t('Rantasauna', 'Lakeside sauna'),
            t(
              'Varaa oma saunavuoro Lohjanjärven rannalta. Kysy vapaita aikoja arkisin klo 9–16.',
              'Book a private sauna by Lake Lohjanjärvi. Ask about available times on weekdays from 09:00 to 16:00.',
            ),
            'Flame',
            57,
            site + '/meista/tilat/kisakallion-rantasauna',
          ),
          item(
            'skills',
            t('TAITO 360'),
            t(
              'Harjoittele tasapainoa ja liikkumistaitoja ulkona.',
              'Practise balance and movement skills outdoors.',
            ),
            'Dumbbell',
            56,
            site + '/meista/tilat/taito-360-motoristen-taitojen-harjoittelu-ja-kuntoilualue',
          ),
        ],
  )
  const schedule = dailyActivities(p)
  for (const card of section.items) Object.assign(card, schedule[card.id])
  return section
}

function rooms(p) {
  const items = p
    ? [
        item(
          'hotel',
          t('Hotellihuone', 'Hotel room'),
          t(
            'Huoneessa on liinavaatteet, pyyhkeet, kylpyhuone, TV, jääkaappi, mikro, kahvin- ja vedenkeitin sekä astiat neljälle. Kalliopajussa ei ole hiustenkuivaajaa eikä kuivauskaappia.',
            'Rooms have bed linen, towels, a bathroom, TV, fridge, microwave, coffee maker, kettle and dishes for four. Kalliopaju has no hair dryer or drying cabinet.',
          ),
          'Bed',
          45,
        ),
        item(
          'campus',
          t('Opistohuone', 'Campus room'),
          t(
            'Huoneessa on WC, kylpyhuone, jääkaappi ja TV. Liinavaatteet, pyyhkeet ja saippua sisältyvät majoitukseen.',
            'Rooms have a toilet, bathroom, fridge and TV. Bed linen, towels and soap are included.',
          ),
          'Bed',
          'v10',
        ),
        item(
          'wash',
          t('Pyykkitupa Silmu 3:ssa', 'Laundry in Silmu 3'),
          t(
            'Pyykkitupa on avoinna päivittäin. Nouda avain vastaanotosta ja tuo oma pesuaine. Kerää pyykit heti ohjelman päätyttyä.',
            'The laundry room opens daily. Collect the key from reception and bring detergent. Take your washing out as soon as the cycle ends.',
          ),
          'Shirt',
          '',
          'place:stay2',
          t('Näytä Silmu 3', 'Find Silmu 3'),
        ),
      ]
    : [
        item(
          'omena',
          t('Hotelli Omenatarha', 'Hotel Omenatarha'),
          t(
            'Huoneessa on TV, kuivauskaappi, suihku, hiustenkuivaaja, vedenkeitin ja minijääkaappi. Liinavaatteet ja pyyhkeet sisältyvät hintaan. Pesula on ensimmäisessä kerroksessa.',
            'Rooms include a TV, drying cabinet, shower, hair dryer, kettle, mini fridge, linen and towels. The laundry is on the first floor.',
          ),
          'Bed',
          35,
        ),
        item(
          'kataja',
          t('Katajarinne 1–2'),
          t(
            'Minikeittiössä on mikro, vedenkeitin, astiakaappi ja minijääkaappi. Lisäksi huoneessa on TV, kuivauskaappi ja oma kylpyhuone.',
            'The kitchenette has a microwave, kettle, cupboard and mini fridge. Rooms include a TV, drying cabinet and private bathroom.',
          ),
          'Bed',
          'v47',
        ),
        item(
          'kataja34',
          t('Katajarinne 3–4'),
          t(
            'Käytössäsi on minijääkaappi, TV, kuivauskaappi ja kylpyhuone hiustenkuivaajalla. Liinavaatteet ja pyyhkeet sisältyvät hintaan.',
            'Rooms have a mini fridge, TV, drying cabinet and bathroom with a hair dryer. Linen and towels are provided.',
          ),
          'Bed',
          'v46',
        ),
        item(
          'campus',
          t('Opistohuone', 'Campus room'),
          t(
            'Huoneet on tarkoitettu 2–6 hengelle. Liinavaatteet sisältyvät majoitukseen. WC- ja suihkutilat ovat yhteiset.',
            'Rooms sleep two to six guests. Bed linen is provided. Toilets and showers are shared.',
          ),
          'Bed',
          38,
        ),
      ]
  return deck('rooms', t('Majoitus ja huonevarustus', 'Rooms and amenities'), [
    ...items,
    ...(p
      ? [
          item(
            'extras',
            t('Majoituksen lisäpalvelut', 'Additional services'),
            t(
              'Tarkista vuoden 2027 lisäpalvelut ja hinnat ennen tilaamista.',
              'Check the 2027 list of extra services and prices before ordering.',
            ),
            'BookOpen',
            '',
            'https://cdn.digitalguest.com/pdf/Pajulahti/Lis%C3%A4palvelut%20mainos_hinnasto_2027.pdf',
            t('Hinnasto (PDF)', 'Price list (PDF)'),
            dated('', '2027-12-31'),
          ),
        ]
      : []),
    item(
      'quiet',
      t('Yörauha', 'Quiet hours'),
      t(
        'Hiljaisuus alkaa majoitustiloissa klo 22. Pidäthän myös käytävät rauhallisina.',
        'Quiet hours in accommodation begin at 22:00. Please keep noise down in the hallways too.',
      ),
      'Moon',
    ),
  ])
}

const directionsTitle = () => t('Reittiohjeet Google Mapsissa', 'Directions in Google Maps')
const arrivalTitle = () => t('Saapuminen', 'Getting here')
const parkingTitle = () => t('Saapuminen ja pysäköinti', 'Arrival and parking')
const parkingInfo = (p) =>
  p
    ? t(
        'Pysäköinti on maksutonta. Seuraa P-opasteita päärakennuksen viereen ja tarkista paikkakohtaiset rajoitukset. Vastaanotto on päärakennuksessa.',
        'Parking is free. Follow the P signs by the main building and check local restrictions. Reception is inside the main building.',
      )
    : t(
        'Pysäköinti on maksutonta. Seuraa P-opasteita ja tarkista paikkakohtaiset rajoitukset. Vastaanotto on päärakennuksessa Ravintola Sportin vieressä.',
        'Parking is free. Follow the P signs and check local restrictions. Reception is in the main building next to Restaurant Sport.',
      )
const membershipTab = () => nav('club', t('Klubi', 'Club'), 'Star', 'topic:club')
const homeTab = () => nav('home', t('Etusivu', 'Home'), 'House', 'page:home')
const contactTitle = () => t('Yhteystiedot', 'Contact')

// Search previews use the first line of the published Wi-Fi instructions.
const wifiInstructions = (p) =>
  p
    ? t(
        'VierasKolmeKampusta · Pyydä salasana vastaanotosta.\nVerkko toimii vastaanotossa, aulassa, kokouskäytävällä, Silmu 1:ssä ja Rantapajussa. Kysy muiden rakennusten yhteysohjeet vastaanotosta.',
        'VierasKolmeKampusta · Ask reception for the password.\nConnect at reception, in the lobby, in the conference corridor, in Silmu 1 and in Rantapaju. Ask reception how to connect in other buildings.',
      )
    : t('Kisakallio Guest · Et tarvitse salasanaa.', 'Kisakallio Guest · No password needed.')

function upgradeWifi(guide, pajulahti) {
  const page = guide.pages.find((p) => p.id === 'wifi')
  const previous = pajulahti
    ? t(
        'Vastaanotossa, aulassa, kokouskäytävällä, Silmu 1:ssä ja Rantapajussa vierasverkko on VierasKolmeKampusta. Pyydä ajantasainen salasana ja muiden rakennusten yhteysohjeet vastaanotosta.',
        'In reception, the lobby, conference corridor, Silmu 1 and Rantapaju, connect to VierasKolmeKampusta. Ask reception for the current password and instructions for other buildings.',
      )
    : t(
        'Valitse laitteesi Wi-Fi-asetuksista Kisakallio Guest. Et tarvitse salasanaa.',
        'Select Kisakallio Guest in your Wi-Fi settings. No password is needed.',
      )
  if (page?.body.fi === previous.fi && page.body.en === previous.en) page.body = wifiInstructions(pajulahti)
}

// Only retire the original website shortcut when the same campus link
// is available in Contact and can be shown in Services.
function upgradeNavigation(guide) {
  if (guide.menu?.map((row) => row.id).join(',') !== 'arrival,help,club,website') return
  const [arrival, help, club, website] = guide.menu
  const campus = guide.name?.fi?.toLowerCase()
  if (
    !['pajulahti', 'kisakallio'].includes(campus) ||
    arrival.target !== 'page:arrival' ||
    help.target !== 'page:help' ||
    club.target !== 'topic:club' ||
    website.hidden ||
    website.target !== site + '/kampukset/' + campus ||
    website.icon !== 'Globe' ||
    website.title.fi !== 'Verkkosivu' ||
    website.title.en !== 'Website'
  )
    return
  const section = (page, id) =>
    guide.pages.find((p) => p.id === page && !p.hidden)?.sections.find((s) => s.id === id && !s.hidden)
  const directory = section('services', 'all')
  const web = section('help', 'guide')?.items.find((i) => i.target === website.target && !i.hidden)
  if (!web || directory?.layout !== 'directory') return
  const existing = directory.items.find((i) => i.target === web.target)
  if (existing?.hidden || (!existing && directory.items.some((i) => i.id === web.id))) return
  if (!existing) directory.items.push(structuredClone(web))
  if (help.title.fi === 'Ota yhteyttä' && help.title.en === 'Contact') help.title = contactTitle()
  if (arrival.icon === 'MapPin') arrival.icon = 'Navigation'
  guide.menu = [homeTab(), arrival, help, club]
}

// Refresh individual starter translations on read. Leave staff wording, dates,
// links and custom schedules alone, including deliberately empty schedules.
function upgradeGuestCopy(guide, home, defaults, pajulahti) {
  const card = (section, id) => section?.items.find((i) => i.id === id)
  const section = (id) => home?.sections.find((s) => s.id === id)
  const update = (current, old, next) => {
    if (current?.en === old && current.fi === next.fi) current.en = next.en
  }
  const activity = section('activities')
  const directory = guide.pages
    .find((p) => p.id === 'services')
    ?.sections.find((s) => s.layout === 'directory')
  for (const title of [activity?.title, card(directory, 'activities')?.title])
    update(title, 'Activities and extra services', defaults.title)
  const gym = card(activity, 'gym')
  const hire = card(activity, 'hire')
  const newGym = card(defaults, 'gym')
  const newHire = card(defaults, 'hire')
  if (pajulahti) {
    update(
      card(section('rooms'), 'extras')?.cta,
      'Price list (PDF, FI)',
      t('Hinnasto (PDF)', 'Price list (PDF)'),
    )
    update(
      card(section('stay'), 'wifi')?.body,
      'Guest network details',
      t('Verkko ja yhteysohjeet', 'How to connect'),
    )
    update(
      card(section('rooms'), 'extras')?.title,
      'Extras for your stay',
      t('Majoituksen lisäpalvelut', 'Additional services'),
    )
    update(
      gym?.body,
      'Overnight guests can use the Combat Arena gym free with a room key from 07:00 to 21:00. The main building gym requires a separate ticket.',
      newGym.body,
    )
    if (gym?.body?.en === newGym.body.en) update(gym.cta, 'Main gym ticket', newGym.cta)
    update(
      hire?.body,
      'Ask at reception about bikes, rackets and other equipment, or book online.',
      newHire.body,
    )
    update(hire?.cta, 'Visit the shop', newHire.cta)
  } else {
    update(card(section('tips'), 'rules')?.cta, 'Read rules (FI)', t('Lue säännöt', 'Read rules'))
    update(
      gym?.body,
      'Overnight guests can train free from 07:00 to 21:00, subject to group bookings. Ask reception about availability.',
      newGym.body,
    )
    if (gym?.times?.length === 1) update(gym.times[0], '07:00–21:00 · check group bookings', newGym.times[0])
    update(hire?.title, 'Equipment and courts', newHire.title)
    update(hire?.body, 'Hire a bike, book a padel court or rent paddling equipment.', newHire.body)
    update(hire?.cta, 'View options', newHire.cta)
  }
}

const previousEventCopy = {
  volleyball: '28–30 Dec 2026 · Grades 3–6',
  swimming: '9–10 Jan 2027 · Adults',
  aqua: '18–22 Jan 2027 · Pajulahti',
  winter: '20–28 Feb 2027 · School holidays',
  camp: '22–24 Feb 2027 · Winter break camp',
  conference: '17–19 Mar 2027 · Kisakallio',
}

// Upgrade starter content on read, without rewriting stored drafts or history.
export function upgradeGuestbook(guide) {
  upgradeArrivalDirections(guide)
  // Only backfill unchanged starter cards. An empty schedule or start date is an intentional edit.
  const campus = guide.name?.fi
  if (['Pajulahti', 'Kisakallio'].includes(campus)) {
    upgradeWifi(guide, campus === 'Pajulahti')
    const home = guide.pages?.find((page) => page.id === 'home')
    const tab = guide.menu?.find((i) => i.id === 'arrival' && i.target === 'page:arrival')
    if (tab?.title.fi === 'Osoite' && tab.title.en === 'Address') tab.title = arrivalTitle()
    const tile = guide.pages
      ?.find((page) => page.id === 'services')
      ?.sections.find((s) => s.layout === 'directory')
      ?.items.find((i) => i.id === 'arrive' && i.target === 'page:arrival')
    if (tile?.title.fi === 'Saapuminen' && tile.title.en === 'Getting here') tile.title = parkingTitle()
    const arrival = guide.pages?.find((page) => page.id === 'arrival')
    for (const section of [
      home?.sections.find((s) => s.id === 'tips'),
      arrival?.sections.find((s) => s.id === 'arrive'),
    ]) {
      const row = section?.items.find((i) => i.id === 'parking')
      if (
        row?.body?.fi ===
          'Kampuksella pysäköinti on maksutonta. Seuraa P-opasteita ja tarkista paikkakohtaiset rajoitukset.' &&
        row.body.en === 'Parking on campus is free. Follow the P signs and check local restrictions.'
      )
        row.body = parkingInfo(campus === 'Pajulahti')
    }
    for (const factory of [activities, events]) {
      const defaults = factory(campus === 'Pajulahti')
      if (factory === activities) upgradeGuestCopy(guide, home, defaults, campus === 'Pajulahti')
      const section = home?.sections.find((s) => s.id === defaults.id)
      for (const row of section?.items || []) {
        const starter = defaults.items.find((i) => i.id === row.id)
        if (
          !starter ||
          row.body?.fi !== starter.body.fi ||
          row.title?.fi !== starter.title.fi ||
          row.title?.en !== starter.title.en
        )
          continue
        if (
          factory === events &&
          row.target === starter.target &&
          (row.eventStart === undefined || row.eventStart === starter.eventStart) &&
          row.until === starter.until &&
          row.body.en === previousEventCopy[row.id]
        )
          row.body.en = starter.body.en
        if (row.body.en !== starter.body.en) continue
        if (starter.times && !row.times && !row.exceptions) {
          row.times = starter.times
          if (starter.exceptions) row.exceptions = starter.exceptions
        }
        if (starter.eventStart && row.eventStart === undefined && row.until === starter.until) {
          row.eventStart = starter.eventStart
        }
      }
    }
  }
  upgradeWeatherTab(guide)
  upgradeNavigation(guide)
  return guide
}

function upgradeWeatherTab(guide) {
  if (guide.menu?.map((row) => row.id).join(',') !== 'arrival,weather,help,website') return
  const [arrival, weather, help, website] = guide.menu
  if (
    weather.hidden ||
    weather.title.fi !== 'Sää' ||
    weather.title.en !== 'Weather' ||
    weather.icon !== 'CloudSun' ||
    ![
      'https://www.ilmatieteenlaitos.fi/saa/lahti/nastola',
      'https://www.ilmatieteenlaitos.fi/saa/lohja',
    ].includes(weather.target)
  )
    return
  const sections = guide.pages.find((p) => p.id === 'home')?.sections
  if (!sections?.some((s) => s.id === 'club')) return
  if (website.title.fi === 'Verkkosivut') website.title.fi = 'Verkkosivu'
  guide.menu = [arrival, help, membershipTab(), website]
}

// Apply the new default to older saved guides in memory. Keep staff labels,
// custom ordering and stored revisions intact.
export function upgradeArrivalDirections(guide) {
  const rows = guide.pages?.find((p) => p.id === 'arrival')?.sections.find((s) => s.id === 'arrive')?.items
  if (rows?.map((row) => row.id).join(',') !== 'parking,map,route,bus') return guide
  const route = rows[2]
  if (
    route.title.fi === 'Avaa reittiohjeet' &&
    route.title.en === 'Get directions' &&
    route.target.startsWith('https://www.google.com/maps/dir/')
  ) {
    route.title = directionsTitle()
    rows.splice(2, 1)
    rows.unshift(route)
  }
  return guide
}

export function guestbook(guide, id) {
  if (id === 'shared') {
    Object.assign(guide.ui, {
      previousCard: t('Edellinen kortti', 'Previous card'),
      nextCard: t('Seuraava kortti', 'Next card'),
      guideSearch: t('Hae vierasoppaasta', 'Search the guest guide'),
      guideMenu: t('Oppaan sisältö', 'Guide contents'),
      week: t('Viikon ruokailuajat', 'Weekly dining hours'),
    })
    return guide
  }
  const p = id === 'pajulahti'
  const find = (id) => guide.pages.find((page) => page.id === id)
  const home = find('home')
  const [quick, today] = home.sections
  const [map, dining, call] = quick.items
  const restaurant = find('dining')
  const hours = restaurant.sections[0]
  const cafe = p ? ['9.00–22.00', '9.00–23.00', '9.00–18.00'] : ['8.00–21.00', '8.00–22.00', '8.00–18.00']
  today.items.push({
    ...nav('cafe', t('Kahvila', 'Café'), 'Coffee', 'page:dining'),
    times: [0, 0, 0, 0, 1, 1, 2].map((n) => t(cafe[n])),
  })
  for (const row of today.items) {
    row.times = row.times.map((v) =>
      /^[0-9]/.test(v.fi) ? t(v.fi, v.fi.replaceAll('.', ':').replace(/^(\d):/, '0$1:')) : v,
    )
  }
  today.title = t('Ravintola ja kahvila', 'Restaurant and café')
  today.body = hours.title
  today.items.push({ ...restaurant.sections[1].items[0], format: 'button' })
  if (p) {
    for (const [date, fi, en] of [
      [
        '2026-12-22',
        'Ei päivällistä. Kahvila palvelee klo 22 asti.',
        'No dinner today. The café is open until 22:00.',
      ],
      [
        '2026-12-23',
        'Ei aamiaista. Lounas tarjoillaan Fannissa.',
        'No breakfast today. Lunch is served at Fanni.',
      ],
      ['2027-01-01', 'Ravintola sulkeutuu klo 15.', 'The restaurant closes at 15:00.'],
      [
        '2027-01-02',
        'Ravintola avautuu klo 11. Ei aamiaista.',
        'The restaurant opens at 11:00. No breakfast today.',
      ],
    ]) {
      today.items.push(
        item(
          'notice-' + date,
          t('Poikkeus tänään', 'Schedule change'),
          t(fi, en),
          'AlertCircle',
          '',
          '',
          t(),
          dated(date, date),
        ),
      )
    }
    const [breakfast, lunch, dinner] = today.items
    breakfast.exceptions = {
      '2026-12-23': t('Ei aamiaista', 'No breakfast'),
      '2027-01-02': t('Ei aamiaista', 'No breakfast'),
    }
    lunch.exceptions = { '2026-12-23': t('Fannissa', 'At Fanni') }
    dinner.exceptions = {
      '2026-12-22': t('Ei päivällistä', 'No dinner'),
      '2027-01-01': t('Suljettu', 'Closed'),
    }
  }
  const stay = deck(
    'stay',
    t('Majoitusinfo', 'Stay information'),
    [
      item(
        'in',
        t('Sisäänkirjautuminen', 'Check-in'),
        t(p ? '15.00' : '16.00', p ? '15:00' : '16:00'),
        'LogIn',
        '',
        '',
        t(),
        { format: 'time', until: p ? '2026-12-31' : '' },
      ),
      ...(p
        ? [
            item('in-2027', t('Sisäänkirjautuminen', 'Check-in'), t('16.00', '16:00'), 'LogIn', '', '', t(), {
              format: 'time',
              from: '2027-01-01',
            }),
          ]
        : []),
      item('out', t('Uloskirjautuminen', 'Check-out'), t('12.00', '12:00'), 'LogOut', '', '', t(), {
        format: 'time',
      }),
      { ...call, title: t('Vastaanotto 24/7', 'Reception 24/7'), showContact: true },
      item(
        'wifi',
        t('Wi-Fi'),
        p ? t('Verkko ja yhteysohjeet', 'How to connect') : t('Kisakallio Guest'),
        'Wifi',
        '',
        'page:wifi',
      ),
      { ...dining, format: 'button' },
      { ...map, format: 'button' },
    ],
    'stay',
    { photo: p ? '45' : '35' },
  )
  const wifi = find('wifi')
  wifi.body = wifiInstructions(p)
  const tips = deck('tips', t('Hyvä tietää', 'Good to know'), [
    ...(p
      ? [
          item(
            'change',
            t('Sisäänkirjautuminen muuttuu', 'Check-in time is changing'),
            t(
              'Vuoden 2027 alusta huoneen saa klo 16 alkaen. Lähtöpäivänä vuoteiden petaus alkaa jo klo 9.',
              'From 1 January 2027, check-in starts at 16:00. On departure day, staff start making beds at 09:00.',
            ),
            'Clock',
            '',
            '',
            t(),
            dated('', '2026-12-31'),
          ),
          item(
            'departure',
            t('Lähtöpäivänä', 'On departure day'),
            t(
              'Vuoteiden petaus alkaa lähtöpäivänä klo 9.',
              'Staff start making beds at 09:00 on your departure day.',
            ),
            'Clock',
            '',
            '',
            t(),
            dated('2027-01-01', ''),
          ),
        ]
      : []),
    item(
      'parking',
      t('Maksuton pysäköinti', 'Free parking'),
      parkingInfo(p),
      'ParkingCircle',
      p ? 22 : 21,
      'place:parking',
      t('Pysäköinti kartalla', 'Find parking'),
    ),
    item(
      'wifi',
      t('Langaton verkko', 'Guest Wi-Fi'),
      p
        ? t(
            'VierasKolmeKampusta toimii vastaanotossa, aulassa, kokouskäytävällä, Silmu 1:ssä ja Rantapajussa. Salasanan saat vastaanotosta.',
            'Use VierasKolmeKampusta at reception, in the lobby, conference corridor, Silmu 1 and Rantapaju. Ask reception for the password.',
          )
        : wifi.body,
      'Wifi',
      '',
      'page:wifi',
      t('Wi-Fi-ohjeet', 'Wi-Fi details'),
    ),
    item(
      'smoke',
      t('Savuton kampus', 'Smoke-free campus'),
      t(
        'Kaikki sisätilat, parvekkeet ja ulkoalueet ovat savuttomia. Kiitos, että huomioit muut vieraat.',
        'Please keep all indoor spaces, balconies and outdoor areas smoke-free. Thank you for considering other guests.',
      ),
      'CigaretteOff',
    ),
    ...(p
      ? [
          item(
            'access',
            t('Esteetön majoitus', 'Accessible accommodation'),
            t(
              'Kalliopajuun pääset esteettömästi päärakennuksen yhdyskäytävää pitkin. Kysy apua huoneen valinnassa vastaanotosta.',
              'A step-free corridor connects the main building and Kalliopaju. Reception can help you choose a suitable room.',
            ),
            'Accessibility',
            43,
            site + '/kampukset/pajulahti',
          ),
        ]
      : [
          item(
            'pharmacy',
            t('Apteekin palvelupiste', 'Pharmacy service point'),
            t(
              'Virkkalan apteekin palvelupiste sijaitsee kampuksella. Tarkista valikoima ja aukiolo vastaanotosta.',
              'Virkkala Pharmacy has a service point on campus. Ask reception about availability and hours.',
            ),
            'Heart',
          ),
          item(
            'rules',
            t('Kampuksen järjestyssäännöt', 'Campus rules'),
            t(
              'Tutustu yhteisiin pelisääntöihin ennen majoittumista.',
              'Read the campus rules before you settle in.',
            ),
            'BookOpen',
            '',
            site + '/kisakallion-kampuksen-jarjestyssaannot',
            t('Lue säännöt', 'Read rules'),
          ),
        ]),
  ])
  const club = deck('club', t('Kanta-asiakkuus', 'Membership'), [
    item(
      'join',
      t('Liity Klubiin', 'Join the club'),
      t(
        'Jäsenyys on maksuton. Saat etuja vierailusi aikana esimerkiksi ravintolasta ja välinevuokrauksesta.',
        'Membership is free. Enjoy guest benefits on dining and equipment rental during your stay.',
      ),
      'Star',
      p ? 30 : 'v50',
      site + '/vapaa-aika/kanta-asiakkuus',
      t('Tutustu etuihin ja liity', 'View benefits and join'),
    ),
  ])
  const nearby = deck('nearby', t('Lähialueen palvelut', 'Nearby services'), [
    item(
      'bus',
      p ? t('Bussilla Lahteen', 'Bus to Lahti') : t('Bussilla Lohjalle', 'Bus to Lohja'),
      t(
        'Suunnittele paluumatka ja tarkista seuraava lähtö.',
        'Plan your return trip and check the next departure.',
      ),
      'Bus',
      '',
      find('arrival').sections[0].items.find((i) => i.id === 'bus').target,
      t('Aikataulut', 'Timetables'),
    ),
    ...[
      ['shop', t('Ruokakaupat', 'Grocery stores'), 'ShoppingBag', 'ruokakauppa'],
      ['pharmacy', t('Apteekit', 'Pharmacies'), 'Heart', 'apteekki'],
    ].map(([key, title, icon, term]) =>
      item(
        key,
        title,
        p ? t('Nastola, Lahti') : t('Kisakallio, Lohja'),
        icon,
        '',
        'https://www.google.com/maps/search/?api=1&query=' +
          encodeURIComponent(term + (p ? ' Nastola Lahti' : ' Kisakallio Lohja')),
        t('Etsi lähistöltä', 'Search nearby'),
      ),
    ),
  ])
  const feedback = deck(
    'feedback',
    t('Palaute ja turvallisuus', 'Feedback and safety'),
    [
      item(
        'feedback',
        t('Miten vierailusi sujui?', 'How was your stay?'),
        t(
          'Kerro, mikä onnistui ja missä voimme parantaa.',
          'Tell us what went well and what we could improve.',
        ),
        'SquarePen',
        p ? 8 : 'v35',
        'https://app.digitalguest.com/survey/' +
          (p ? 'Pajulahti?templateId=0x6E0qYs' : 'Kisakallio?templateId=5CdNzwqF'),
        t('Anna palautetta', 'Give feedback'),
      ),
      item(
        'report',
        t('Läheltä piti', 'Report a near miss'),
        t(
          'Kerro kampuksella sattuneesta vaaratilanteesta, jotta voimme ehkäistä vastaavat tilanteet.',
          'Report a near miss on campus to help prevent similar incidents.',
        ),
        'AlertCircle',
        '',
        site + '/lahelta-piti-tilanteen-ilmoituslomake',
        t('Tee ilmoitus', 'Open report form'),
      ),
    ],
    'features',
  )
  home.body = t(
    'Mukavaa vierailua Kolmen kampuksen urheiluopistossa!',
    'Enjoy your stay at the Three Campuses Sports Institute!',
  )
  home.sections = [stay, today, tips, activities(p), rooms(p), events(p), club, nearby, feedback]
  const services = find('services')
  const cards = services.sections[0].items
  services.sections[0].items = [
    ...cards.map((card) => (card.id === 'arrive' ? { ...card, title: parkingTitle() } : card)),
    ...home.sections
      .filter((s) => ['carousel', 'features'].includes(s.layout))
      .map((s) =>
        item(s.id, s.title, t(), s.items[0].icon, s.items.find((i) => i.photo)?.photo || '', 'topic:' + s.id),
      ),
    item('map', t('Aluekartta', 'Campus map'), t(), 'Map', guide.hero, 'page:map'),
    structuredClone(
      find('help')
        .sections.find((s) => s.id === 'guide')
        .items.find((i) => i.id === 'web'),
    ),
  ]
  home.sections.push(
    deck(
      'directory',
      t(),
      [item('services', t('Kaikki palvelut', 'All services'), t(), 'Grid2X2', '', 'page:services')],
      'rows',
    ),
  )
  const arrival = find('arrival').sections[0]
  const route = arrival.items.find((row) => row.id === 'route')
  arrival.items = [
    { ...route, title: directionsTitle() },
    item(
      'parking',
      t('Pysäköinti', 'Parking'),
      tips.items.find((i) => i.id === 'parking').body,
      'ParkingCircle',
      '',
      'place:parking',
    ),
    ...arrival.items.filter((row) => row !== route),
  ]
  find('help').sections.push(
    deck(
      'extra',
      t('Palaute', 'Feedback'),
      feedback.items.map((i) => ({ ...i, photo: '' })),
      'rows',
    ),
  )
  restaurant.sections.push(
    deck(
      'other',
      t('Lisätietoa', 'More information'),
      [
        p
          ? item(
              'fanni',
              t('Ravintola Fanni', 'Restaurant Fanni'),
              t(
                'Kokouksiin ja yksityisjuhliin varattavassa Fannissa on tilaa 76 ruokailijalle.',
                'Fanni seats 76 people for private dining and meetings.',
              ),
              'Utensils',
              '',
              site + '/meista/tilat/ravintola-fanni',
            )
          : item(
              'cafe',
              t('Café Kimallus'),
              t('Tutustu kahvilan tarjontaan.', 'Explore the café selection.'),
              'Coffee',
              '',
              site + '/meista/tilat/cafe-kimallus',
            ),
      ],
      'rows',
    ),
  )
  guide.menu = [
    homeTab(),
    nav('arrival', arrivalTitle(), 'Navigation', 'page:arrival'),
    nav('help', contactTitle(), 'Phone', 'page:help'),
    membershipTab(),
  ]
  return guide
}
