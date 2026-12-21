"use client";
import { useState } from "react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Empty, Modal, Page, Section, Spinner } from "@/components/ui";
import { DEMO, FEATURE_BIJDRAGE } from "@/lib/config";

interface Overview {
  settings: { wijk_name: string; sms_enabled: boolean; sms_monthly_limit_eur: number; sms_cost_eur: number };
  streets: { id: string; name: string; active: boolean }[];
  invites: { id: string; token: string; label: string; for_minor: boolean; created_at: string; expires_at: string; used_at: string | null; used_by_name: string | null }[];
  members: { id: string; first_name: string; street: string; is_parent: boolean; is_sitter: boolean; is_admin: boolean; status: string; age: number; household: string; guardian_approved: boolean | null }[];
  reports: { id: string; reason: string; created_at: string; handled_at: string | null; reporter: string | null; target: string | null; target_id: string | null }[];
  feedback: { sitter: string; parent: string; would_ask_again: boolean; comment: string; created_at: string }[];
  notifications: { last_7_days: Record<string, number>; recent: { created_at: string; channel: string; status: string; kind: string; reason: string; first_name: string }[] };
  sms: { spent_this_month: number; count_this_month: number };
}

const TABS = ["Uitnodigen", "Leden", "Straten", "Meldingen", "Sms", "Feedback"] as const;

export default function Beheer() {
  return <Gate><Admin /></Gate>;
}

function Admin() {
  const { me } = useApp();
  const { data, error } = useRpc<Overview>(me?.is_admin ? "admin_overview" : null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Uitnodigen");
  if (!me?.is_admin) return <Page title="Beheer" back="/"><Empty>Alleen voor de beheerder.</Empty></Page>;
  if (error) return <Page title="Beheer" back="/"><Empty>{error}</Empty></Page>;
  if (!data) return <Spinner />;
  const openReports = data.reports.filter((r) => !r.handled_at).length;
  const pending = data.members.filter((m) => m.status === "pending").length;
  return (
    <Page title="Beheer" back="/">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => (
          <button key={t} className={`${tab === t ? "chip-on" : "chip"} shrink-0`} onClick={() => setTab(t)}>
            {t}{t === "Meldingen" && openReports ? ` (${openReports})` : ""}{t === "Leden" && pending ? ` (${pending})` : ""}
          </button>
        ))}
      </div>
      {tab === "Uitnodigen" && <Invites d={data} />}
      {tab === "Leden" && <Members d={data} />}
      {tab === "Straten" && <Streets d={data} />}
      {tab === "Meldingen" && <Reports d={data} />}
      {tab === "Sms" && <Sms d={data} />}
      {tab === "Feedback" && <Feedback d={data} />}
      {DEMO && <DemoTools />}
    </Page>
  );
}

function Invites({ d }: { d: Overview }) {
  const { backend, act } = useApp();
  const [label, setLabel] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const linkOf = (t: string) => `${typeof location !== "undefined" ? location.origin : ""}/uitnodiging/${t}`;
  return (
    <>
      <div className="card space-y-2">
        <p className="text-sm text-ink-soft">Eén uitnodiging per huishouden. De link werkt één keer en 30 dagen lang. Huisgenoten en tieners nodigt het huishouden daarna zelf uit.</p>
        <input className="input" placeholder="Naam huishouden, bv. Fam. de Vries" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button className="btn-primary w-full" onClick={async () => {
          const r = await act(() => backend.call<{ token: string }>("admin_create_invite", { p_label: label }), "Uitnodiging gemaakt.");
          if (r) { setLink(linkOf(r.token)); setLabel(""); }
        }}>Uitnodiging maken</button>
      </div>
      <Modal open={!!link} onClose={() => setLink(null)} title="Uitnodigingslink">
        <input readOnly className="input text-sm" value={link ?? ""} onFocus={(e) => e.target.select()} />
        <button className="btn-primary mt-3 w-full" onClick={async () => { try { if (navigator.share) await navigator.share({ url: link! }); else await navigator.clipboard.writeText(link!); } catch { /* */ } }}>Delen of kopiëren</button>
      </Modal>
      <Section title="Uitnodigingen">
        {d.invites.map((i) => (
          <div key={i.id} className="card flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0"><strong>{i.label || "Zonder naam"}</strong>{i.for_minor ? " · tiener" : ""}
              <span className="block text-ink-soft">{i.used_at ? `Gebruikt door ${i.used_by_name ?? "?"}` : new Date(i.expires_at) < new Date() ? "Verlopen" : `Open tot ${new Date(i.expires_at).toLocaleDateString("nl-NL")}`}</span></span>
            {!i.used_at && <span className="flex shrink-0 gap-2">
              <button className="underline" onClick={() => setLink(linkOf(i.token))}>Link</button>
              <button className="text-red-700 underline" onClick={() => act(() => backend.call("admin_revoke_invite", { p_id: i.id }), "Ingetrokken.")}>Intrekken</button></span>}
          </div>
        ))}
      </Section>
    </>
  );
}

function Members({ d }: { d: Overview }) {
  const { backend, act, me } = useApp();
  return (
    <Section title={`Leden (${d.members.length})`}>
      <p className="px-1 text-xs text-ink-soft">Als beheerder zie je geen telefoonnummers, e-mail of huisnummers. Tieners worden goedgekeurd door hun eigen ouder.</p>
      {d.members.map((m) => (
        <div key={m.id} className="card flex items-center justify-between gap-2 text-sm">
          <span><strong>{m.first_name}</strong> ({m.age}) · {m.street}
            <span className="block text-ink-soft">{[m.is_admin && "beheerder", m.is_parent && "ouder", m.is_sitter && "oppas"].filter(Boolean).join(", ")} · {m.household}
              {m.status === "pending" ? " · wacht op goedkeuring ouder" : m.status === "paused" ? " · gepauzeerd" : ""}</span></span>
          {m.id !== me?.id && (m.status === "paused"
            ? <button className="btn-ghost min-h-10 px-3 text-sm" onClick={() => act(() => backend.call("admin_set_status", { p_user: m.id, p_status: "active" }), "Weer actief.")}>Activeren</button>
            : <button className="btn-danger min-h-10 px-3 text-sm" onClick={() => act(() => backend.call("admin_set_status", { p_user: m.id, p_status: "paused" }), `${m.first_name} is gepauzeerd.`)}>Pauzeren</button>)}
        </div>
      ))}
    </Section>
  );
}

function Streets({ d }: { d: Overview }) {
  const { backend, act } = useApp();
  const [name, setName] = useState("");
  return (
    <Section title="Straten in de wijk">
      <p className="px-1 text-xs text-ink-soft">Bij aanmelden kiest iedereen een straat uit deze lijst. Uitgezette straten zijn niet meer te kiezen; bestaande leden houden hun straat.</p>
      <div className="card flex gap-2"><input className="input" placeholder="Straatnaam" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-ink" disabled={!name.trim()} onClick={async () => { await act(() => backend.call("admin_save_street", { p_name: name, p_active: true }), "Straat toegevoegd."); setName(""); }}>Voeg toe</button></div>
      {d.streets.map((s) => (
        <label key={s.id} className="card flex items-center justify-between">
          <span className={s.active ? "" : "text-ink-soft line-through"}>{s.name}</span>
          <input type="checkbox" className="h-6 w-6 accent-coral" checked={s.active} onChange={(e) => act(() => backend.call("admin_save_street", { p_name: s.name, p_active: e.target.checked }))} />
        </label>
      ))}
    </Section>
  );
}

function Reports({ d }: { d: Overview }) {
  const { backend, act } = useApp();
  const stats = Object.entries(d.notifications.last_7_days);
  return (
    <>
      <Section title="Meldingen van leden" id="meldingen">
        {d.reports.length === 0 ? <Empty>Geen meldingen.</Empty> : d.reports.map((r) => (
          <div key={r.id} className={`card space-y-1 text-sm ${!r.handled_at ? "border-2 border-coral" : ""}`}>
            <p className="text-ink-soft">{new Date(r.created_at).toLocaleString("nl-NL")} · van {r.reporter ?? "verwijderd account"}{r.target ? ` over ${r.target}` : ""}</p>
            <p>{r.reason}</p>
            <div className="flex gap-3">
              {!r.handled_at && <button className="underline" onClick={() => act(() => backend.call("admin_handle_report", { p_id: r.id }), "Afgehandeld.")}>Markeer als afgehandeld</button>}
              {r.target_id && !r.handled_at && <button className="text-red-700 underline" onClick={() => act(() => backend.call("admin_set_status", { p_user: r.target_id, p_status: "paused" }), "Account gepauzeerd.")}>Pauzeer {r.target}</button>}
            </div>
          </div>
        ))}
      </Section>
      <Section title="Verstuurde meldingen (7 dagen)">
        <div className="card text-sm">{stats.length === 0 ? "Nog niets verstuurd." : stats.map(([k, v]) => <p key={k}>{k.replace(":", " · ")}: <strong>{v}</strong></p>)}</div>
        <div className="card space-y-1 text-xs">{d.notifications.recent.map((n, i) => (
          <p key={i}><span className="text-ink-soft">{new Date(n.created_at).toLocaleString("nl-NL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span> {n.first_name} · {n.kind} · {n.channel} · {n.status}{n.reason ? ` (${n.reason})` : ""}</p>
        ))}</div>
      </Section>
    </>
  );
}

function Sms({ d }: { d: Overview }) {
  const { backend, act } = useApp();
  const [on, setOn] = useState(d.settings.sms_enabled);
  const [limit, setLimit] = useState(String(d.settings.sms_monthly_limit_eur));
  const [cost, setCost] = useState(String(d.settings.sms_cost_eur));
  const [wijk, setWijk] = useState(d.settings.wijk_name);
  const spent = Number(d.sms.spent_this_month), lim = Number(d.settings.sms_monthly_limit_eur);
  return (
    <Section title="Sms en instellingen">
      <div className="card space-y-3">
        <div><p className="text-sm text-ink-soft">Deze maand</p><p className="text-2xl font-bold">€{spent.toFixed(2).replace(".", ",")} <span className="text-base font-normal text-ink-soft">van €{lim.toFixed(2).replace(".", ",")} · {d.sms.count_this_month} sms</span></p>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-surface"><div className="h-full grad rounded-full" style={{ width: `${Math.min(100, lim ? (spent / lim) * 100 : 0)}%` }} /></div></div>
        <label className="flex items-center justify-between"><span>Sms versturen</span><input type="checkbox" className="h-6 w-6 accent-coral" checked={on} onChange={(e) => setOn(e.target.checked)} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">Maandlimiet (€)</span><input className="input" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} /></label>
          <label><span className="label">Kosten per sms (€)</span><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></label>
        </div>
        <label className="block"><span className="label">Naam van de wijk</span><input className="input" value={wijk} onChange={(e) => setWijk(e.target.value)} /></label>
        <p className="text-xs text-ink-soft">Sms gaat alleen als dit aan staat én de sms-dienst op de server is ingesteld (zie README). Is de limiet bereikt, dan valt de app terug op het volgende kanaal.</p>
        <button className="btn-ink w-full" onClick={() => act(() => backend.call("admin_update_settings", { p_wijk: wijk, p_sms_enabled: on, p_limit: Number(limit.replace(",", ".")) || 0, p_cost: Number(cost.replace(",", ".")) || 0 }), "Opgeslagen.")}>Opslaan</button>
      </div>
      <div className="card text-sm text-ink-soft">Verdienmodel (vrijwillige bijdrage na eerste oppas): <strong>{FEATURE_BIJDRAGE ? "aan" : "uit"}</strong>. Aanzetten gaat met een environment-variabele; zie README.</div>
    </Section>
  );
}

function Feedback({ d }: { d: Overview }) {
  return (
    <Section title="Privé feedback van ouders">
      <p className="px-1 text-xs text-ink-soft">Alleen jij ziet dit. Gebruik het om problemen vroeg te zien, niet als rapportcijfer.</p>
      {d.feedback.length === 0 ? <Empty>Nog geen feedback.</Empty> : d.feedback.map((f, i) => (
        <div key={i} className="card text-sm"><strong>{f.parent}</strong> over <strong>{f.sitter}</strong>: zou {f.would_ask_again ? "weer vragen" : "liever niet weer vragen"}{f.comment ? ` · “${f.comment}”` : ""}</div>
      ))}
    </Section>
  );
}

function DemoTools() {
  const { backend, act, refresh } = useApp();
  return (
    <Section title="Demo">
      <div className="card space-y-2">
        <p className="text-sm text-ink-soft">Spoel de tijd vooruit om de spoedregel (volgend kanaal), herinneringen en feedbackvragen te zien.</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-ghost text-sm" onClick={() => act(() => backend.timeTravel!(65), "Een uur later: spoedmeldingen verwerkt.")}>+1 uur</button>
          <button className="btn-ghost text-sm" onClick={() => act(() => backend.timeTravel!(60 * 24 * 3), "Drie dagen later: herinneringen en feedback verwerkt.")}>+3 dagen</button>
        </div>
        <button className="btn-danger w-full text-sm" onClick={async () => { await backend.reset!(); await refresh(); location.reload(); }}>Demo opnieuw beginnen</button>
      </div>
    </Section>
  );
}
