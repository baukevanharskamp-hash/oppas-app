"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, MapPin, TriangleAlert } from "lucide-react";
import { useApp } from "./AppProvider";
import { lookupAddress, normPostcode, validPostcode, type Address } from "@/lib/address";

export interface AddressValue {
  postcode: string;
  house: string;
  /** Straatnaam uit de adreszoeker (de database maakt de straat aan als hij nog niet bestaat). */
  street_name: string | null;
  /** Alleen als de adreszoeker niet bereikbaar is en je zelf een straat kiest. */
  street_id: string;
  /** Valt de postcode binnen de wijk? null = nog onbekend. */
  in_area: boolean | null;
}

export const emptyAddress = (street_id = "", house = "", postcode = ""): AddressValue =>
  ({ postcode, house, street_name: null, street_id, in_area: null });

export const addressComplete = (a: AddressValue) => !!a.house && (!!a.street_name || !!a.street_id);

/** Postcode + huisnummer; straat en plaats vullen zich vanzelf. */
export function AddressFields({ value, onChange, streets, parent }: {
  value: AddressValue;
  onChange: (v: AddressValue) => void;
  streets?: { id: string; name: string; outside?: boolean }[];
  parent: boolean;
}) {
  const { backend } = useApp();
  const [pc, setPc] = useState(value.postcode);
  const [nr, setNr] = useState(value.house.match(/^\d+/)?.[0] ?? "");
  const [found, setFound] = useState<Address[] | null>(null);
  const [state, setState] = useState<"idle" | "zoeken" | "fout">("idle");

  useEffect(() => {
    if (!validPostcode(pc) || !nr) { setFound(null); setState("idle"); return; }
    const ctl = new AbortController();
    setState("zoeken");
    const t = setTimeout(() => {
      lookupAddress(pc, nr, ctl.signal)
        .then(async (list) => {
          setFound(list); setState("idle");
          const keep = list.find((a) => a.house === value.house) ?? (list.length === 1 ? list[0] : null);
          let in_area: boolean | null = null;
          try { in_area = await backend.call<boolean>("check_postcode", { p_postcode: normPostcode(pc) }); } catch { /* */ }
          onChange(keep
            ? { postcode: keep.postcode, house: keep.house, street_name: keep.street, street_id: "", in_area }
            : { ...value, postcode: normPostcode(pc), house: "", street_name: null, in_area });
        })
        .catch((e) => { if (e?.name !== "AbortError") { setState("fout"); onChange({ ...value, postcode: normPostcode(pc), house: nr, street_name: null }); } });
    }, 350);
    return () => { clearTimeout(t); ctl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pc, nr]);

  const chosen = found?.find((a) => a.house === value.house && a.street === value.street_name);

  return (
    <div className="col-span-2 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">Postcode 🔒</span>
          <input className="input uppercase" value={pc} maxLength={7} placeholder="1398 AB" autoComplete="postal-code"
            onChange={(e) => setPc(e.target.value)} /></label>
        <label><span className="label">Huisnummer 🔒</span>
          <input className="input" inputMode="numeric" value={nr} placeholder="12" onChange={(e) => setNr(e.target.value.replace(/\D/g, ""))} /></label>
      </div>

      {state === "zoeken" && <p className="text-sm text-ink-soft">Adres zoeken…</p>}
      {found && found.length === 0 && state === "idle" && <p className="text-sm text-red-700">Dit adres kennen we niet. Klopt de postcode?</p>}
      {found && found.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {found.map((a) => (
            <button key={a.label} type="button" className={`chip ${value.house === a.house ? "chip-on" : ""}`}
              onClick={() => onChange({ ...value, postcode: a.postcode, house: a.house, street_name: a.street, street_id: "" })}>{a.house}</button>
          ))}
        </div>
      )}
      {chosen && (
        <div className="flex items-center gap-3 rounded-[16px] border-2 border-ink bg-card-2 p-3">
          <MapPin size={20} className="shrink-0 text-coral" />
          <span className="flex-1"><span className="block font-bold">{chosen.street} {chosen.house}</span><span className="text-sm text-ink-soft">{chosen.city}</span></span>
          {value.in_area === true && <span className="badge bg-mint/20 text-ink"><CheckCircle2 size={13} /> In de wijk</span>}
        </div>
      )}
      {chosen && value.in_area === false && (
        <p className="flex gap-2 text-sm"><TriangleAlert size={18} className="shrink-0 text-coral" />
          {parent ? "Dit adres valt buiten de wijk. Oppas vragen kan alleen als je in de wijk woont; oppassen mag wel." : "Buiten de wijk. Oppassen kan gewoon."}</p>
      )}

      {state === "fout" && (
        <div className="space-y-2">
          <p className="text-sm text-ink-soft">De adreszoeker is even niet bereikbaar. Kies je straat zelf.</p>
          <select className="input" value={value.street_id} onChange={(e) => onChange({ ...value, street_id: e.target.value, street_name: null })}>
            <option value="">Kies…</option>
            {streets?.filter((s) => !parent || !s.outside).map((s) => <option key={s.id} value={s.id}>{s.outside ? `${s.name} (alleen oppassen)` : s.name}</option>)}
          </select>
        </div>
      )}
    </div>
  );
}
