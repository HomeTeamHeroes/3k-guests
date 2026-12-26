import { guestDate } from '../src/guestDay.js'
import { answers, campaign, programme } from '../surveyModel.js'

const people = [
  'Aino Aalto',
  'Leo Kivi',
  'Mira Saari',
  'Olli Puro',
  'Elsa Tammi',
  'Sofia Haapa',
  'Sami Koivu',
  'Liisa Kallio',
  'Niko Lumi',
  'Helmi Honka',
  'Anton Koski',
  'Lotta Salo',
  'Otto Halla',
  'Rosa Niemi',
  'Alma Laine',
  'Emil Lehto',
  'Sara Mäkelä',
  'Nooa Laakso',
  'Lumi Ranta',
  'Lauri Havu',
  'Venla Salmi',
  'Veera Harju',
  'Aada Tuuli',
  'Eeli Kuusi',
]
export const event = programme.parse({
  code: 'JOULU26',
  title: 'Joulu Pajulahdessa',
  visible: true,
  url: '',
  body: {
    fi: 'Tervetuloa viettämään joulua! Tässä on päivän esimerkkiohjelma.\n\n09.30  Talvikävely · lähtö vastaanotosta\n13.00  Koko perheen piparipaja · ravintola\n16.30  Rantasauna · ota oma pyyhe mukaan\n19.00  Joululauluja ja glögiä · takkatupa',
    en: 'Welcome to Christmas at Pajulahti! Here’s today’s sample programme.\n\n09:30  Winter walk · meet at reception\n13:00  Family gingerbread workshop · restaurant\n16:30  Lakeside sauna · bring a towel\n19:00  Carols and mulled juice · fireside lounge',
    sv: 'Välkommen till julen i Pajulahti! Här är dagens exempelprogram.\n\n09.30  Vinterpromenad · samling vid receptionen\n13.00  Pepparkaksverkstad för hela familjen · restaurangen\n16.30  Strandbastu · ta med en handduk\n19.00  Julsånger och glögg · brasrummet',
  },
})
// Overall, service, dining, facilities, recommendation and optional comment.
const feedback = [
  [5, 5, 5, 5, 10, 'Piparipaja oli lasten suosikki. Kiitos ohjaajille!'],
  [4, 5, 4, 4, 9, 'Talvikävelyllä oli mukava tunnelma.'],
  [5, 5, 4, 5, 10],
  [4, 4, 4, 3, 8, 'Saunalle olisi hyvä saada lisää opasteita.'],
  [3, 4, 2, 4, 6, 'Toivoisin enemmän kasvisvaihtoehtoja joulupöytään.'],
  [5, 5, 5, 4, 9],
  [4, 5, 4, 4, 8, 'The reception team helped us find everything on our first evening.'],
  [5, 5, 5, 5, 10, 'Joululauluilta oli ihana!'],
  [4, 4, 4, 5, 9],
  [2, 3, 3, 2, 4, 'Huone oli liian lämmin yöllä.'],
  [5, 5, 5, 5, 10, 'Vi kommer gärna tillbaka nästa jul.'],
  [4, 5, undefined, 4, 8],
  [5, 5, 4, 5, 9, 'Hyvin järjestettyä ohjelmaa myös isovanhemmille.'],
  [4, 4, 5, 4, 8],
  [5, 5, 5, 5, 10, 'Rantasauna oli koko perheen kohokohta.'],
]

export function samples(now = new Date()) {
  const day = (offset) => {
    const date = new Date(guestDate(now) + 'T12:00Z')
    date.setUTCDate(date.getUTCDate() + offset)
    return date.toISOString().slice(0, 10)
  }
  const start = new Date(day(-2) + 'T08:00Z')
  const stays = people.map((name, i) => ({
    name,
    email: name.split(' ')[0].toLowerCase() + '@example.com',
    checkIn: day(-3),
    checkOut: day(i < 20 ? 2 : i < 22 ? 1 : 0),
    code: event.code,
    access: String(241224122412 + i),
  }))
  function schedule(offset, subject, date) {
    return campaign.parse({
      mode: 'local',
      lang: 'fi',
      subject,
      code: event.code,
      body: 'Hei {name},\n\nKiitos, että vietit joulua kanssamme! Miten vierailusi sujui? Kerro meille, mikä jäi mieleen ja mitä voisimme parantaa ensi jouluksi.',
      from: day(offset),
      until: day(offset),
      date,
      time: '09:00',
      offset: 1,
    })
  }
  const campaigns = [
    schedule(1, 'Joulumuistoja · {event}', ''),
    schedule(2, 'Miten joulusi sujui? · {event}', day(-2)),
  ]
  const responses = feedback.map(([overall, service, dining, facilities, recommend, comment], i) => ({
    answers: answers.parse({ overall, service, dining, facilities, recommend, comment }),
    responded: start.getTime() + Math.floor(((now - start) * (i + 1)) / feedback.length),
  }))
  return { start, stays, campaigns, responses }
}
