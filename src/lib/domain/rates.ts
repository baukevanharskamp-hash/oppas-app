// Tariefhulp: wat oppassers in Nederland ongeveer vragen, per leeftijd. Een richtlijn; de oppas kiest zelf.
// 13 en 14 jaar: advies van Ouders van Nu (maart 2026). Vanaf 15 jaar: gemiddelden van profielen op Sitly
// (2026, van kleine plaatsen tot grote steden), afgerond op halve euro's.
export const RATE_SOURCE = "Ouders van Nu en Sitly, 2026";

const RATES: { from: number; low: number; high: number }[] = [
  { from: 21, low: 9, high: 13 }, { from: 20, low: 8.5, high: 10 }, { from: 19, low: 7, high: 8.5 },
  { from: 18, low: 6.5, high: 7 }, { from: 17, low: 6, high: 6.5 }, { from: 16, low: 5.5, high: 6 },
  { from: 15, low: 5, high: 5.5 }, { from: 0, low: 3.5, high: 5 },
];

export function usualRate(age: number): { low: number; high: number } {
  const { low, high } = RATES.find((r) => age >= r.from)!;
  return { low, high };
}

export const euroShort = (n: number) => `€${Number.isInteger(n) ? n : n.toFixed(2).replace(".", ",")}`;
export const rateText = (age: number) => { const r = usualRate(age); return `${euroShort(r.low)} tot ${euroShort(r.high)}`; };
