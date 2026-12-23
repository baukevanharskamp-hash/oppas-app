"use client";
// Tariefhulp: voor oppassers bij het instellen van hun tarief, voor ouders bij het budget.
import { useState } from "react";
import { adviseRate, euroShort, RATE_SOURCE, rateText, usualRate } from "@/lib/domain/rates";
import { TaskPicker } from "./Tasks";

export function RateHelp({ age, rate, onPick }: { age: number; rate: number; onPick: (v: string) => void }) {
  const { low, high } = usualRate(age);
  const mid = Math.round((low + high)) / 2;
  const hint = !rate ? null : rate < low ? "Je vraagt nu minder dan gebruikelijk. Iets meer vragen mag gerust."
    : rate > high ? "Je vraagt nu meer dan gebruikelijk. Dat kan prima, bijvoorbeeld met veel ervaring." : "Je tarief past bij wat gebruikelijk is.";
  return (
    <div className="space-y-2 rounded-[16px] border-2 border-ink bg-sun/20 p-3 text-sm">
      <p><strong>Tariefhulp.</strong> {age < 15 ? "Tot en met 14 jaar" : age >= 21 ? "Vanaf 21 jaar" : `Met ${age} jaar`} is {rateText(age)} per uur gebruikelijk. Dat is voor één kind. Jij kiest zelf.</p>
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

const AGES = [13, 15, 16, 17, 18, 19, 20, 21];

/** Gebruikelijk tarief voor deze oppasbeurt, met uitleg waar het bedrag vandaan komt. */
export function RateAdvice({ age, kids, tasks, onBudget, budget }: {
  /** Vaste leeftijd (de oppas zelf, of de oppas die je vraagt); zonder leeftijd kies je die zelf. */
  age?: number; kids: number; tasks: string[]; onBudget?: (v: string) => void; budget?: string;
}) {
  const [picked, setPicked] = useState(18);
  const a = adviseRate(age ?? picked, kids, tasks);
  const top = String(a.high).replace(".", ",");
  return (
    <div className="space-y-2 rounded-[16px] border-2 border-ink bg-sun/20 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Tariefhulp</strong>
        {age === undefined && (
          <label className="flex items-center gap-2">Leeftijd oppas
            <select className="rounded-[12px] border-2 border-ink bg-card px-2 py-1 font-semibold" value={picked} onChange={(e) => setPicked(Number(e.target.value))}>
              {AGES.map((x) => <option key={x} value={x}>{x === 13 ? "13 of 14" : x === 21 ? "21+" : x}</option>)}
            </select></label>
        )}
      </div>
      <p className="font-display text-[20px] font-extrabold leading-tight">{a.low === a.high ? `Ongeveer ${euroShort(a.low)}` : `${euroShort(a.low)} tot ${euroShort(a.high)}`} <span className="text-sm font-semibold">per uur</span></p>
      <ul className="list-disc pl-5 text-ink-soft">{a.lines.map((l) => <li key={l}>{l}</li>)}</ul>
      {onBudget && (Number(budget?.replace(",", ".")) === a.high ? <p className="font-semibold">Je budget staat op {euroShort(a.high)} per uur.</p>
        : <button type="button" className="chip" onClick={() => onBudget(top)}>Neem {euroShort(a.high)} als budget</button>)}
      <p className="text-xs text-ink-soft">Een richtlijn op basis van {RATE_SOURCE}. Ouder en oppas spreken het tarief samen af.</p>
    </div>
  );
}

/** Voor de oppas onder Profiel: zelf uitproberen met kinderen en taken. */
export function RateCalculator({ age }: { age: number }) {
  const [kids, setKids] = useState(1);
  const [tasks, setTasks] = useState<string[]>([]);
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold text-ink-soft underline">Meer kinderen of extra taken? Reken het uit</summary>
      <div className="mt-3 space-y-3">
        <div className="flex gap-2">{[1, 2, 3, 4].map((n) => <button key={n} type="button" aria-pressed={kids === n} className={`${kids === n ? "chip-on" : "chip"} flex-1`} onClick={() => setKids(n)}>{n}{n === 4 ? "+" : ""}{n === 1 ? " kind" : ""}</button>)}</div>
        <TaskPicker value={tasks} onChange={setTasks} />
        <RateAdvice age={age} kids={kids} tasks={tasks} />
        <p className="text-ink-soft">Je uurtarief hierboven is je basis. Vraagt een klus meer, spreek dat dan vooraf af en pas het tarief aan als je je uren doorgeeft.</p>
      </div>
    </details>
  );
}
