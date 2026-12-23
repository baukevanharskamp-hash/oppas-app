"use client";
// "Zaterdag kan ik": oppassers geven zelf een vrij moment door, ouders zien dat op hun startpagina.
import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarPlus, ChevronRight } from "lucide-react";
import { addDays, formatDate, formatSlot, isoWeekday, relativeDay, todayLocal } from "@/lib/domain/time";
import { isWeekendEvening, LEGAL_END_WEEKDAY, LEGAL_END_WEEKEND } from "@/lib/domain/matching";
import type { Offer } from "@/lib/types";
import { useApp, useRpc } from "./AppProvider";
import { Avatar, Modal, SaveButton, Section } from "./ui";

export function MyOffers() {
  const { me, backend, act } = useApp();
  const { data } = useRpc<Offer[]>(me?.is_sitter ? "my_offers" : null);
  const [open, setOpen] = useState(false);
  if (!me?.is_sitter) return null;
  return (
    <Section title="Zelf een vrij moment doorgeven" id="vrij">
      {data?.map((o) => (
        <div key={o.id} className="card flex items-center justify-between gap-3">
          <span><span className="block font-bold">{formatDate(o.date, { long: true })}</span><span className="text-sm text-ink-soft">{formatSlot(o.start_time, o.end_time)} · ouders zien dat je kunt</span></span>
          <button className="text-sm underline" onClick={() => act(() => backend.call("delete_offer", { p_id: o.id }), "Weggehaald.")}>Weg</button>
        </div>
      ))}
      <button className="pressable card flex w-full items-center gap-4 text-left" onClick={() => setOpen(true)}>
        <span className="icon-tile bg-sun text-ink"><CalendarPlus size={22} /></span>
        <span className="flex-1"><span className="block font-bold">{data?.length ? "Nog een moment doorgeven" : "Heb je een avond vrij?"}</span><span className="text-sm text-ink-soft">Laat ouders in de wijk weten dat je kunt</span></span>
        <ChevronRight size={20} className="text-ink-soft" />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Wanneer kun je?"><OfferForm onDone={() => setOpen(false)} /></Modal>
    </Section>
  );
}

function OfferForm({ onDone }: { onDone: () => void }) {
  const { me, backend } = useApp();
  const today = todayLocal();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, i)), [today]);
  // Onder de 16 geldt de wettelijke eindtijd; de ouder van een tiener kan een vroegere tijd instellen.
  const young = !!me && me.age < 16;
  const maxFor = (d: string) => {
    const g = me && me.age < 18 ? me.guardians.filter((x) => x.approved) : [];
    const night = (t: string) => (t < "06:00" ? `2${t}` : `1${t}`); // na middernacht is later dan de avond
    const ends = g.map((x) => (isWeekendEvening(d) ? x.max_end_weekend : x.max_end_weekday).slice(0, 5));
    if (young) ends.push(isoWeekday(d) >= 6 ? LEGAL_END_WEEKEND : LEGAL_END_WEEKDAY);
    return ends.sort((a, b) => night(a).localeCompare(night(b)))[0];
  };
  const endFor = (d: string) => { const m = maxFor(d); return m && m >= "06:00" && m < "23:00" ? m : "23:00"; };
  const [date, setDate] = useState(days.find(isWeekendEvening) ?? today);
  const [start, setStart] = useState(young ? "15:00" : "19:00");
  const [end, setEnd] = useState(endFor(date));
  const pick = (d: string) => { setDate(d); setEnd(endFor(d)); };
  const max = maxFor(date);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {days.map((d) => <button key={d} type="button" className={date === d ? "chip-on" : "chip"} onClick={() => pick(d)}>{relativeDay(d)}</button>)}
        <label className={`${days.includes(date) ? "chip" : "chip-on"} relative`}>{days.includes(date) ? "Andere datum" : formatDate(date)}
          <input type="date" min={today} max={addDays(today, 28)} className="absolute inset-0 opacity-0" aria-label="Kies een datum" onChange={(e) => e.target.value && pick(e.target.value)} /></label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 text-sm">Van<input type="time" step={900} className="input mt-1" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="min-w-0 text-sm">Tot<input type="time" step={900} className="input mt-1" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>
      {max && <p className="text-sm text-ink-soft">Op deze dag mag je oppassen tot {max}.</p>}
      <p className="text-sm text-ink-soft">Ouders zien je profiel met dit moment erbij. Je beslist bij elk verzoek nog zelf. Dit gaat voor je vaste rooster.</p>
      <SaveButton className="btn-primary w-full" okText="Ouders zien nu dat je kunt." onSave={() => backend.call("add_offer", { p_date: date, p_start: start, p_end: end })} onSaved={onDone}>Doorgeven</SaveButton>
    </div>
  );
}

/** Op de startpagina van ouders: wie heeft er tijd? */
export function OpenOffers() {
  const { data } = useRpc<Offer[]>("open_offers");
  const [all, setAll] = useState(false);
  if (!data?.length) return null;
  return (
    <Section title="Deze oppassers hebben tijd">
      {(all ? data : data.slice(0, 3)).map((o) => (
        <Link key={o.id} href={`/verzoek/nieuw?vrij=${o.id}`} className="pressable card flex items-center gap-4">
          <Avatar name={o.sitter!.first_name} url={o.sitter!.photo_url} size={50} />
          <span className="min-w-0 flex-1"><span className="block font-bold">{o.sitter!.first_name} kan {relativeDay(o.date)}</span>
            <span className="text-sm text-ink-soft">{formatSlot(o.start_time, o.end_time)} · {o.sitter!.age} jaar · €{Number(o.sitter!.hourly_rate).toFixed(2).replace(".", ",")} per uur</span></span>
          <ChevronRight size={20} className="text-ink-soft" />
        </Link>
      ))}
      {data.length > 3 && !all && <button className="w-full text-sm font-semibold underline" onClick={() => setAll(true)}>Alle {data.length} bekijken</button>}
    </Section>
  );
}
