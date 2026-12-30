# Vierasoppaan puhelinharjoitus Pajulahdessa ja Kisakalliossa

Pidä kummallakin kampuksella oma harjoitus. Varaa ryhmää kohti 55 minuuttia ja testikutsun odottamiseen enintään 30 minuuttia. Vastaanotto auttaa kahta kuvitteellista vierasta. Markkinointi korjaa ja palauttaa oppaan tekstin yhdessä julkaisijan kanssa. Lopuksi tarkistatte, kenelle kysely näkyy ja mitä tuloksiin tallentuu.

| Kampus | Vieraat | Vastaanotto | Markkinointi ja julkaisija | Luo tämän päivän harjoituslista |
| --- | --- | --- | --- | --- |
| Pajulahti | [Vierasopas](https://pajulahti-guide-stg-1228.vercel.app/pajulahti) | [Vieraat](https://pajulahti-guide-stg-1228.vercel.app/admin/surveys) | [Sisältö](https://pajulahti-guide-stg-1228.vercel.app/admin) | `npm run pilot:roster -- pajulahti` |
| Kisakallio | [Vierasopas](https://kisakallio-guide-stg-1228.vercel.app/kisakallio) | [Vieraat](https://kisakallio-guide-stg-1228.vercel.app/admin/surveys) | [Sisältö](https://kisakallio-guide-stg-1228.vercel.app/admin) | `npm run pilot:roster -- kisakallio` |

Tarkista osoitteen alusta kampuksen nimi jokaisella laitteella. Nykyisessä harjoituksessa kummallakin kampuksella on vielä omat testitunnukset ja Klubi-jäsenet. [Yhteiseen Klubi-tietokantaan siirtymisen jälkeen](SHARED_KLUBI.md#phone-acceptance) käytä samaa jäsentä ja yhtä henkilökohtaista henkilökuntatunnusta molemmilla kampuksilla. Pidä majoitustiedot, vieraslistat ja ohjelmat kampuskohtaisina.

**Käyttäkää vain kouluttajan osoittamaa suojattua testiympäristöä.** Oikeat vieraslistat, asiakaspalautteet, sähköpostit ja asiakkaiden QR-koodit eivät kuulu harjoitukseen. Jos ympäristö tai vastaanottaja on epäselvä, keskeyttäkää ja tarkistakaa asia kouluttajalta.

## Kouluttajan valmistelut

- Varmista [ympäristön suojaus](STAGING.md), ajastetun testijonon toiminta ja se, että sähköpostiyhteys on pois käytöstä. Varaa erilliset selaimet muokkaajalle ja julkaisijalle sekä kaksi puhelinta vieraille. Varmista suojatun sivuston käyttöoikeus jokaisella laitteella.
- Järjestä [henkilökohtaiset testitunnukset](../postgres/README.md#staff-access) ja tunnistautumissovellus. Vastaanotto hoitaa vieraslistat ja henkilökohtaiset koodit. Markkinointi muokkaa sisältöä ja kampanjoita. Vain nimetty julkaisija saa julkaista ja vain erikseen valtuutettu vastuuhenkilö saa viedä vierastietoja tiedostoon. Vieraspuhelimilla ei saa olla ylläpitoistuntoa.
- Varmista, että vastaanotto näkee vierashaun, markkinointi ohjelmat ja kampanjat ja julkaisija julkaisuvalinnat. Jos oikeudet poikkeavat, keskeytä ja kirjaa havainto. Vain erikseen nimetty vastuuhenkilö saa ladata kampanjan arvosanat.
- Aja taulukon kampuskohtainen komento projektin juuressa harjoituspäivänä. Se luo tämän päivän vieraslistan Helsingin ajan mukaan ja tulostaa tiedoston polun. Se ei tuo tietoja palveluun. Luo jokaiselle ryhmälle oma tiedosto. Anna vain kyseisen ryhmän CSV vastaanotolle.
- Käytä julkaisemiseen yhtä ryhmää kerrallaan samalla kampuksella. Tarkista, ettei kampuksen oppaassa ole keskeneräisiä muutoksia. Kirjaa viimeksi julkaistun version numero. Sovi, kuka voi keskeyttää harjoituksen ja kuka palauttaa lähtötilanteen. Pilotin vastuuhenkilö johtaa häiriötilanteiden selvittämistä. Varmista, että vastaanotto tietää, miten hänet tavoittaa.
- Valmistele kuvitteellinen Klubi-jäsen, vain jäsenelle tarkoitettu etu ja A-ryhmälle oma kuponki. Käytä neutraaleja ryhmätunnuksia. Harjoituksessa ei käytetä oikeita etuja eikä tehdä ostoksia.

## 1. Markkinointi korjaa saapumisohjeen · 10 min

1. Avaa oman kampuksen ylläpidossa **Sivut ja kortit** (Pages and cards) ja valitse **Saapuminen**. Lisää suomenkieliseen johdantoon lause ”Harjoitusryhmä kokoontuu aulassa.” Tarkista englannin ja ruotsin tarkistusmerkinnät. Valitse **Tallenna luonnos** (Save draft) ja **Esikatsele** (Preview). Avaa esikatselussa **Saapuminen**.
2. Pyydä vastaanottoa päivittämään vieraspuhelimen näkymä. Lause näkyy esikatselussa. Vieraan versiossa alkuperäinen teksti pysyy ennallaan. Jos toinen muokkaaja on ehtinyt tallentaa, tarkista uusin sisältö yhdessä ennen uutta tallennusta.
3. Julkaisija avaa ajantasaisen luonnoksen, tarkistaa muutokset ja valitsee **Julkaise** (Publish). Päivitä puhelin ja etsi uusi lause.
4. Markkinointi päivittää sivun ja avaa **Versiohistorian** (History). Valitse alussa kirjatun version kohdalta **Palauta luonnokseksi** (Restore to draft). Tarkista, että vieraspuhelimessa näkyy yhä harjoituslause. Julkaisija lataa uusimman luonnoksen, esikatselee palautetun tekstin ja julkaisee sen. Varmista puhelimella, että lause poistui.

## 2. Vastaanotto auttaa kahta vierasta · 15 min

1. Valitse **Osallistujat ja kyselyt → Vieraat** (Guests and surveys → Guests). Avaa kouluttajan CSV ja valitse **Tarkista lista** (Check list). Tarkista kaksi tämän päivän vierasta, kaksi eri tapahtumakoodia ja osoitteiden pääte `@example.invalid`. Valitse **Tuo vieraat** (Import guests) vain, jos kaikki täsmää.
2. Markkinointi avaa **Ohjelmat** (Programmes). Käytä Ainon rivin koko tapahtumakoodia, jonka lopussa on `-A`. Kirjoita tapahtuman nimeksi ”Aulan ryhmä” ja ohjelmaan ”Tapaamme aulassa.” Tallenna luonnos. Julkaisija tarkistaa ohjelman kohdassa **Ohjelmat ja kupongit** ja julkaisee sen. Valitse **Uusi ohjelma** (New programme). Tee Eelin `-B`-koodille oma ohjelma ”Rannan ryhmä” ja ohje ”Tapaamme rannassa.”
3. Tarkista molemmilla puhelimilla julkinen opas ja saapumisohje suomeksi, englanniksi ja ruotsiksi. Tarkista, että pilotin valikossa ei ole kampuskarttaa eikä vanha karttaosoite avaa karttaa. Kummankaan harjoitusryhmän yksityinen ohjelma ei saa näkyä.
4. Vastaanotto hakee vieraan koko sähköpostiosoitteella ja valitsee **Näytä koodi** (Show code). Anna kullekin harjoitusvieraalle vain hänen omat tietonsa. Valitse puhelimella **Oma kurssi tai leiri** (My course or camp). Käytä vieraan sähköpostiosoitetta ja henkilökohtaista koodia. Tapahtumakoodi yhdistää ryhmän ohjelmaan.
5. Valitse **Näytä ohjelmani** (Show my programme). Aino näkee vain aulan ja Eeli vain rannan ohjeen. Kirjaudu ulos ja päivitä sivu. Yksityisen ohjelman pitää poistua. Kirjaudu uudelleen seuraavaa tehtävää varten. Jos toisen vieraan tietoja näkyy, keskeytä heti ja ilmoita asiasta vastuuhenkilölle.

## 3. Vieraat kokeilevat ohjelmaa, etuja ja Klubia · 10 min

1. Julkaisija piilottaa Ainon ohjelman muokkauksen ajaksi. Markkinointi lisää ohjelmaan valittavan aktiviteetin. Julkaisija tarkistaa ja julkaisee ohjelman uudelleen. Aino valitsee sen puhelimellaan ja tarkistaa valinnan sivun päivityksen jälkeen. Eelillä ei saa näkyä Ainon valintaa eikä A-ryhmän kuponkia.
2. Vahvistakaa harjoituskupongin käyttö yhdessä kuvitteellisella kassalla. Tarkistakaa käyttöaika ja varmistakaa, ettei samasta käytöstä synny toista kuittia. Kirjautukaa ulos.
3. Tarkista jäsenetu ennen Klubi-kirjautumista, kirjautumisen jälkeen ja uloskirjautumisen jälkeen. Etu saa näkyä vain jäsenelle. Jos käytössä on yhteinen puhelin, varmista, ettei seuraava vieras näe edellisen vieraan tietoja.

## 4. Markkinointi tarkistaa palautteen · 10 min

1. Valitse **Uusi kutsu** (New invitation). Rajaa tapahtumaksi Ainon koko koodi. Valitse **Yhteinen päivä** (Fixed date), tämä päivä ja jo ohitettu kellonaika Helsingin ajassa.
2. Varmista **Paikallinen testi** (Local test). Valitse **Esikatsele kutsua** (Preview invitation). Jatka vain, jos vastaanottajia on täsmälleen yksi ja rajaus vastaa A-ryhmän koodia. Valitse **Ajasta testi** (Schedule test). Jos tarjolla on sähköpostilähetys, keskeytä.
3. Avaa **Lähtevät** (Outbox). Kun tilana on **Testi valmis** (Test ready), vastaanotto hakee vieraan koko sähköpostiosoitteella ja valitsee **Hae testikutsu** ja **Avaa kutsu** (Open invitation). Testijono käsitellään puolen tunnin välein tasalta ja puolelta. Jos kutsu puuttuu seuraavan käsittelyn jälkeen, päivitä näkymä ja tarkista rajaukset sekä ajastus kouluttajan kanssa. Älä tee toista kutsua.
4. Avaa testikysely kouluttajan valvomassa vierasnäkymässä. Varmista, ettei kyselyssä ole avointa tekstikenttää. Jos kenttä näkyy, jätä se tyhjäksi ja kirjaa virhe. Anna kokonaisarvioksi 5 ja suositteluarvioksi 9. Valitse **Lähetä vastaus** (Submit feedback). Avaa sama kysely uudelleen ja varmista, ettei uutta vastausta voi lähettää.
5. Markkinointi avaa **Tulokset** (Results) ja valitsee A-ryhmän kampanjan. Tarkista, että yhteen kutsuun on tullut yksi vastaus ja että arviot ovat oikein. Eelille ei kuulu kutsua. Yhden harjoitusvastauksen perusteella ei arvioida asiakastyytyväisyyttä.
6. Tarkista, että vastaanotto ja markkinointi eivät voi viedä arvosanoja tiedostoon. Valtuutettu vastuuhenkilö tarkistaa erillisellä tunnuksella, että vienti sisältää vain valitun kampanjan numeroarviot 5 ja 9 ilman yhteystietoja tai koodeja. Kirjaa mahdolliset poikkeamat.

## 5. Päätös ja palautus · 10 min

Kirjaa havainnot organisaation omaan suojattuun seurantaan. Jätä henkilötiedot, kuvat näytöltä, henkilökohtaiset koodit ja kyselylinkit pois. Käytä jokaiselle tehtävälle arviota **onnistui itsenäisesti**, **onnistui tuella** tai **keskeytettiin**.

| Tehtävä | Havainto | Korjauksesta vastaava rooli | Uusintapäivä |
| --- | --- | --- | --- |
| Luonnos, julkaisu ja palautus | | | |
| Opas ja saapumisohjeet kolmella kielellä kahdella puhelimella | | | |
| Vieraslista, omat ohjelmat ja uloskirjautuminen | | | |
| Aktiviteetti, jäsenetu ja kupongin kertakäyttö | | | |
| Julkaisu- ja vientioikeudet eri tehtävissä | | | |
| Yksi testikutsu, yksi vastaus ja oikea raportti | | | |

Kouluttaja tarkistaa alkuperäisen oppaan, sulkee testi-istunnot ja poistaa testitunnukset käytöstä. Käsittele harjoitustiedot sovitun säilytyskäytännön mukaan. Toista tukea vaatineet kohdat. Jos opas ei toimi, vastaanotto käyttää etukäteen tarkistettuja saapumisohjeita ja auttaa vierasta henkilökohtaisesti.

## Pajulahden asiakaspilotti

Harjoitus ei anna julkaisulupaa. Tarkista [etenemissuunnitelma](../FUTURE_PLANS.md#pajulahti-launch-progress), [tietosuojapäätökset](SECURITY.md) ja [palautusvalmius](RECOVERY.md). Sovi pilotin ajankohta, päivystys ja keskeytysmenettely. Vastuuhenkilö hyväksyy käynnistyksen vasta, kun henkilöstö osaa tehtävät itsenäisesti ja kriittiset havainnot on korjattu.

Pajulahden pilottiin kuuluu koko sovellus ilman kampuskarttaa. Kartta kehitetään erillisessä projektissa. Testaa lopullinen osoite ja QR-koodi puhelimilla ennen painatusta. Asiakastietojen tuonti ja sähköposti vaativat omat päätöksensä. Keskeytä pilotti tietovuodon tai virheellisten kriittisten ohjeiden vuoksi. Käy palaute, avun tarve, kustannukset ja palautusajat läpi ennen päätöstä Kisakallion käyttöönotosta.
