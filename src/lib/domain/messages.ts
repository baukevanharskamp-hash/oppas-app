// Teksten van meldingen. Kort, met een directe link en een link naar de instellingen.
import { formatDate, formatSlot } from "./time";

export const euro = (n: number, cents = true) =>
  Number(n).toLocaleString("nl-NL", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 });

export interface Message { kind: string; title: string; body: string; url: string }

interface Req { id: string; start_date: string; start_time: string; end_time: string; kind: string; parent_first_name?: string; children_count?: number; fee_eur?: number | string }

const when = (r: Req, date?: string) =>
  `${formatDate(date ?? r.start_date)} ${formatSlot(r.start_time, r.end_time)}${r.kind === "wekelijks" && !date ? " (elke week)" : ""}`;

export const msg = {
  nieuwVerzoek: (r: Req, fit: number, total: number): Message => ({
    kind: "nieuw_verzoek",
    title: "Oppas gezocht in de buurt",
    body: `${r.parent_first_name ?? "Een buur"} zoekt een oppas op ${when(r)}` +
      (total > 1 ? `. Je kunt op ${fit} van de ${total} datums.` : ".") + " Kun jij?",
    url: `/verzoek/${r.id}`,
  }),
  gekozen: (r: Req, n: number): Message => ({
    kind: "gekozen",
    title: "Je bent gekozen als oppas",
    body: `${r.parent_first_name ?? "De ouder"} wil graag dat jij oppast op ${when(r)}${n > 1 ? ` (${n} datums)` : ""}. Bevestig je het?`,
    url: `/verzoek/${r.id}`,
  }),
  gekozenKopie: (r: Req, child: string): Message => ({
    kind: "kopie_gekozen",
    title: `${child} is gevraagd om op te passen`,
    body: `${r.parent_first_name ?? "Een ouder"} vraagt ${child} om op te passen op ${when(r)}. Je kunt meekijken of namens ${child} afzeggen.`,
    url: `/verzoek/${r.id}`,
  }),
  bevestigd: (r: Req, sitter: string): Message => ({
    kind: "bevestigd",
    title: "Oppas gevonden",
    body: Number(r.fee_eur) > 0
      ? `${sitter} past op ${when(r)}. Rond de afspraak af bij Afspraken met een bijdrage van €${euro(Number(r.fee_eur))} voor de app. Daarna zien jullie elkaars nummer.`
      : `${sitter} past op ${when(r)}. Jullie kunnen nu elkaars nummer zien.`,
    url: `/afspraken`,
  }),
  bevestigdKopie: (r: Req, child: string): Message => ({
    kind: "kopie_bevestigd",
    title: `${child} heeft een oppasafspraak`,
    body: `${child} past op bij ${r.parent_first_name ?? "een buur"} op ${when(r)}. Contactgegevens staan bij Afspraken.`,
    url: `/afspraken`,
  }),
  /** Algemene kopie aan de gekoppelde ouder van een tiener. */
  kopie: (m: Message, child: string): Message => ({
    kind: `kopie_${m.kind}`,
    title: `${child}: ${m.title}`,
    body: `Kopie van een bericht aan ${child}. ${m.body}`,
    url: m.url,
  }),
  ouderAfgezegd: (r: Req, guardian: string): Message => ({
    kind: "ouder_afgezegd",
    title: "Dit verzoek gaat niet door voor jou",
    body: `${guardian} heeft voor jou afgezegd voor het verzoek van ${r.parent_first_name ?? "je buur"} op ${when(r)}.`,
    url: `/verzoek/${r.id}`,
  }),
  alIngevuld: (r: Req): Message => ({
    kind: "al_ingevuld",
    title: "Dit verzoek is al ingevuld",
    body: `Het oppasverzoek van ${r.parent_first_name ?? "je buur"} op ${when(r)} is al ingevuld. Bedankt voor je reactie!`,
    url: `/verzoek/${r.id}`,
  }),
  voorstelAfgewezen: (r: Req, sitter: string): Message => ({
    kind: "voorstel_afgewezen",
    title: `${sitter} kan toch niet`,
    body: `${sitter} kan toch niet op ${when(r)}. Kies iemand anders uit de reacties.`,
    url: `/verzoek/${r.id}`,
  }),
  verzoekGewijzigd: (r: Req, fit: number, total: number): Message => ({
    kind: "verzoek_gewijzigd",
    title: "Oppasverzoek aangepast",
    body: `${r.parent_first_name ?? "Een buur"} heeft de tijd aangepast: ${when(r)}` +
      (total > 1 ? `. Je kunt op ${fit} van de ${total} datums.` : ".") + " Kun je nog steeds? Reageer dan opnieuw.",
    url: `/verzoek/${r.id}`,
  }),
  verzoekAangepast: (r: Req): Message => ({
    kind: "verzoek_aangepast",
    title: "Oppasverzoek aangepast",
    body: `${r.parent_first_name ?? "Een buur"} heeft het verzoek voor ${when(r)} aangepast (notitie, taken of kinderen). Kijk even of het nog past.`,
    url: `/verzoek/${r.id}`,
  }),
  spoedoproep: (r: Req): Message => ({
    kind: "spoedoproep",
    title: "Spoedoproep in de buurt",
    body: `${r.parent_first_name ?? "Een buur"} zoekt dringend een oppas op ${when(r)}. Je krijgt dit bericht ook al valt het buiten je rooster. Kun je toch? Laat het weten.`,
    url: `/verzoek/${r.id}`,
  }),
  contactOpen: (r: Req): Message => ({
    kind: "contact_open",
    title: "Afspraak helemaal rond",
    body: `${r.parent_first_name ?? "De ouder"} heeft de afspraak van ${when(r)} afgerond. Je ziet nu telefoon en adres bij Afspraken, en jullie kunnen chatten.`,
    url: `/afspraken`,
  }),
  chatBericht: (from: string, bookingId: string): Message => ({
    kind: "chat",
    title: `Bericht van ${from}`,
    body: `${from} stuurde je een bericht over jullie oppasafspraak.`,
    url: `/chat/${bookingId}`,
  }),
  nieuweReactie: (r: Req, sitter: string, end = r.end_time): Message => ({
    kind: "nieuwe_reactie",
    title: `${sitter} kan oppassen`,
    body: `${sitter} heeft gereageerd op je verzoek voor ${when(r)}.${end !== r.end_time ? ` ${sitter} kan tot ${end.slice(0, 5)}.` : ""}`,
    url: `/verzoek/${r.id}`,
  }),
  geannuleerd: (r: Req, date: string, by: string, reason: string): Message => ({
    kind: "geannuleerd",
    title: "Oppasafspraak geannuleerd",
    body: `${by} heeft de afspraak van ${when(r, date)} geannuleerd${reason ? `: "${reason}"` : ""}.`,
    url: `/afspraken`,
  }),
  goedkeuringNodig: (child: string): Message => ({
    kind: "goedkeuring_nodig",
    title: `${child} wil oppassen via de buurtapp`,
    body: `Keur het account van ${child} goed en stel de maximale eindtijden in. Pas daarna is ${child} zichtbaar.`,
    url: `/kinderen`,
  }),
  herinnering: (date: string, start: string, end: string, other: string): Message => ({
    kind: "herinnering",
    title: "Morgen oppassen",
    body: `Herinnering: morgen ${formatDate(date)} ${formatSlot(start, end)} met ${other}. Kun je toch niet? Meld het zo snel mogelijk.`,
    url: `/afspraken`,
  }),
  feedback: (sitter: string): Message => ({
    kind: "feedback",
    title: "Hoe ging het oppassen?",
    body: `Zou je ${sitter} nog eens vragen? Je antwoord is alleen zichtbaar voor de beheerder.`,
    url: `/afspraken`,
  }),
  urenDoorgeven: (parent: string): Message => ({
    kind: "uren_doorgeven",
    title: "Geef je oppasuren door",
    body: `Hoe lang heb je opgepast bij ${parent}? Geef je uren door; ${parent} bevestigt ze en daarna stuur je met één tik je betaalverzoek.`,
    url: `/afspraken?tab=geweest`,
  }),
  urenIngediend: (by: string, date: string, start: string, end: string, hours: number, amount: number): Message => ({
    kind: "uren_ingediend",
    title: "Kloppen deze oppasuren?",
    body: `${by} geeft door: ${formatDate(date)} ${formatSlot(start, end)}, ${euro(hours, false)} uur = €${euro(amount)}. Bevestig het of geef aan dat het niet klopt.`,
    url: `/afspraken?tab=geweest`,
  }),
  urenBevestigd: (by: string, amount: number, forSitter: boolean): Message => ({
    kind: "uren_bevestigd",
    title: "Oppasuren bevestigd",
    body: forSitter
      ? `${by} heeft je uren bevestigd: €${euro(amount)}. Stuur nu je betaalverzoek vanuit de app.`
      : `De uren zijn bevestigd: €${euro(amount)}. Je krijgt een betaalverzoek van de oppas.`,
    url: `/afspraken?tab=geweest`,
  }),
  urenAfgewezen: (by: string, note: string): Message => ({
    kind: "uren_afgewezen",
    title: "Oppasuren kloppen niet volgens de ander",
    body: `${by} vindt dat de uren niet kloppen${note ? `: "${note}"` : ""}. Pas ze aan of overleg even.`,
    url: `/afspraken?tab=geweest`,
  }),
  nieuweAanmelding: (p: { first_name?: string; street?: string; age?: number; is_parent?: boolean; is_sitter?: boolean; status?: string; invited?: boolean }): Message => {
    const rol = p.is_parent && p.is_sitter ? "zoekt oppas en past op" : p.is_parent ? "zoekt oppas" : p.is_sitter ? "wil oppassen" : "kijkt mee met een kind";
    const wie = [p.age != null ? `${p.age} jaar` : "", p.street ?? ""].filter(Boolean).join(", ");
    return {
      kind: "nieuwe_aanmelding",
      title: `Nieuwe aanmelding: ${p.first_name ?? "iemand"}`,
      body: `${p.first_name ?? "Iemand"}${wie ? ` (${wie})` : ""} heeft een account aangemaakt en ${rol}.`
        + (p.status === "pending" ? " Wacht nog op goedkeuring van een ouder." : "")
        + (p.invited ? " Kwam binnen via een uitnodiging." : ""),
      url: `/beheer#leden`,
    };
  },
  vrijMoment: (child: string, date: string, start: string, end: string): Message => ({
    kind: "vrij_moment",
    title: `${child} geeft een vrij moment door`,
    body: `${child} laat ouders in de wijk weten dat oppassen kan op ${formatDate(date)} ${formatSlot(start, end)}. Jouw eindtijden blijven gelden en je krijgt bericht van elk verzoek.`,
    url: `/kinderen`,
  }),
  meldingBeheer: (): Message => ({
    kind: "melding_beheer",
    title: "Nieuwe melding voor de beheerder",
    body: "Iemand heeft een melding gemaakt. Bekijk het in Beheer.",
    url: `/beheer#meldingen`,
  }),
};

export const SETTINGS_PATH = "/profiel#meldingen";
