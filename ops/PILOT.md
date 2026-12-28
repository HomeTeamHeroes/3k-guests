# Pajulahden vierasoppaan henkilöstöharjoitus

Varaa harjoitukseen 45 minuuttia ja testikutsun odottamiseen enintään 15 minuuttia. Vastaanotto auttaa kahta kuvitteellista vierasta. Markkinointi korjaa ja palauttaa oppaan tekstin. Lopuksi tarkistatte yhdessä, kenelle kysely näkyy ja mitä tuloksiin tallentuu.

**Käyttäkää vain kouluttajan osoittamaa suojattua testiympäristöä.** Oikeat vieraslistat, asiakaspalautteet, sähköpostit ja asiakkaiden QR-koodit eivät kuulu harjoitukseen. Jos ympäristö tai vastaanottaja on epäselvä, keskeyttäkää ja tarkistakaa asia kouluttajalta.

## Kouluttajan valmistelut

- Varmista [ympäristön suojaus](STAGING.md), ajastetun testijonon toiminta ja se, että sähköpostiyhteys on pois käytöstä. Varaa erilliset selaimet muokkaajalle ja julkaisijalle sekä kaksi puhelinta vieraille. Varmista suojatun sivuston käyttöoikeus jokaisella laitteella.
- Järjestä [henkilökohtaiset testitunnukset](../postgres/README.md#staff-access) ja tunnistautumissovellus. Muokkaaja saa tallentaa luonnoksia. Julkaisija saa julkaista. Vastaanotto tarvitsee erikseen oikeuden osallistujatietoihin ja kyselyihin. Vieraspuhelimilla ei saa olla ylläpitoistuntoa.
- Aja projektin juuressa `npm run pilot:roster` harjoituspäivänä. Komento luo tämän päivän vieraslistan Helsingin ajan mukaan ja tulostaa tiedoston polun. Se ei tuo tietoja palveluun. Luo jokaiselle ryhmälle oma tiedosto. Anna vain kyseisen ryhmän CSV vastaanotolle.
- Käytä julkaisemiseen yhtä ryhmää kerrallaan. Tarkista, ettei Pajulahden oppaassa ole keskeneräisiä muutoksia. Kirjaa viimeksi julkaistun version numero. Sovi, kuka voi keskeyttää harjoituksen ja kuka palauttaa lähtötilanteen.

## 1. Markkinointi korjaa saapumisohjeen · 10 min

1. Avaa ylläpidossa **Pajulahti → Sivut ja kortit** (Pages and cards) ja valitse **Saapuminen**. Lisää suomenkieliseen johdantoon lause ”Harjoitusryhmä kokoontuu aulassa.” Valitse **Tallenna luonnos** (Save draft) ja **Esikatsele** (Preview).
2. Pyydä vastaanottoa päivittämään vieraspuhelimen näkymä. Lause näkyy esikatselussa. Vieraan versiossa alkuperäinen teksti pysyy ennallaan. Jos toinen muokkaaja on ehtinyt tallentaa, tarkista uusin sisältö yhdessä ennen uutta tallennusta.
3. Julkaisija avaa ajantasaisen luonnoksen, tarkistaa muutokset ja valitsee **Julkaise** (Publish). Päivitä puhelin ja etsi uusi lause.
4. Avaa **Versiohistoria** (History). Valitse alussa kirjatun version kohdalta **Palauta luonnokseksi** (Restore to draft). Tarkista, että puhelimessa näkyy yhä harjoituslause. Esikatsele palautettu teksti ja julkaise se. Varmista puhelimella, että lause poistui.

## 2. Vastaanotto auttaa kahta vierasta · 15 min

1. Valitse **Osallistujat ja kyselyt → Vieraat** (Guests and surveys → Guests). Avaa kouluttajan CSV ja valitse **Tarkista lista** (Check list). Tarkista kaksi tämän päivän vierasta, kaksi eri tapahtumakoodia ja osoitteiden pääte `@example.invalid`. Valitse **Tuo vieraat** (Import guests) vain, jos kaikki täsmää.
2. Avaa **Ohjelmat** (Programmes). Käytä Ainon rivin koko tapahtumakoodia, jonka lopussa on `-A`. Kirjoita tapahtuman nimeksi ”Aulan ryhmä” ja ohjelmaan ”Tapaamme aulassa.” Ota näkyvyys osallistujille käyttöön ja tallenna. Valitse **Uusi ohjelma** (New programme). Tee Eelin `-B`-koodille oma ohjelma ”Rannan ryhmä” ja ohje ”Tapaamme rannassa.”
3. Tarkista molemmilla puhelimilla julkinen opas, saapumisohje ja kartta suomeksi, englanniksi ja ruotsiksi. Kummankaan harjoitusryhmän yksityinen ohjelma ei saa näkyä.
4. Valitse ylläpidossa **Näytä koodi** (Show code). Anna kullekin harjoitusvieraalle vain hänen omat tietonsa. Valitse puhelimella **Oma kurssi tai leiri** (My course or camp). Käytä vieraan sähköpostiosoitetta ja henkilökohtaista koodia. Tapahtumakoodi yhdistää ryhmän ohjelmaan.
5. Valitse **Näytä ohjelmani** (Show my programme). Aino näkee vain aulan ja Eeli vain rannan ohjeen. Kirjaudu ulos ja päivitä sivu. Yksityisen ohjelman pitää poistua. Jos toisen vieraan tietoja näkyy, keskeytä heti ja ilmoita asiasta vastuuhenkilölle.

## 3. Vastaanotto ja markkinointi tarkistavat palautteen · 10 min

1. Valitse **Uusi kutsu** (New invitation). Rajaa tapahtumaksi Ainon koko koodi. Valitse **Yhteinen päivä** (Fixed date), tämä päivä ja jo ohitettu kellonaika Helsingin ajassa.
2. Varmista **Paikallinen testi** (Local test). Valitse **Esikatsele kutsua** (Preview invitation). Jatka vain, jos vastaanottajia on täsmälleen yksi ja näytteessä on Aino. Valitse **Ajasta testi** (Schedule test). Jos tarjolla on sähköpostilähetys, keskeytä.
3. Avaa **Lähtevät** (Outbox). Kun tilana on **Testi valmis** (Test ready), valitse **Avaa kutsu** (Open invitation). Testijono käsitellään 15 minuutin välein. Jos kutsu puuttuu seuraavan käsittelyn jälkeen, päivitä näkymä ja tarkista rajaukset sekä ajastus kouluttajan kanssa. Älä tee toista kutsua.
4. Avaa testikysely kouluttajan valvomassa vierasnäkymässä. Anna kokonaisarvioksi 5 ja suositteluarvioksi 9. Valitse **Lähetä vastaus** (Submit feedback). Avaa sama kysely uudelleen ja varmista, ettei uutta vastausta voi lähettää.
5. Avaa **Tulokset** (Results) ja rajaa näkymä harjoituksen A-tapahtumaan. Tarkista, että yhteen kutsuun on tullut yksi vastaus ja että arviot ovat oikein. Eelille ei kuulu kutsua. Yhden harjoitusvastauksen perusteella ei arvioida asiakastyytyväisyyttä.

## 4. Päätös ja palautus · 10 min

Kirjaa havainnot organisaation omaan suojattuun seurantaan. Jätä henkilötiedot, kuvat näytöltä, henkilökohtaiset koodit ja kyselylinkit pois. Käytä jokaiselle tehtävälle arviota **onnistui itsenäisesti**, **onnistui tuella** tai **keskeytettiin**.

| Tehtävä | Havainto | Korjauksesta vastaava rooli | Uusintapäivä |
| --- | --- | --- | --- |
| Luonnos, julkaisu ja palautus | | | |
| Opas ja kartta kolmella kielellä kahdella puhelimella | | | |
| Vieraslista, omat ohjelmat ja uloskirjautuminen | | | |
| Yksi testikutsu, yksi vastaus ja oikea raportti | | | |

Kouluttaja tarkistaa alkuperäisen oppaan, sulkee testi-istunnot ja poistaa testitunnukset käytöstä. Käsittele harjoitustiedot sovitun säilytyskäytännön mukaan. Toista tukea vaatineet kohdat. Jos opas ei toimi, vastaanotto käyttää etukäteen tarkistettuja saapumisohjeita ja auttaa vierasta henkilökohtaisesti.

## Pajulahden asiakaspilotti

Harjoitus ei anna julkaisulupaa. Tarkista [etenemissuunnitelma](../FUTURE_PLANS.md#pajulahti-launch-progress), [tietosuojapäätökset](SECURITY.md) ja [palautusvalmius](RECOVERY.md). Sovi pilotin ajankohta, päivystys ja keskeytysmenettely. Vastuuhenkilö hyväksyy käynnistyksen vasta, kun henkilöstö osaa tehtävät itsenäisesti ja kriittiset havainnot on korjattu.

Aloita hyväksynnän jälkeen julkisesta oppaasta. Testaa lopullinen osoite ja QR-koodi puhelimilla ennen painatusta. Asiakastietojen tuonti ja sähköposti vaativat omat päätöksensä. Keskeytä pilotti tietovuodon tai virheellisten kriittisten ohjeiden vuoksi. Käy palaute, avun tarve, kustannukset ja palautusajat läpi ennen päätöstä Kisakallion käyttöönotosta.
