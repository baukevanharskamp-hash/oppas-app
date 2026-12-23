"use client";
import { useEffect, useState } from "react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { MyOffers } from "@/components/Offers";
import { Empty, Page, SaveButton, Section, Spinner } from "@/components/ui";
import { formatDate, todayLocal, toMinutes, fromMinutes, weekdayName, weekdayShort } from "@/lib/domain/time";

interface Rule { id?: string; weekday: number; start_time: string; end_time: string; kind: "beschikbaar" | "niet_beschikbaar" }
interface Ex { id: string; start_date: string; end_date: string; reason: string }

const BLOCKS = [
  { label: "Ochtend", start: 7 * 60, end: 12 * 60 },
  { label: "Middag", start: 12 * 60, end: 15 * 60 },
  { label: "Na school", start: 15 * 60, end: 18 * 60 },
  { label: "Avond", start: 18 * 60, end: 21 * 60 },
  { label: "Laat", start: 21 * 60, end: 24 * 60 },
];
const DAYS = [1, 2, 3, 4, 5, 6, 7];

/** minuten-interval van een regel; eindtijd <= begintijd telt tot middernacht+ */
const span = (r: Rule): [number, number] => {
  const s = toMinutes(r.start_time); let e = toMinutes(r.end_time); if (e <= s) e += 1440; return [s, e];
};

export default function Beschikbaarheid() {
  return <Gate allowPending><Editor /></Gate>;
}

function Editor() {
  const { me, backend } = useApp();
  const { data } = useRpc<{ rules: Rule[]; exceptions: Ex[] }>("get_availability", { p_user: null });
  const [grid, setGrid] = useState<Record<string, "aan" | "deels" | "uit">>({});
  const [touched, setTouched] = useState<Set<number>>(new Set());
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!data) return;
    const g: Record<string, "aan" | "deels" | "uit"> = {};
    for (const d of DAYS) {
      const rs = data.rules.filter((r) => r.kind === "beschikbaar" && r.weekday === d).map(span);
      BLOCKS.forEach((b, i) => {
        const full = rs.some(([s, e]) => s <= b.start && e >= b.end);
        const part = rs.some(([s, e]) => s < b.end && e > b.start);
        g[`${d}-${i}`] = full ? "aan" : part ? "deels" : "uit";
      });
    }
    setGrid(g); setTouched(new Set()); setDirty(false);
  }, [data]);

  if (!me) return null;
  if (!data) return <Spinner />;
  if (!me.is_sitter) return <Page title="Beschikbaarheid" back="/"><Empty>Zet in je profiel de rol &quot;oppas&quot; aan om je beschikbaarheid in te vullen.</Empty></Page>;

  const toggle = (d: number, i: number) => {
    const k = `${d}-${i}`;
    setGrid({ ...grid, [k]: grid[k] === "aan" ? "uit" : "aan" });
    setTouched(new Set(touched).add(d)); setDirty(true);
  };

  async function save() {
    const rules: Omit<Rule, "kind">[] = [];
    for (const d of DAYS) {
      if (!touched.has(d)) {
        data!.rules.filter((r) => r.kind === "beschikbaar" && r.weekday === d).forEach((r) => rules.push({ weekday: d, start_time: r.start_time, end_time: r.end_time }));
        continue;
      }
      let cur: [number, number] | null = null;
      BLOCKS.forEach((b, i) => {
        if (grid[`${d}-${i}`] === "aan") { if (cur && cur[1] === b.start) cur[1] = b.end; else { if (cur) rules.push(mk(d, cur)); cur = [b.start, b.end]; } }
        else if (grid[`${d}-${i}`] === "deels") { /* aangeraakte dag: deels wordt uit */ if (cur) { rules.push(mk(d, cur)); cur = null; } }
        else if (cur) { rules.push(mk(d, cur)); cur = null; }
      });
      if (cur) rules.push(mk(d, cur));
    }
    await backend.call("set_availability", { p_kind: "beschikbaar", p_rules: rules });
  }

  const limits = me.guardians.find((g) => g.approved) ?? me.guardians[0];

  return (
    <Page title="Beschikbaarheid" back="/">
      <p className="px-1 text-sm text-ink-soft">Tik de momenten aan waarop je meestal kunt. Je krijgt alleen meldingen voor verzoeken die helemaal binnen deze tijden vallen.</p>
      {limits && <p className="card border-sky/25 bg-sky/10 text-sm">Je ouder/verzorger heeft ingesteld: doordeweeks tot <strong>{limits.max_end_weekday.slice(0, 5)}</strong>, vrijdag en zaterdag tot <strong>{limits.max_end_weekend.slice(0, 5)}</strong>.</p>}
      {me.age < 16 && <p className="card border-sky/25 bg-sky/10 text-sm">Tot je 16 bent, krijg je alleen verzoeken die op maandag tot en met vrijdag uiterlijk om <strong>19.00 uur</strong> eindigen, en in het weekend uiterlijk om <strong>20.00 uur</strong>. Dat zijn de wettelijke tijden.</p>}

      <div className="card overflow-x-auto p-3">
        <table className="w-full border-separate border-spacing-1 text-center text-xs">
          <thead><tr><th></th>{DAYS.map((d) => <th key={d} className="font-semibold">{weekdayShort(d)}</th>)}</tr></thead>
          <tbody>
            {BLOCKS.map((b, i) => (
              <tr key={b.label}>
                <th className="pr-1 text-left font-medium leading-tight"><span className="block">{b.label}</span><span className="font-normal text-ink-soft">{fromMinutes(b.start)}–{fromMinutes(b.end)}</span></th>
                {DAYS.map((d) => {
                  const v = grid[`${d}-${i}`];
                  return <td key={d}><button aria-label={`${weekdayName(d)} ${b.label}: ${v}`} aria-pressed={v === "aan"} onClick={() => toggle(d, i)}
                    className={`h-11 w-full min-w-9 rounded-xl border ${v === "aan" ? "border-transparent grad text-white shadow-card" : v === "deels" ? "border-coral bg-coral/25" : "border-line bg-surface"}`}>{v === "aan" ? "✓" : v === "deels" ? "½" : ""}</button></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-ink-soft">½ = deels beschikbaar (eigen tijden). Tik om het hele blok aan te zetten.</p>
      </div>
      <SaveButton className="btn-primary w-full" disabled={!dirty} okText="Beschikbaarheid opgeslagen." onSave={save}>Rooster opslaan</SaveButton>

      <MyOffers />
      <NotMoments rules={data.rules.filter((r) => r.kind === "niet_beschikbaar")} />
      <Holidays exceptions={data.exceptions} />
    </Page>
  );
}

const mk = (d: number, [s, e]: [number, number]) => ({ weekday: d, start_time: fromMinutes(s), end_time: fromMinutes(e % 1440) });

function NotMoments({ rules }: { rules: Rule[] }) {
  const { backend, act } = useApp();
  const [wd, setWd] = useState(4);
  const [from, setFrom] = useState("18:00");
  const [to, setTo] = useState("22:00");
  const save = (list: Omit<Rule, "kind" | "id">[]) => act(() => backend.call("set_availability", { p_kind: "niet_beschikbaar", p_rules: list }), "Opgeslagen.");
  const plain = rules.map((r) => ({ weekday: r.weekday, start_time: r.start_time, end_time: r.end_time }));
  return (
    <Section title="Vaste niet-momenten">
      <p className="px-1 text-sm text-ink-soft">Bijvoorbeeld: donderdagavond werken of sporten. Die gaan altijd voor.</p>
      {rules.map((r, i) => (
        <div key={i} className="card flex items-center justify-between"><span>Elke {weekdayName(r.weekday)} {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}</span>
          <button className="text-sm underline" onClick={() => save(plain.filter((_, j) => j !== i))}>Weg</button></div>
      ))}
      <div className="card grid grid-cols-2 gap-2">
        <select className="input col-span-2" value={wd} onChange={(e) => setWd(Number(e.target.value))}>{DAYS.map((d) => <option key={d} value={d}>Elke {weekdayName(d)}</option>)}</select>
        <label className="min-w-0 text-sm">Van<input type="time" className="input mt-1" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="min-w-0 text-sm">Tot<input type="time" className="input mt-1" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="btn-ink col-span-2" onClick={() => save([...plain, { weekday: wd, start_time: from, end_time: to }])}>Toevoegen</button>
      </div>
    </Section>
  );
}

function Holidays({ exceptions }: { exceptions: Ex[] }) {
  const { backend, act } = useApp();
  const today = todayLocal();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState("");
  return (
    <Section title="Vakanties en afwezigheid">
      {exceptions.length === 0 && <Empty>Geen afwezigheid gepland.</Empty>}
      {exceptions.map((e) => (
        <div key={e.id} className="card flex items-center justify-between gap-2">
          <span>{formatDate(e.start_date)} t/m {formatDate(e.end_date)}{e.reason ? ` · ${e.reason}` : ""}</span>
          <button className="text-sm underline" onClick={() => act(() => backend.call("delete_exception", { p_id: e.id }), "Verwijderd.")}>Weg</button>
        </div>
      ))}
      <div className="card grid grid-cols-2 gap-2">
        <label className="min-w-0 text-sm">Van<input type="date" className="input mt-1" min={today} value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></label>
        <label className="min-w-0 text-sm">T/m<input type="date" className="input mt-1" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <input className="input col-span-2" placeholder="Reden (optioneel), bv. vakantie" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="btn-ink col-span-2" onClick={() => act(() => backend.call("add_exception", { p_start: from, p_end: to, p_reason: reason }), "Afwezigheid toegevoegd.")}>Toevoegen</button>
      </div>
    </Section>
  );
}
