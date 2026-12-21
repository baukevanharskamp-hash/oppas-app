import Link from "next/link";

export const metadata = { title: "Huisregels · Oppassen in de Boefjeswijk" };

const RULES = [
  ["Wees betrouwbaar", "Zeg je ja, dan kom je ook. Op tijd, en zoals afgesproken."],
  ["Meld afzeggingen op tijd", "Kun je toch niet? Annuleer zo snel mogelijk in de app én bel of app even. Dan kan de ander nog iemand anders vragen."],
  ["Spreek vooraf af", "Tarief, bedtijden, eten, huisdieren en hoe laat je thuis bent. Betalen doe je onderling; de app rekent niets."],
  ["Tieners: ouders beslissen mee", "Een tiener past alleen op binnen de tijden die de eigen ouder heeft ingesteld. Breng of haal een tiener bij donker even thuis."],
  ["Respecteer privacy", "Gebruik andermans nummer en adres alleen voor de afspraak. Niet doorsturen, niet in groepsapps zetten."],
  ["Er klopt iets niet?", "Gebruik de meldknop. De beheerder kijkt ernaar en kan een account pauzeren. Bij gevaar: bel 112."],
];

export default function Huisregels() {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-6 pb-28">
      <Link href="/" className="text-sm underline">‹ Terug</Link>
      <h1 className="text-2xl font-bold">Huisregels</h1>
      {RULES.map(([t, b], i) => (
        <div key={t} className="card flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-coral font-bold text-white">{i + 1}</span>
          <div><p className="font-semibold">{t}</p><p className="text-sm text-ink-soft">{b}</p></div></div>
      ))}
    </div>
  );
}
