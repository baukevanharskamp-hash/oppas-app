import { Page } from "@/components/ui";

export const metadata = { title: "Privacy · Oppassen in de Bouvy Wijk" };

export default function Privacy() {
  return (
    <Page title="Privacy in gewone taal" back="/">
      <div className="card space-y-3 text-[15px]">
        <p><strong>Wie zijn wij?</strong> Een buurtinitiatief zonder winstoogmerk. Een buurtgenoot beheert de app. Er zijn geen advertenties, geen trackers en geen analytics van andere bedrijven.</p>
        <p><strong>Wat bewaren we?</strong> Je voornaam, achternaam, geboortedatum, straat, huisnummer, telefoon, e-mail, je rol, je beschikbaarheid, je verzoeken en afspraken, en welke meldingen we je stuurden.</p>
        <p><strong>Wie ziet wat?</strong> Andere leden zien alleen je voornaam, leeftijd en straat (en als oppas: ervaring en tarief). Je achternaam, telefoon en e-mail zijn pas zichtbaar voor iemand met wie je een <em>bevestigde</em> afspraak hebt. Je huisnummer gaat alleen naar de oppas van een bevestigde afspraak. Dit is in de database zelf afgedwongen, niet alleen in de app. Zelfs de beheerder ziet je nummer en adres niet.</p>
        <p><strong>Tieners (12–17).</strong> Een ouder/verzorger moet het account goedkeuren en stelt eindtijden in. Andere leden zien geen achternaam.</p>
        <p><strong>Feedback, meldingen en statistieken.</strong> Of een ouder een oppas &quot;weer zou vragen&quot; en meldingen via de meldknop zijn alleen zichtbaar voor de beheerder. De beheerder ziet ook per oppas een overzicht van het gebruik: hoe vaak je gevraagd bent, ja of nee zei, hoe snel je reageerde, hoeveel afspraken je had en hoe vaak je afzegde. Dat gebruikt de beheerder om de app goed te laten lopen en om zelf een passende oppas te vragen. Anderen zien dit niet.</p>
        <p><strong>Bijdrage voor de app.</strong> Is er een oppas gevonden en staat de afspraak, dan rondt de ouder die af met een kleine bijdrage voor de onkosten van de app, zonder winstoogmerk. Pas daarna zien ouder en oppas elkaars telefoonnummer en adres. Je betaalt via iDEAL bij Mollie; de app ontvangt alleen of de betaling gelukt is, het bedrag en een betaal-id, nooit je rekeningnummer. Een vrijwillige donatie loopt via bunq.me, buiten de app.</p>
        <p><strong>Uren en betalen.</strong> Na het oppassen kunnen jullie de uren doorgeven en bevestigen. Het bedrag en (als je dat invult) je IBAN of betaallink ziet alleen degene met wie je een bevestigde afspraak hebt, en bij een tiener ook diens ouder. Betalen doe je onderling; het geld gaat nooit via de app.</p>
        <p><strong>Ouders van tieners.</strong> De gekoppelde ouder krijgt een kopie van elk bericht dat de tiener van de app krijgt en ziet welke verzoeken de tiener kreeg en wat de tiener antwoordde.</p>
        <p><strong>Waar staat het?</strong> In een database in de EU (Supabase, regio Frankfurt of vergelijkbaar). E-mail gaat via Resend, sms via een Europese sms-dienst; die krijgen alleen je e-mailadres of nummer en de tekst van het bericht.</p>
        <p><strong>Jouw rechten.</strong> Bij Profiel kun je al je gegevens downloaden en je account verwijderen. Dan is alles weg, behalve wat we wettelijk moeten bewaren (niets, in deze app). Vragen? Stuur de beheerder een bericht via de meldknop.</p>
      </div>
    </Page>
  );
}
