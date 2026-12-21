import Link from "next/link";

export const metadata = { title: "Privacy · Oppassen in de Boefjeswijk" };

export default function Privacy() {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-6 pb-28">
      <Link href="/" className="text-sm underline">‹ Terug</Link>
      <h1 className="text-2xl font-bold">Privacy in gewone taal</h1>
      <div className="card space-y-3 text-[15px]">
        <p><strong>Wie zijn wij?</strong> Een buurtinitiatief zonder winstoogmerk. Een buurtgenoot beheert de app. Er zijn geen advertenties, geen trackers en geen analytics van andere bedrijven.</p>
        <p><strong>Wat bewaren we?</strong> Je voornaam, achternaam, geboortedatum, straat, huisnummer, telefoon, e-mail, je rol, je beschikbaarheid, je verzoeken en afspraken, en welke meldingen we je stuurden.</p>
        <p><strong>Wie ziet wat?</strong> Andere leden zien alleen je voornaam, leeftijd en straat (en als oppas: ervaring en tarief). Je achternaam, telefoon en e-mail zijn pas zichtbaar voor iemand met wie je een <em>bevestigde</em> afspraak hebt. Je huisnummer gaat alleen naar de oppas van een bevestigde afspraak. Dit is in de database zelf afgedwongen, niet alleen in de app. Zelfs de beheerder ziet je nummer en adres niet.</p>
        <p><strong>Tieners (12–17).</strong> Een ouder/verzorger moet het account goedkeuren, stelt eindtijden in en krijgt een kopie van uitnodigingen en bevestigingen. Andere leden zien geen achternaam.</p>
        <p><strong>Feedback en meldingen.</strong> Of een ouder een oppas &quot;weer zou vragen&quot; en meldingen via de meldknop zijn alleen zichtbaar voor de beheerder.</p>
        <p><strong>Waar staat het?</strong> In een database in de EU (Supabase, regio Frankfurt of vergelijkbaar). E-mail gaat via Resend, sms via een Europese sms-dienst; die krijgen alleen je e-mailadres of nummer en de tekst van het bericht.</p>
        <p><strong>Jouw rechten.</strong> Bij Profiel kun je al je gegevens downloaden en je account verwijderen. Dan is alles weg, behalve wat we wettelijk moeten bewaren (niets, in deze app). Vragen? Stuur de beheerder een bericht via de meldknop.</p>
      </div>
    </div>
  );
}
