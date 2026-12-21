// Teksten van meldingen. Kort, met een directe link en een link naar de instellingen.
import { formatDate, formatSlot } from "./time";

export interface Message { kind: string; title: string; body: string; url: string }

interface Req { id: string; start_date: string; start_time: string; end_time: string; kind: string; parent_first_name?: string; children_count?: number }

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
    title: "Oppas bevestigd",
    body: `${sitter} past op ${when(r)}. Jullie kunnen nu elkaars nummer zien.`,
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
  nieuweReactie: (r: Req, sitter: string): Message => ({
    kind: "nieuwe_reactie",
    title: `${sitter} kan oppassen`,
    body: `${sitter} heeft gereageerd op je verzoek voor ${when(r)}.`,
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
  meldingBeheer: (): Message => ({
    kind: "melding_beheer",
    title: "Nieuwe melding voor de beheerder",
    body: "Iemand heeft een melding gemaakt. Bekijk het in Beheer.",
    url: `/beheer#meldingen`,
  }),
};

export const SETTINGS_PATH = "/profiel#meldingen";
