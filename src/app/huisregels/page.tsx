import { Page } from "@/components/ui";

export const metadata = { title: "Huisregels · Oppassen in de Bouvy Wijk" };

const RULES = [
  ["Wees betrouwbaar", "Zeg je ja, dan kom je ook. Op tijd, en zoals afgesproken."],
  ["Meld afzeggingen op tijd", "Kun je toch niet? Annuleer zo snel mogelijk in de app én bel of app even. Dan kan de ander nog iemand anders vragen."],
  ["Spreek vooraf af", "Tarief, bedtijden, eten, huisdieren en hoe laat je thuis bent. De oppas betaal je onderling. Voor de app zelf betaalt de ouder een kleine bijdrage per geslaagde oppasbeurt."],
  ["Tieners: ouders beslissen mee", "Een tiener onder de 16 past alleen op binnen de tijden die de eigen ouder heeft ingesteld, en nooit later dan 19.00 uur (in het weekend 20.00 uur). Oppassen kan vanaf 13 jaar. Vanaf 16 regelt een tiener het zelf. Breng of haal een tiener bij donker even thuis."],
  ["Respecteer privacy", "Gebruik andermans nummer en adres alleen voor de afspraak. Niet doorsturen, niet in groepsapps zetten."],
  ["Er klopt iets niet?", "Gebruik de meldknop. De beheerder kijkt ernaar en kan een account pauzeren. Bij gevaar: bel 112."],
];

export default function Huisregels() {
  return (
    <Page title="Huisregels" back="/">
      {RULES.map(([t, b], i) => (
        <div key={t} className="card flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl grad font-extrabold text-white">{i + 1}</span>
          <div><p className="font-semibold">{t}</p><p className="text-sm text-ink-soft">{b}</p></div></div>
      ))}
    </Page>
  );
}
