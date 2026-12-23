"use client";
import { useState } from "react";
import { useApp } from "./AppProvider";
import { TEEN_ADVICE } from "@/lib/domain/matching";
import { Modal, SaveButton } from "./ui";
import type { Me } from "@/lib/types";

export interface Watch { minor_id: string; first_name: string; answer: string | null; proposed: boolean; confirmed: boolean }

/** Wat de tiener met een verzoek gedaan heeft, in gewone taal. */
export function watchStatus(w: Pick<Watch, "first_name" | "answer" | "proposed" | "confirmed">): [string, string] {
  if (w.confirmed) return [`${w.first_name} past op`, "bg-mint/14 text-mint"];
  if (w.proposed) return [`${w.first_name} is gekozen, moet nog bevestigen`, "bg-sun/25 text-amber-700"];
  if (w.answer === "interesse") return [`${w.first_name} heeft ja gezegd`, "bg-sky/12 text-sky"];
  if (w.answer === "afgewezen") return [`${w.first_name} doet niet mee`, "bg-ink/6 text-ink-soft"];
  return [`${w.first_name} heeft nog niet gereageerd`, "bg-ink/6 text-ink-soft"];
}

/** De ouder zegt namens de tiener af. Kan niet meer na bevestiging (dan: annuleren bij Afspraken). */
export function GuardianDecline({ requestId, minorId, name }: { requestId: string; minorId: string; name: string }) {
  const { backend, act } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-ghost min-h-11 w-full text-sm" onClick={() => setOpen(true)}>Liever niet, ik zeg af voor {name}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Afzeggen voor ${name}?`}>
        <p className="mb-4 text-sm text-ink-soft">{name} kan dan niet meer op dit verzoek reageren. Was {name} al gekozen, dan hoort de vragende ouder dat {name} toch niet kan. {name} krijgt ook een bericht.</p>
        <button className="btn-danger w-full" onClick={async () => {
          const ok = await act(() => backend.call("guardian_decline", { p_request: requestId, p_minor: minorId }), `Afgezegd voor ${name}.`);
          if (ok !== undefined) setOpen(false);
        }}>Ja, afzeggen</button>
      </Modal>
    </>
  );
}

export function ChildCard({ c }: { c: Me["children"][number] }) {
  const { backend, act } = useApp();
  const [wk, setWk] = useState(c.max_end_weekday.slice(0, 5));
  const [we, setWe] = useState(c.max_end_weekend.slice(0, 5));
  return (
    <div className={`card space-y-3 ${!c.approved ? "border-sun/60 bg-sun/8" : ""}`}>
      <p className="font-semibold">{c.first_name} ({c.age}) · {c.approved ? "goedgekeurd" : "wacht op jouw goedkeuring"}</p>
      {c.age < 16 && <div className="grid grid-cols-2 gap-3">
        <label><span className="label">Eindtijd, doordeweeks</span><input type="time" className="input" value={wk} onChange={(e) => setWk(e.target.value)} /></label>
        <label><span className="label">Vrijdag en zaterdag</span><input type="time" className="input" value={we} onChange={(e) => setWe(e.target.value)} /></label>
      </div>}
      <p className="text-xs text-ink-soft">{c.age < 16 ? `${TEEN_ADVICE} Jullie kiezen zelf. Duurt een verzoek langer, dan laat ${c.first_name} weten tot hoe laat het kan. Per oppasdienst kun jij een andere eindtijd instellen.` : `Vanaf 16 bepaalt ${c.first_name} zelf tot hoe laat oppassen kan.`} Jij krijgt een kopie van elk bericht dat {c.first_name} krijgt, kunt per verzoek afzeggen en afspraken annuleren.</p>
      {c.approved ? (
        <div className="grid grid-cols-2 gap-2">
          <SaveButton className="btn-ink w-full" onSave={() => backend.call("guardian_set", { p_minor: c.minor_id, p_approve: true, p_max_weekday: wk, p_max_weekend: we })} />
          <button className="btn-danger" onClick={() => act(() => backend.call("guardian_set", { p_minor: c.minor_id, p_approve: false, p_max_weekday: wk, p_max_weekend: we }), `${c.first_name} is gepauzeerd en krijgt geen verzoeken meer.`)}>Pauzeren</button>
        </div>
      ) : (
        <button className="btn-primary w-full" onClick={() => act(() => backend.call("guardian_set", { p_minor: c.minor_id, p_approve: true, p_max_weekday: wk, p_max_weekend: we }), `${c.first_name} is goedgekeurd.`)}>Goedkeuren</button>
      )}
    </div>
  );
}
