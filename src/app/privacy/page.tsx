import { Page } from "@/components/ui";

export const metadata = { title: "Privacy · Oppassen in de Bouvy Wijk" };

export default function Privacy() {
  return (
    <Page title="Privacy in gewone taal" back="/">
      <div className="card space-y-3 text-[15px]">
        <p><strong>Wie zijn wij?</strong> Een buurtinitiatief. Een buurtgenoot heeft de app in eigen tijd gemaakt en beheert hem. Er zijn geen advertenties, geen trackers en geen analytics van andere bedrijven.</p>
        <p><strong>Wie kan meedoen?</strong> Iedereen kan zelf een account aanmaken. Oppas vragen kan alleen als je in de wijk woont (we controleren je postcode). Oppassen mag ook als je erbuiten woont. Ben je jonger dan 16, dan meld je je aan via een uitnodiging van je ouder/verzorger. De beheerder kan een account pauzeren als iemand zich niet aan de huisregels houdt.</p>
        <p><strong>Wat bewaren we?</strong> Je voornaam, achternaam, geboortedatum, straat, huisnummer, telefoon, e-mail, je rol, je beschikbaarheid, je verzoeken en afspraken, en welke meldingen we je stuurden.</p>
        <p><strong>Wie ziet wat?</strong> Andere leden zien alleen je voornaam, leeftijd en straat (en als oppas: ervaring en tarief). Je achternaam, telefoon en e-mail zijn pas zichtbaar voor iemand met wie je een <em>bevestigde</em> afspraak hebt. Je huisnummer gaat alleen naar de oppas van een bevestigde afspraak. Dit is in de database zelf afgedwongen, niet alleen in de app. Zelfs de beheerder ziet je nummer en adres niet.</p>
        <p><strong>Tieners.</strong> Van 13 tot 16 moet een ouder/verzorger het account goedkeuren en stelt die eindtijden in. Vanaf 16 maak en beheer je je account zelf; een ouder kan meekijken als je je via diens uitnodiging aanmeldt. Tot 18 zien andere leden geen achternaam, is je foto pas zichtbaar na een bevestigde afspraak en krijg je &apos;s nachts geen meldingen.</p>
        <p><strong>Feedback, meldingen en statistieken.</strong> Of een ouder een oppas &quot;weer zou vragen&quot; en meldingen via de meldknop zijn alleen zichtbaar voor de beheerder. De beheerder ziet ook per oppas een overzicht van het gebruik: hoe vaak je gevraagd bent, ja of nee zei, hoe snel je reageerde, hoeveel afspraken je had en hoe vaak je afzegde. Dat gebruikt de beheerder om de app goed te laten lopen en om zelf een passende oppas te vragen. Anderen zien dit niet.</p>
        <p><strong>Bijdrage voor de app.</strong> Staat een afspraak, dan rondt de ouder die af met een kleine bijdrage aan de kosten van de app en het werk dat erin zit. Pas daarna zien ouder en oppas elkaars telefoonnummer en adres. Je betaalt via bunq.me, buiten de app. In de omschrijving staan je voornaam en een code van 5 cijfers, zodat de beheerder de betaling kan terugvinden. De app bewaart alleen die code, het bedrag, wanneer je afrondde en of de beheerder de betaling heeft afgevinkt. Een spoedoproep (een bericht aan oppassers buiten hun rooster) werkt op dezelfde manier. Een vrijwillige donatie loopt ook via bunq.me.</p>
        <p><strong>Vaste oppassers.</strong> Vraagt een ouder opnieuw een oppas, dan kan de app het verzoek eerst sturen aan oppassers die al bij dat gezin waren. Zei de ouder na de laatste keer &quot;liever niet&quot;, dan telt die oppas daarbij niet mee. De oppas krijgt dat antwoord niet te zien.</p>
        <p><strong>Vaker gevraagd.</strong> Op het profiel van een oppas kan staan hoeveel gezinnen die oppas vaker vroegen. Dat is een aantal zonder namen, pas vanaf drie gezinnen. De oppas kan het bij Profiel uitzetten.</p>
        <p><strong>Vrije momenten.</strong> Geeft een oppas zelf een vrij moment door, dan zien ouders in de app dat moment met het openbare profiel. Het verdwijnt als het moment voorbij is of als er een afspraak staat. De ouder van een tiener krijgt er bericht van.</p>
        <p><strong>Oppasbriefje.</strong> Een ouder kan een briefje maken met bijvoorbeeld bedtijden en noodnummers. Alleen de ouders van dat huishouden zien het, en de oppas van een afgeronde afspraak tot 12 uur na het oppassen. De beheerder ziet het niet in de app. Gezondheidsinformatie is vrijwillig, vraagt toestemming en wissen we een jaar na de laatste wijziging. Je kunt het briefje altijd leegmaken; dan is het weg.</p>
        <p><strong>Chat.</strong> Na het afronden kunnen ouder en oppas in de app met elkaar chatten. Bij een tiener leest de gekoppelde ouder mee. De berichten worden 12 uur na het oppassen automatisch gewist. De beheerder kan ze niet lezen.</p>
        <p><strong>Uren en betalen.</strong> Na het oppassen kunnen jullie de uren doorgeven en bevestigen. Het bedrag en (als je dat invult) je IBAN of betaallink ziet alleen degene met wie je een bevestigde afspraak hebt, en bij een tiener ook diens ouder. Betalen doe je onderling; het geld gaat nooit via de app.</p>
        <p><strong>Ouders van tieners.</strong> Een gekoppelde ouder krijgt een kopie van elk bericht dat de tiener van de app krijgt en ziet welke verzoeken de tiener kreeg en wat de tiener antwoordde.</p>
        <p><strong>Waar staat het?</strong> In een database in de EU (Supabase, regio Frankfurt of vergelijkbaar). E-mail gaat via Resend, sms via een Europese sms-dienst; die krijgen alleen je e-mailadres of nummer en de tekst van het bericht.</p>
        <p><strong>Jouw rechten.</strong> Bij Profiel kun je al je gegevens downloaden en je account verwijderen. Dan is alles weg, behalve wat we wettelijk moeten bewaren (niets, in deze app). Vragen? Stuur de beheerder een bericht via de meldknop.</p>
      </div>
    </Page>
  );
}
