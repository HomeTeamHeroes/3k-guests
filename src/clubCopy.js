// The fictional account and offers only ship in the lazy-loaded Pages demo.
export function clubCopy(lang) {
  const local = (fi, en, sv) => ({ fi, en, sv })[lang]
  const euros = (amount) => (lang === 'en' ? '€' + amount : amount + ' €')
  return {
    euros,
    card: local('Jäsenkortti', 'Member card', 'Medlemskort'),
    since: local('Jäsen vuodesta', 'Member since', 'Medlem sedan'),
    open: local('Näytä', 'View', 'Visa'),
    hello: local('Hei', 'Hi', 'Hej'),
    demo: local(
      'Demo · Kuvitteelliset jäsentiedot',
      'Demo · Fictional member details',
      'Demo med fiktiva medlemsuppgifter',
    ),
    temporaryHistory: local(
      'Kuponkihistoriaa ei voitu tallentaa pysyvästi tähän selaimeen.',
      'This browser could not save your coupon history for future visits.',
      'Kuponghistoriken kunde inte sparas för kommande besök i den här webbläsaren.',
    ),
    spending: local('Vuoden ostot', 'Spending this year', 'Årets köp'),
    remaining: (amount) =>
      local(
        '100 euron lahjakorttiin puuttuu ' + euros(amount),
        'Spend ' + euros(amount) + ' more to earn a €100 gift card.',
        euros(amount) + ' kvar till ett presentkort på 100 €',
      ),
    benefits: local('Omat edut', 'My benefits', 'Mina förmåner'),
    stay: local('Seuraava vierailu', 'Next stay', 'Nästa vistelse'),
    nights: local('2 yötä', '2 nights', '2 nätter'),
    hotel: local('Hotelli Omenatarha', 'Hotel Omenatarha', 'Hotell Omenatarha'),
    forYou: local('Sinulle, Elin', 'For you, Elin', 'För dig, Elin'),
    explore: (campus) => local('Tutustu aktiviteetteihin', 'Explore ' + campus, 'Upptäck ' + campus),
    sauna: local(
      'Rantasaunaan treenin jälkeen',
      'Lakeside sauna after training',
      'Strandbastu efter träningen',
    ),
    walk: local('Retkelle Karnaistenkorpeen', 'Hike in Karnaistenkorpi', 'Vandra i Karnaisskogen'),
    signOut: local('Kirjaudu ulos', 'Sign out', 'Logga ut'),
    signedOut: local('Olet kirjautunut ulos.', 'You’ve signed out.', 'Du är utloggad.'),
    reset: local('Palauta demo', 'Reset demo', 'Återställ demo'),
    resetDone: local('Demoedut on palautettu.', 'Demo benefits restored.', 'Demoförmånerna är återställda.'),
    welcome: local('Tervetuloa Omaan Klubiin', 'Welcome to Oma Klubi', 'Välkommen till Oma Klubi'),
    intro: local(
      'Täältä löydät jäsenetusi, varauksesi ja digitaalisen jäsenkorttisi.',
      'View your benefits, bookings and digital member card.',
      'Visa dina förmåner, bokningar och ditt digitala medlemskort.',
    ),
    signIn: local('Kirjaudu sähköpostilla', 'Sign in with email', 'Logga in med e-post'),
    tryDemo: local('Kokeile demoa', 'Try the demo', 'Prova demon'),
    account: local(
      'Kokeile palvelua Elinin demotilillä. Sähköpostia ei lähetetä.',
      'Try Elin’s demo account. No email will be sent.',
      'Du kan prova med Elins demokonto. Inget mejl skickas.',
    ),
    official: local('Lue lisää kanta-asiakkuudesta', 'About membership', 'Läs om medlemskap'),
    yourCard: local('Oma jäsenkortti', 'Your member card', 'Ditt medlemskort'),
    example: (campus) =>
      local(
        campus + ' · Esimerkkikortti ei kelpaa kassalla.',
        'Sample card for ' + campus + '. This card is not valid at checkout.',
        'Exempelkort för ' + campus + '. Kortet är inte giltigt i kassan.',
      ),
    email: local('Esimerkkiviesti', 'Simulated email', 'Simulerat mejl'),
    recipient: local('Vastaanottaja', 'To', 'Till'),
    emailBody: local(
      'Hei Elin! Katso jäsenetusi avaamalla demolinkki. Sähköpostia ei lähetetä.',
      'Hi Elin! Open the demo link to view your benefits. No email will be sent.',
      'Hej Elin! Öppna demolänken för att se dina medlemsförmåner. Inget mejl skickas.',
    ),
    signedIn: local(
      'Olet kirjautunut demoon Elininä.',
      'Signed in to the demo as Elin.',
      'Du är inloggad som Elin i demon.',
    ),
    emailLink: local('Avaa demolinkki', 'Open demo link', 'Öppna demolänken'),
    rewards: local('Vuoden ostot ja bonus', 'Spending and rewards', 'Årets köp och bonus'),
    purchases: local(
      'Esimerkkejä bonusta kerryttävistä ostoista',
      'Sample purchases that earn rewards',
      'Exempel på köp som ger bonus',
    ),
    winter: local('Hiihtoloma', 'Winter break', 'Sportlov'),
    summer: local('Kesäkurssi', 'Summer course', 'Sommarkurs'),
    autumn: local('Syysloma', 'Autumn break', 'Höstlov'),
    total: local('Yhteensä', 'Total', 'Totalt'),
    rewardInfo: local(
      'Demon ostoksilla saat 50 euron lahjakortin. Kun vuoden ostot ovat 1 000 €, lahjakortin arvo nousee 100 euroon.',
      'These sample purchases earn a €50 gift card. Spend €1,000 this year to increase its value to €100.',
      'I demon ger årets köp ett presentkort på 50 €. Vid 1 000 € stiger värdet till 100 €.',
    ),
    booking: local('Oma varaus', 'Your booking', 'Din bokning'),
    room: local(
      'Kahden hengen huone aamiaisella kahdelle. Varaus on kuvitteellinen.',
      'Double room with breakfast for two. This is a fictional booking.',
      'Dubbelrum för två personer med frukost. Det här är en fiktiv bokning.',
    ),
    directions: local('Saapuminen', 'Getting here', 'Hitta hit'),
    meal: local('15 % alennusta yhdestä ateriasta', '15% off one meal', '15 % på en måltid'),
    mealSummary: local('Ateria yhdelle', 'Meal for one', 'Måltid för en'),
    restaurant: (name) => local('Ravintola ' + name, name + ' Restaurant', 'Restaurang ' + name),
    mealInfo: local(
      'Etu koskee yhtä ravintolakäyntiä varausta kohden vierailusi aikana.',
      'Valid for one restaurant visit per booking during your stay.',
      'Gäller ett restaurangbesök per bokning under din vistelse.',
    ),
    bike: local('Fatbike 3 tunniksi', '3-hour fatbike hire', 'Fatbike i 3 timmar'),
    bikePrice: local('Jäsenhinta 25 €', 'Member price €25', '25 € med medlemspris'),
    bikeInfo: local(
      'Nouda pyörä vuokraamosta. Normaalihinta on 30 €. Etu on voimassa, kun pyöriä on saatavilla.',
      'Collect your bike from the rental desk. The usual price is €30. Subject to availability.',
      'Hämta en cykel i uthyrningen. Ordinarie pris 30 €. Gäller i mån av tillgång.',
    ),
    padel: local('Padel kahdelle', 'Padel for two', 'Padel för två'),
    court: local('Kenttä puoleen hintaan', 'Half-price court hire', 'Halva priset på en bana'),
    equipment: local('Tunti välineineen', '1 hour with equipment', 'En timme med utrustning'),
    padelInfo: local(
      'Etu koskee yhden tunnin vuoroa vapaalla kentällä. Mailat ja pallot sisältyvät demohintaan.',
      'Valid for an hour on an available court. This demo offer includes rackets and balls.',
      'Gäller en timme på en ledig bana. Racketar och bollar ingår i det här exemplet.',
    ),
  }
}
