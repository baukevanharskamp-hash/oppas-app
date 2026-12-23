"use client";
// Tariefhulp: voor oppassers bij het instellen van hun tarief, voor ouders bij het budget.
import { euroShort, RATE_SOURCE, rateText, usualRate } from "@/lib/domain/rates";

export function RateHelp({ age, rate, onPick }: { age: number; rate: number; onPick: (v: string) => void }) {
  const { low, high } = usualRate(age);
  const mid = Math.round((low + high)) / 2;
  const hint = !rate ? null : rate < low ? "Je vraagt nu minder dan gebruikelijk. Iets meer vragen mag gerust."
    : rate > high ? "Je vraagt nu meer dan gebruikelijk. Dat kan prima, bijvoorbeeld met veel ervaring." : "Je tarief past bij wat gebruikelijk is.";
  return (
    <div className="space-y-2 rounded-[16px] border-2 border-ink bg-sun/20 p-3 text-sm">
      <p><strong>Tariefhulp.</strong> {age < 15 ? "Tot en met 14 jaar" : age >= 21 ? "Vanaf 21 jaar" : `Met ${age} jaar`} is {rateText(age)} per uur gebruikelijk. Jij kiest zelf.</p>
      {hint && <p className="text-ink-soft">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {[...new Set([low, mid, high])].map((v) => (
          <button key={v} type="button" className={rate === v ? "chip-on" : "chip"} onClick={() => onPick(String(v).replace(".", ","))}>{euroShort(v)}</button>
        ))}
      </div>
      <p className="text-xs text-ink-soft">Richtlijn op basis van {RATE_SOURCE}.</p>
    </div>
  );
}

export function RateTable() {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold text-ink-soft underline">Wat is een gebruikelijk tarief?</summary>
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
        {[14, 15, 16, 17, 18, 19, 20, 21].map((a) => (
          <li key={a} className="flex justify-between gap-2"><span>{a === 14 ? "t/m 14 jaar" : a === 21 ? "21 en ouder" : `${a} jaar`}</span><span className="whitespace-nowrap font-semibold">{euroShort(usualRate(a).low)}–{euroShort(usualRate(a).high).slice(1)}</span></li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-ink-soft">Per uur, richtlijn op basis van {RATE_SOURCE}. De oppas kiest zelf.</p>
    </details>
  );
}
