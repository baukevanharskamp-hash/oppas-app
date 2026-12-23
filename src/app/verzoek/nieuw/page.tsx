"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";
import { TaskPicker } from "@/components/Tasks";
import { RateAdvice } from "@/components/RateHelp";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Page } from "@/components/ui";
import { addDays, formatDate, todayLocal, dayNumber, localParts, toMinutes } from "@/lib/domain/time";
import type { Offer } from "@/lib/types";

const SLOTS = [
  { label: "Na school", sub: "15:00–18:00", start: "15:00", end: "18:00" },
  { label: "Etenstijd", sub: "17:30–20:30", start: "17:30", end: "20:30" },
  { label: "Avond", sub: "19:00–23:00", start: "19:00", end: "23:00" },
  { label: "Laat", sub: "20:00–00:30", start: "20:00", end: "00:30" },
];

export default function NewRequest() {
  return <Gate><Form /></Gate>;
}

function Form() {
  const { me, backend, act } = useApp();
  const router = useRouter();
  const today = todayLocal();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, i)), [today]);
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ start: string; end: string } | null>(null);
  const [custom, setCustom] = useState(false);
  const [kids, setKids] = useState<number | null>(null);
  const [weekly, setWeekly] = useState(false);
  const [seriesEnd, setSeriesEnd] = useState(addDays(today, 56));
  const [more, setMore] = useState(false);
  const [budget, setBudget] = useState("10");
  const [allowOver, setAllowOver] = useState(true);
  const [minAge, setMinAge] = useState("13");
  const [ages, setAges] = useState("");
  const [note, setNote] = useState("");
  const [escalate, setEscalate] = useState("60");
  const [urgentManual, setUrgentManual] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<string[]>([]);
  // Eerst de vaste oppassers, of de oppas die een vrij moment doorgaf en die je aantikte.
  const regulars = useRpc<{ id: string; first_name: string }[]>(me?.is_parent ? "my_regulars" : null).data ?? [];
  const offerId = useSearchParams().get("vrij");
  const offers = useRpc<Offer[]>(offerId && me?.is_parent ? "open_offers" : null).data;
  const offer = offers?.find((o) => o.id === offerId);
  const filled = useRef(false);
  const [firstManual, setFirstManual] = useState<boolean | null>(null);
  const [wait, setWait] = useState("180");
  useEffect(() => {
    if (!offer || filled.current) return;
    filled.current = true;
    setDate(offer.date); setCustom(true); setSlot({ start: offer.start_time.slice(0, 5), end: offer.end_time.slice(0, 5) });
  }, [offer]);

  if (!me?.is_parent) return <Page title="Oppas vragen" back="/"><p>Alleen ouders kunnen een oppas vragen. Zet de rol &quot;ouder&quot; aan in je profiel.</p></Page>;

  // Spoed: standaard aan als het vandaag of morgen is, of binnen 24 uur begint.
  const autoUrgent = !!date && !!slot && (() => {
    const now = localParts(new Date());
    const startAbs = dayNumber(date) * 1440 + toMinutes(slot.start);
    return startAbs - (dayNumber(now.date) * 1440 + now.minutes) < 24 * 60;
  })();
  const urgent = urgentManual ?? autoUrgent;
  const firstNames = offer ? [offer.sitter!.first_name] : regulars.map((r) => r.first_name);
  const first = firstNames.length > 0 && (firstManual ?? !urgent);
  const ready = date && slot && kids && slot.start !== slot.end;

  async function submit() {
    if (!ready) return;
    setBusy(true);
    const id = await act(() => backend.call<string>("create_request", {
      p_kind: weekly ? "wekelijks" : "eenmalig", p_start_date: date, p_series_end_date: weekly ? seriesEnd : null,
      p_start_time: slot!.start, p_end_time: slot!.end, p_budget: budget ? Number(budget.replace(",", ".")) : null,
      p_allow_over_budget: allowOver, p_children_count: kids,
      p_children_ages: ages.split(/[,\s]+/).map((x) => parseInt(x)).filter((x) => !isNaN(x) && x >= 0 && x < 18),
      p_min_age: Number(minAge) || 13, p_note: note, p_is_urgent: urgent, p_escalate_after: Number(escalate) || 60, p_tasks: tasks,
      p_first_minutes: first ? Number(wait) : null, p_first_sitter: first && offer ? offer.sitter!.id : null,
    }), "Verzoek verstuurd.");
    setBusy(false);
    if (id) router.push(`/verzoek/${id}`);
  }

  return (
    <Page title="Oppas vragen" back="/">
      {offer && <p className="card bg-sun/20 text-sm"><strong>{offer.sitter!.first_name} heeft tijd</strong> op {formatDate(offer.date, { long: true })} van {offer.start_time.slice(0, 5)} tot {offer.end_time.slice(0, 5)}. Kies hieronder wat je nodig hebt.</p>}
      {offerId && offers && !offer && <p className="card text-sm">Dit moment is niet meer vrij. Je kunt hieronder wel gewoon een oppas vragen.</p>}
      <Step n={1} title="Wanneer?" done={!!date}>
        <div className="flex flex-wrap gap-2">
          {days.map((d, i) => (
            <button key={d} className={date === d ? "chip-on" : "chip"} onClick={() => setDate(d)}>
              {i === 0 ? "Vandaag" : i === 1 ? "Morgen" : formatDate(d)}
            </button>
          ))}
          <label className={`${date && !days.includes(date) ? "chip-on" : "chip"} relative`}>
            {date && !days.includes(date) ? formatDate(date) : "Andere datum"}
            <input type="date" min={today} className="absolute inset-0 opacity-0" aria-label="Kies een datum"
              onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
        </div>
        <label className="mt-3 flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-coral" checked={weekly} onChange={(e) => setWeekly(e.target.checked)} />
          Elke week herhalen
        </label>
        {weekly && (
          <label className="mt-2 block text-sm">t/m <input type="date" className="input mt-1" value={seriesEnd} min={date ?? today}
            max={addDays(date ?? today, 182)} onChange={(e) => setSeriesEnd(e.target.value)} /></label>
        )}
      </Step>

      <Step n={2} title="Hoe laat?" done={!!slot}>
        <div className="grid grid-cols-2 gap-2">
          {SLOTS.map((s) => (
            <button key={s.label} className={`${!custom && slot?.start === s.start && slot?.end === s.end ? "chip-on" : "chip"} flex-col !rounded-2xl py-2`}
              onClick={() => { setCustom(false); setSlot(s); }}>
              <span>{s.label}</span><span className="text-xs opacity-75">{s.sub}</span>
            </button>
          ))}
        </div>
        <button className={`${custom ? "chip-on" : "chip"} mt-2 w-full`} onClick={() => { setCustom(true); setSlot(slot ?? { start: "19:00", end: "22:00" }); }}>Andere tijd</button>
        {custom && slot && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-sm">Van<input type="time" step={900} className="input mt-1" value={slot.start} onChange={(e) => setSlot({ ...slot, start: e.target.value })} /></label>
            <label className="text-sm">Tot<input type="time" step={900} className="input mt-1" value={slot.end} onChange={(e) => setSlot({ ...slot, end: e.target.value })} /></label>
            {toMinutes(slot.end) <= toMinutes(slot.start) && <p className="col-span-2 text-xs text-ink-soft">Eindigt na middernacht (volgende dag).</p>}
          </div>
        )}
      </Step>

      <Step n={3} title="Hoeveel kinderen?" done={!!kids}>
        <div className="flex gap-2">
          {[1, 2, 3, 4].map((n) => <button key={n} className={`${kids === n ? "chip-on" : "chip"} flex-1`} onClick={() => setKids(n)}>{n}{n === 4 ? "+" : ""}</button>)}
        </div>
      </Step>

      <Step n={4} title="Wat doet de oppas? (optioneel)" done={tasks.length > 0}>
        <TaskPicker value={tasks} onChange={setTasks} />
      </Step>

      {kids && <RateAdvice age={offer?.sitter?.age} kids={kids} tasks={tasks} budget={budget} onBudget={setBudget} />}

      {firstNames.length > 0 && (
        <section className="card space-y-3">
          <label className="flex items-start gap-3"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-coral" checked={first} onChange={(e) => setFirstManual(e.target.checked)} />
            <span><span className="block font-bold">{offer ? `Eerst ${firstNames[0]} vragen` : "Eerst mijn vaste oppassers vragen"}</span>
              <span className="text-sm text-ink-soft">{offer ? "" : `${nameList(firstNames)} ${firstNames.length === 1 ? "was" : "waren"} al eens bij je. `}Kan {firstNames.length === 1 ? firstNames[0] : "niemand van hen"}{firstNames.length === 1 ? " niet" : ""} of blijft het stil, dan vraagt de app vanzelf de rest.</span></span></label>
          {first && (
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">Hoelang wachten?</span>
              {[["60", "1 uur"], ["180", "3 uur"], ["1440", "1 dag"]].map(([v, l]) => <button key={v} type="button" className={wait === v ? "chip-on" : "chip"} onClick={() => setWait(v)}>{l}</button>)}</div>
          )}
        </section>
      )}

      <button className="w-full text-left text-sm font-medium text-ink-soft underline" onClick={() => setMore(!more)}>
        {more ? "Minder opties" : "Meer opties: budget, leeftijd oppas, spoed, notitie"}
      </button>
      {more && (
        <div className="card space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label><span className="label">Budget per uur (€)</span><input inputMode="decimal" className="input" value={budget} onChange={(e) => setBudget(e.target.value)} /></label>
            <label><span className="label">Minimale leeftijd oppas</span>
              <select className="input" value={minAge} onChange={(e) => setMinAge(e.target.value)}>
                {[13, 14, 15, 16, 18, 21].map((a) => <option key={a} value={a}>{a} jaar</option>)}
              </select></label>
          </div>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-coral" checked={allowOver} onChange={(e) => setAllowOver(e.target.checked)} />
            Laat ook oppassers zien die iets meer vragen (&quot;boven budget&quot;)</label>
          <label><span className="label">Leeftijden kinderen (optioneel)</span><input className="input" placeholder="bv. 3, 7" value={ages} onChange={(e) => setAges(e.target.value)} /></label>
          <label><span className="label">Notitie voor de oppas</span><textarea className="input min-h-20 py-2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bedtijd, allergieën, huisdieren… (geen adres, dat deel je na de match)" /></label>
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-coral" checked={urgent} onChange={(e) => setUrgentManual(e.target.checked)} />
            Spoed (meldingen ook tussen 22:30 en 07:30, nooit naar tieners)</label>
          <label><span className="label">Geen reactie? Na hoeveel minuten via het volgende kanaal (e-mail/sms)</span>
            <select className="input" value={escalate} onChange={(e) => setEscalate(e.target.value)}>
              {[15, 30, 60, 120, 240].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minuten` : `${m / 60} uur`}</option>)}
            </select></label>
        </div>
      )}

      <button className="btn-primary sticky bottom-28 z-20 w-full text-lg lg:bottom-6" disabled={!ready || busy} onClick={submit}>
        {busy ? "Versturen…" : ready ? `Vraag oppas voor ${formatDate(date!)}${weekly ? " (elke week)" : ""}` : "Kies dag, tijd en kinderen"}
      </button>
      <p className="text-center text-xs text-ink-soft">Alleen buren bij wie het past krijgen een melding. Je adres en nummer blijven privé tot je iemand kiest en die bevestigt.</p>
    </Page>
  );
}

const nameList = (n: string[]) => n.length > 3 ? `${n.slice(0, 2).join(", ")} en ${n.length - 2} anderen` : n.length > 1 ? `${n.slice(0, -1).join(", ")} en ${n[n.length - 1]}` : n[0];

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section className="card">
      <h2 className="mb-3 flex items-center gap-2 font-bold">
        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-extrabold transition ${done ? "bg-mint text-white" : "bg-ink text-bg"}`}>{done ? <Check size={16} strokeWidth={3} /> : n}</span>{title}
      </h2>
      {children}
    </section>
  );
}
