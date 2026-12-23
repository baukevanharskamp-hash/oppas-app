"use client";
import { useState } from "react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { NOTE_FIELDS } from "@/components/SitterNote";
import { Empty, Page, SaveButton, Spinner } from "@/components/ui";
import type { SitterNote } from "@/lib/types";

const EMPTY: SitterNote = { bedtime: "", food: "", house: "", emergency: "", doctor: "", health: "", other: "" };

export default function Oppasbriefje() {
  return <Gate><Load /></Gate>;
}

function Load() {
  const { me } = useApp();
  const { data, error } = useRpc<SitterNote | null>(me?.is_parent ? "my_sitter_note" : null);
  if (!me?.is_parent) return <Page title="Oppasbriefje" back="/"><Empty>Alleen ouders die een oppas zoeken kunnen een briefje maken.</Empty></Page>;
  if (error) return <Page title="Oppasbriefje" back="/"><Empty>{error}</Empty></Page>;
  if (data === undefined) return <Spinner />;
  return <Editor initial={data ?? EMPTY} />;
}

function Editor({ initial }: { initial: SitterNote }) {
  const { backend } = useApp();
  const [n, setN] = useState<SitterNote>({ ...EMPTY, ...initial });
  const [ok, setOk] = useState(!!initial.health);
  const needsOk = !!n.health.trim() && !ok;
  return (
    <Page title="Oppasbriefje" back="/">
      <p className="px-1 text-sm text-ink-soft">Vul het één keer in, dan hoef je niet elke keer alles opnieuw uit te leggen. Je oppas kan het lezen zodra de afspraak is afgerond, tot 12 uur na het oppassen. Verder ziet niemand het, ook de beheerder niet.</p>
      <div className="card space-y-4">
        {NOTE_FIELDS.map((f) => (
          <div key={f.key}>
            <label className="block"><span className="label">{f.label}</span>
              <textarea className="input min-h-20 py-2" maxLength={600} value={n[f.key]} placeholder={f.hint} onChange={(e) => setN({ ...n, [f.key]: e.target.value })} /></label>
            {f.key === "health" && n.health.trim() && (
              <label className="mt-2 flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-coral" checked={ok} onChange={(e) => setOk(e.target.checked)} />
                <span>De app mag deze gezondheidsinformatie bewaren en tonen aan mijn oppas. We wissen dit vak een jaar na je laatste wijziging. Leegmaken kan altijd.</span></label>
            )}
          </div>
        ))}
        {needsOk && <p className="text-sm font-semibold">Zet eerst het vinkje bij gezondheid, of maak dat vak leeg.</p>}
        <SaveButton className="btn-primary w-full" disabled={needsOk} okText="Oppasbriefje opgeslagen." onSave={() => backend.call("save_sitter_note", { p_note: n, p_health_ok: ok })}>Briefje opslaan</SaveButton>
        <p className="text-xs text-ink-soft">Alles leegmaken en opslaan verwijdert het briefje.</p>
      </div>
    </Page>
  );
}
