// Tariefhulp: wat oppassers in Nederland ongeveer vragen, per leeftijd. Een richtlijn; de oppas kiest zelf.
// 13 en 14 jaar: advies van Ouders van Nu (maart 2026). Vanaf 15 jaar: gemiddelden van profielen op Sitly
// (2026, van kleine plaatsen tot grote steden), afgerond op halve euro's.
export const RATE_SOURCE = "Ouders van Nu, Sitly en Oppasclub, 2026";

const RATES: { from: number; low: number; high: number }[] = [
  { from: 21, low: 9, high: 13 }, { from: 20, low: 8.5, high: 10 }, { from: 19, low: 7, high: 8.5 },
  { from: 18, low: 6.5, high: 7 }, { from: 17, low: 6, high: 6.5 }, { from: 16, low: 5.5, high: 6 },
  { from: 15, low: 5, high: 5.5 }, { from: 0, low: 3.5, high: 5 },
];

export function usualRate(age: number): { low: number; high: number } {
  const { low, high } = RATES.find((r) => age >= r.from)!;
  return { low, high };
}

/** Taken die echt extra werk zijn. Voorlezen, spelen en een huisdier horen er gewoon bij. */
const EXTRA_WORK = ["eten", "fles", "luier", "bad", "bed", "huiswerk", "ophalen", "brengen"];

export interface RateAdvice { low: number; high: number; lines: string[] }

/**
 * Gebruikelijk tarief voor één oppasbeurt: leeftijd, plus iets extra voor meer kinderen en meer werk.
 * Gangbaar is ongeveer 50 cent tot 1 euro per uur extra per kind of voor extra taken (Sitly via Schrobpas, 2026;
 * Oppasclub noemt 1 tot 2 euro bij twee of drie kinderen). Slapen de kinderen, dan betalen gezinnen vaak minder
 * (Sitly, Babysits); daar geldt hier de onderkant. De verdeling over de taken is een eigen, voorzichtige keuze.
 */
export function adviseRate(age: number, kids: number, tasks: string[]): RateAdvice {
  const base = usualRate(age);
  const asleep = tasks.includes("slapen");
  const lines = [asleep ? `Kinderen slapen: onderkant voor deze leeftijd, ${euroShort(base.low)}` : `Voor deze leeftijd: ${euroShort(base.low)} tot ${euroShort(base.high)}`];
  const extraKids = Math.min(Math.max(kids, 1), 4) - 1;
  const forKids = extraKids * (asleep ? 0.5 : 1);
  if (forKids) lines.push(`${extraKids + 1}${extraKids === 3 ? " of meer" : ""} kinderen: ${euroShort(forKids)} erbij`);
  const work = tasks.filter((t) => EXTRA_WORK.includes(t)).length;
  const forWork = work === 0 ? 0 : work <= 2 ? 0.5 : 1;
  if (forWork) lines.push(`${work === 1 ? "Extra taak" : `${work} extra taken`}: ${euroShort(forWork)} erbij`);
  return { low: base.low + forKids + forWork, high: (asleep ? base.low : base.high) + forKids + forWork, lines };
}

export const euroShort = (n: number) => `€${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")}`;
export const rateText = (age: number) => { const r = usualRate(age); return `${euroShort(r.low)} tot ${euroShort(r.high)}`; };
