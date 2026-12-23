// "Wat is nieuw" onder Profiel, zoals de release notes in de App Store. Nieuwste bovenaan.
// Voeg bij elke vernieuwing hier een regel toe. roles leeg = voor iedereen.
export type NewsRole = "ouder" | "oppas" | "meekijker" | "beheer";
export interface Release { version: string; date: string; items: { text: string; roles?: NewsRole[] }[] }

export const RELEASES: Release[] = [
  {
    version: "1.5", date: "2026-12-23", items: [
      { text: "Vraag eerst je vaste oppas. Kan die niet, dan vraagt de app vanzelf de rest.", roles: ["ouder"] },
      { text: "Oppasbriefje: zet bedtijden, eten en noodnummers er één keer in. Je oppas leest het bij de afspraak.", roles: ["ouder"] },
      { text: "Op Start zie je welke oppassers zelf een vrij moment hebben doorgegeven.", roles: ["ouder"] },
      { text: "Een avond vrij? Geef het door op Start, dan zien ouders dat je kunt.", roles: ["oppas"] },
      { text: "Tariefhulp: zie wat gebruikelijk is voor jouw leeftijd, het aantal kinderen en de taken. Ook of de kinderen al slapen telt mee.", roles: ["oppas"] },
      { text: "Tariefhulp bij je aanvraag: een richtbedrag voor jouw aantal kinderen en wat de oppas doet, zoals eten geven of verschonen.", roles: ["ouder"] },
      { text: "Heeft een ouder een oppasbriefje gemaakt, dan lees je dat bij je afspraak.", roles: ["oppas"] },
      { text: "Vragen drie of meer gezinnen je vaker, dan staat dat op je profiel. Uitzetten kan bij Profiel.", roles: ["oppas"] },
      { text: "Geeft je kind zelf een vrij moment door, dan krijg je daar bericht van.", roles: ["meekijker"] },
      { text: "Bij Sms en instellingen zie je wanneer de automatische ronde voor het laatst draaide.", roles: ["beheer"] },
    ],
  },
  {
    version: "1.4", date: "2026-12-23", items: [
      { text: "Oppassen kan nu vanaf 13 jaar. Onder de 16 adviseren we tot 22.00 uur. De oppas en de ouder kiezen zelf de eindtijd, ook per oppasdienst." },
      { text: "Zet je account een week of een maand op pauze. Daarna doe je vanzelf weer mee." },
      { text: "Zet een bevestigde afspraak in je agenda: Apple, Google, Outlook of als .ics-bestand." },
      { text: "Op de startpagina staat nu uitleg voor jouw rol: hoe het werkt, veiligheid en veelgestelde vragen." },
      { text: "Nieuwe rol bij aanmelden: ouder van een oppasser. Je kijkt mee met je kind zonder zelf oppas te zoeken.", roles: ["ouder", "meekijker"] },
      { text: "Je krijgt een melding en een mail bij elke nieuwe aanmelding.", roles: ["beheer"] },
    ],
  },
  {
    version: "1.3", date: "2026-12-22", items: [
      { text: "Iedereen in de buurt kan zelf een account aanmaken, zonder uitnodiging." },
      { text: "Knoppen zijn duidelijker en je ziet meteen of iets is opgeslagen." },
      { text: "Inloggen met Google werkt nu ook in de app op je iPhone-beginscherm." },
      { text: "Je betaalverzoek via bunq.me wordt goed opgeslagen.", roles: ["beheer"] },
    ],
  },
  {
    version: "1.2", date: "2026-12-21", items: [
      { text: "Chat met de oppas of ouder van je afspraak. De chat verdwijnt 12 uur na het oppassen." },
      { text: "Spoedoproep: geen oppas gevonden? Dan gaat je vraag ook naar oppassers buiten hun rooster.", roles: ["ouder"] },
      { text: "Spoedoproepen kunnen je ook buiten je rooster bereiken, altijd met een rustige toon.", roles: ["oppas"] },
      { text: "Je kunt een verzoek achteraf aanpassen en aangeven wat de oppas doet, zoals naar bed brengen.", roles: ["ouder"] },
      { text: "Bij elk verzoek zie je wat de ouder van je vraagt, zoals voorlezen of naar bed brengen.", roles: ["oppas"] },
      { text: "Vanaf 16 jaar kun je je zelf aanmelden als oppas." },
    ],
  },
];
