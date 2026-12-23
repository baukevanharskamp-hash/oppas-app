"use client";
// Eindtijd per oppasdienst: de oppas (onder de 16 samen met de ouder) kiest tot hoe laat het kan.
import { useState } from "react";
import { useApp, useRpc } from "./AppProvider";
import { SaveButton } from "./ui";
import { TEEN_ADVICE } from "@/lib/domain/matching";

export interface ShiftEndRow { request_id: string; sitter_id: string; end_time: string }
interface Info { minor: boolean; family_end: string | null; end_time: string | null }

export const clock = (t: string) => t.slice(0, 5).replace(":", ".");
const minutes = (start: string, t: string) => {
  const m = (x: string) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
  return m(t) + (m(t) <= m(start) ? 1440 : 0);
};

/** De gekozen eindtijd van een oppas bij een verzoek, of undefined als die tot het einde blijft. */
export function useShiftEnds() {
  const { data, error } = useRpc<ShiftEndRow[]>("my_shift_ends");
  const find = (requestId: string, sitterId: string) =>
    data?.find((x) => x.request_id === requestId && x.sitter_id === sitterId)?.end_time;
  return { ready: !!data || !!error, find };
}

/** Afspraken met de eindtijd die voor deze oppas is afgesproken. */
export function useBookingsWithEnd<T extends { request_id: string; end_time: string; sitter: { id: string } }>(rows: T[] | undefined): T[] | undefined {
  const { ready, find } = useShiftEnds();
  if (!rows || !ready) return undefined;
  return rows.map((b) => ({ ...b, end_time: find(b.request_id, b.sitter.id) ?? b.end_time }));
}

export function ShiftEnd({ requestId, sitterId, name, start, end, onChange }: {
  requestId: string; sitterId: string; start: string; end: string;
  /** Naam van het kind als de ouder instelt; leeg als de oppas het zelf doet. */
  name?: string;
  /** De oppas zelf: de keuze gaat mee met "Ik kan". */
  onChange?: (t: string) => void;
}) {
  const { backend } = useApp();
  const { data } = useRpc<Info | null>("shift_end_info", { p_request: requestId, p_sitter: sitterId });
  const [value, setValue] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const family = data.family_end && minutes(start, data.family_end) < minutes(start, end) ? data.family_end : null;
  const current = value ?? (data.end_time ?? family ?? end).slice(0, 5);
  if (!data.minor && !data.end_time && !open)
    return <button type="button" className="text-sm font-semibold text-ink-soft underline" onClick={() => setOpen(true)}>Kun je niet tot {clock(end)} uur? Kies je eindtijd</button>;
  return (
    <div className="space-y-2">
      <label className="block"><span className="label">{name ? `Tot hoe laat kan ${name}?` : "Tot hoe laat kun je?"}</span>
        <input type="time" className="input" value={current} onChange={(e) => { setValue(e.target.value); if (e.target.value) onChange?.(e.target.value); }} /></label>
      <p className="text-xs text-ink-soft">Het verzoek duurt tot {clock(end)} uur. De ouder die een oppas zoekt, ziet welke tijd je kiest.
        {data.minor && ` ${TEEN_ADVICE} ${name ? "Jullie kiezen zelf." : "Je kiest dit samen met je ouder/verzorger."}`}
        {data.minor && !name && family && ` Later dan ${clock(family)} uur kan alleen je ouder/verzorger instellen.`}</p>
      {name && <SaveButton className="btn-ink w-full" onSave={() => backend.call("set_shift_end", { p_request: requestId, p_sitter: sitterId, p_end: current })} />}
    </div>
  );
}
