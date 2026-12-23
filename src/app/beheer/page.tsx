"use client";
import { useState } from "react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Avatar, Empty, Modal, Page, SaveButton, Section, Spinner } from "@/components/ui";
import { Clock3, Flag, ThumbsDown, ThumbsUp, X, Zap } from "lucide-react";
import { showPostcode } from "@/lib/address";
import { DEMO } from "@/lib/config";

interface Overview {
  settings: { wijk_name: string; sms_enabled: boolean; sms_monthly_limit_eur: number; sms_cost_eur: number; admin_priority_minutes: number; cron_last_at?: string | null };
  streets: { id: string; name: string; active: boolean; outside?: boolean }[];
  postcodes: string[];
  invites: { id: string; token: string; label: string; for_minor: boolean; created_at: string; expires_at: string; used_at: string | null; used_by_name: string | null }[];
  members: { id: string; first_name: string; street: string; is_parent: boolean; is_sitter: boolean; is_admin: boolean; status: string; age: number; household: string; guardian_approved: boolean | null; away_until?: string | null }[];
  reports: { id: string; reason: string; created_at: string; handled_at: string | null; reporter: string | null; target: string | null; target_id: string | null }[];
  feedback: { sitter: string; parent: string; would_ask_again: boolean; comment: string; created_at: string }[];
  notifications: { last_7_days: Record<string, number>; recent: { created_at: string; channel: string; status: string; kind: string; reason: string; first_name: string }[] };
  sms: { spent_this_month: number; count_this_month: number };
}

const TABS = ["Oppassers", "Uitnodigen", "Leden", "Bijdragen", "Straten", "Meldingen", "Sms", "Feedback"] as const;

export default function Beheer() {
  return <Gate><Admin /></Gate>;
}

function Admin() {
  const { me } = useApp();
  const { data, error } = useRpc<Overview>(me?.is_admin ? "admin_overview" : null);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Oppassers");
  if (!me?.is_admin) return <Page title="Beheer" back="/"><Empty>Alleen voor de beheerder.</Empty></Page>;
  if (error) return <Page title="Beheer" back="/"><Empty>{error}</Empty></Page>;
  if (!data) return <Spinner />;
  const openReports = data.reports.filter((r) => !r.handled_at).length;
  const pending = data.members.filter((m) => m.status === "pending").length;
  return (
    <Page title="Beheer" back="/" wide>
      <Counts d={data} />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {TABS.map((t) => (
          <button key={t} className={`${tab === t ? "chip-on" : "chip"} shrink-0`} onClick={() => setTab(t)}>
            {t}{t === "Meldingen" && openReports ? ` (${openReports})` : ""}{t === "Leden" && pending ? ` (${pending})` : ""}
          </button>
        ))}
      </div>
      {tab === "Oppassers" && <SitterStats d={data} />}
      {tab === "Uitnodigen" && <Invites d={data} />}
      {tab === "Leden" && <Members d={data} />}
      {tab === "Bijdragen" && <Fees />}
      {tab === "Straten" && <><Postcodes d={data} /><Streets d={data} /></>}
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
        <p className="text-sm text-ink-soft">Iedereen kan zich ook zelf aanmelden via de website. Met een uitnodiging kun je iemand persoonlijk welkom heten; de link werkt één keer en 30 dagen lang. Tieners onder de 16 komen binnen via een uitnodiging van hun ouder.</p>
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
    <Section title={`Leden (${d.members.length})`} id="leden">
      <p className="px-1 text-xs text-ink-soft">Als beheerder zie je geen telefoonnummers, e-mail of huisnummers. Tieners onder de 16 worden goedgekeurd door hun eigen ouder.</p>
      {d.members.map((m) => (
        <div key={m.id} className="card flex items-center justify-between gap-2 text-sm">
          <span><strong>{m.first_name}</strong> ({m.age}) · {m.street}
            <span className="block text-ink-soft">{[m.is_admin && "beheerder", m.is_parent && "ouder", m.is_sitter && "oppas"].filter(Boolean).join(", ")} · {m.household}
              {m.status === "pending" ? " · wacht op goedkeuring ouder" : m.status === "paused" ? " · gepauzeerd" : ""}
              {m.away_until ? ` · zelf op pauze tot ${new Date(m.away_until).toLocaleDateString("nl-NL", { day: "numeric", month: "long" })}` : ""}</span></span>
          {m.id !== me?.id && (m.status === "paused"
            ? <button className="btn-ghost min-h-10 px-3 text-sm" onClick={() => act(() => backend.call("admin_set_status", { p_user: m.id, p_status: "active" }), "Weer actief.")}>Activeren</button>
            : <button className="btn-danger min-h-10 px-3 text-sm" onClick={() => act(() => backend.call("admin_set_status", { p_user: m.id, p_status: "paused" }), `${m.first_name} is gepauzeerd.`)}>Pauzeren</button>)}
        </div>
      ))}
    </Section>
  );
}

function Postcodes({ d }: { d: Overview }) {
  const { backend, act } = useApp();
  const [code, setCode] = useState("");
  return (
    <Section title="Postcodes van de wijk">
      <p className="px-1 text-xs text-ink-soft">Wie oppas vraagt, moet op een van deze postcodes wonen. Oppassers mogen overal wonen. Vier cijfers (1398) laat een hele reeks toe. Staat hier niets, dan beslist de straatlijst hieronder.</p>
      <div className="card flex gap-2"><input className="input uppercase" placeholder="1398 AB" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn-ink shrink-0 whitespace-nowrap" disabled={!code.trim()} onClick={async () => { await act(() => backend.call("admin_save_postcode", { p_code: code, p_add: true }), "Postcode toegevoegd."); setCode(""); }}>Voeg toe</button></div>
      {d.postcodes?.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {d.postcodes.map((c) => (
            <button key={c} className="chip" title="Verwijderen" onClick={() => act(() => backend.call("admin_save_postcode", { p_code: c, p_add: false }), "Postcode verwijderd.")}>
              {showPostcode(c)} <X size={14} />
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}

function Streets({ d }: { d: Overview }) {
  const { backend, act } = useApp();
  const [name, setName] = useState("");
  return (
    <Section title="Straten in de wijk">
      <p className="px-1 text-xs text-ink-soft">Straten komen er vanzelf bij via de adreszoeker (postcode + huisnummer). Deze lijst is de reserve als die even niet werkt. Uitgezette straten zijn niet meer te kiezen; bestaande leden houden hun straat.</p>
      <div className="card flex gap-2"><input className="input" placeholder="Straatnaam" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-ink shrink-0 whitespace-nowrap" disabled={!name.trim()} onClick={async () => { await act(() => backend.call("admin_save_street", { p_name: name, p_active: true }), "Straat toegevoegd."); setName(""); }}>Voeg toe</button></div>
      {d.streets.map((s) => (
        <label key={s.id} className="card flex items-center justify-between">
          <span className={s.active ? "" : "text-ink-soft line-through"}>{s.name}{s.outside ? " (alleen oppassen)" : ""}</span>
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
  const { backend } = useApp();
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
        <p className="text-xs text-ink-soft">Automatische ronde (herinneringen, uitgestelde meldingen, eerst je vaste oppassers): {d.settings.cron_last_at ? `laatst gedraaid op ${new Date(d.settings.cron_last_at).toLocaleString("nl-NL", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" })}.` : "nog nooit gedraaid. Stel de cron in (zie README). Tot die tijd gaan verzoeken meteen naar iedereen die past."}</p>
        <SaveButton onSave={() => backend.call("admin_update_settings", { p_wijk: wijk, p_sms_enabled: on, p_limit: Number(limit.replace(",", ".")) || 0, p_cost: Number(cost.replace(",", ".")) || 0 })} />
      </div>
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

interface Stat {
  id: string; first_name: string; photo_url?: string | null; age: number; status: string; street: string; hourly_rate: number | null;
  asked: number; said_yes: number; said_no: number; no_answer: number; chosen: number; confirmed: number; done: number;
  cancelled_by_sitter: number; declined_proposals: number; median_response_min: number | null;
  feedback_yes: number; feedback_no: number; reports: number; last_booking: string | null;
}

/** Inzicht per oppas: wie reageert snel, zegt ja, komt afspraken na en wordt weer gevraagd. */
function SitterStats({ d }: { d: Overview }) {
  const { backend } = useApp();
  const { data } = useRpc<Stat[]>("admin_sitter_stats");
  const [sort, setSort] = useState<"score" | "snel" | "tarief">("score");
  const [prio, setPrio] = useState(String(d.settings.admin_priority_minutes ?? 30));
  if (!data) return <div className="skeleton h-40" />;
  const score = (s: Stat) => (s.asked ? s.said_yes / s.asked : 0) * 40 + (s.chosen ? s.confirmed / s.chosen : 0) * 30
    + (s.feedback_yes + s.feedback_no ? s.feedback_yes / (s.feedback_yes + s.feedback_no) : 0.5) * 30
    - s.cancelled_by_sitter * 10 - s.reports * 15;
  const list = [...data].filter((s) => s.status !== "paused").sort((a, b) =>
    sort === "snel" ? (a.median_response_min ?? 1e9) - (b.median_response_min ?? 1e9)
      : sort === "tarief" ? Number(a.hourly_rate ?? 99) - Number(b.hourly_rate ?? 99) : score(b) - score(a));
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
  const fmtMin = (m: number | null) => m == null ? "–" : m < 60 ? `${m} min` : `${Math.round(m / 60)} u`;
  return (
    <>
      <div className="flex gap-2">
        {([["score", "Beste match"], ["snel", "Snelst"], ["tarief", "Goedkoopst"]] as const).map(([k, l]) => (
          <button key={k} className={sort === k ? "chip-on" : "chip"} onClick={() => setSort(k)}>{l}</button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
      {list.map((s, i) => (
        <article key={s.id} className="card space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-5 text-center text-sm font-extrabold text-ink-soft">{i + 1}</span>
            <Avatar name={s.first_name} url={s.photo_url} />
            <div className="min-w-0 flex-1">
              <p className="font-bold">{s.first_name} <span className="font-semibold text-ink-soft">· {s.age}</span></p>
              <p className="text-sm text-ink-soft">{s.street}{s.hourly_rate != null ? ` · €${Number(s.hourly_rate).toFixed(2).replace(".", ",")}/u` : ""}{s.last_booking ? ` · laatst ${s.last_booking.slice(5).split("-").reverse().join("-")}` : ""}</p>
            </div>
            {s.status === "pending" && <span className="badge bg-sun/25 text-amber-700">wacht</span>}
          </div>
          <div className="grid grid-cols-4 gap-2 text-center">
            <Kpi label="zegt ja" value={pct(s.said_yes, s.asked)} sub={`${s.said_yes}/${s.asked}`} />
            <Kpi label="komt na" value={pct(s.confirmed, s.chosen)} sub={`${s.confirmed}/${s.chosen}`} />
            <Kpi label="reactie" value={fmtMin(s.median_response_min)} sub="mediaan" />
            <Kpi label="gedaan" value={String(s.done)} sub="keer" />
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="badge bg-mint/14 text-mint"><ThumbsUp size={12} />{s.feedback_yes}</span>
            <span className="badge bg-ink/6 text-ink-soft"><ThumbsDown size={12} />{s.feedback_no}</span>
            {s.no_answer > 0 && <span className="badge bg-ink/6 text-ink-soft"><Clock3 size={12} />{s.no_answer}× geen reactie</span>}
            {s.cancelled_by_sitter > 0 && <span className="badge bg-red-500/10 text-red-600">{s.cancelled_by_sitter}× zelf afgezegd</span>}
            {s.reports > 0 && <span className="badge bg-red-500/10 text-red-600"><Flag size={12} />{s.reports} melding</span>}
          </div>
        </article>
      ))}
      </div>
      <Section title="Voorrang">
        <div className="card space-y-3">
          <p className="flex gap-2 text-sm text-ink-soft"><Zap size={18} className="shrink-0 text-coral" />Zoek jij een oppas en vraagt iemand anders tegelijk? Dan krijgen oppassers die jouw verzoek nog open hebben het andere verzoek pas later.</p>
          <label className="block"><span className="label">Minuten voorrang (0 = uit)</span><input inputMode="numeric" className="input" value={prio} onChange={(e) => setPrio(e.target.value)} /></label>
          <SaveButton onSave={() => backend.call("admin_set_priority", { p_minutes: Number(prio) || 0 })} />
        </div>
      </Section>
    </>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl bg-card-2 px-1 py-2">
      <p className="text-[17px] font-extrabold leading-tight">{value}</p>
      <p className="text-[11px] font-semibold text-ink-soft">{label}</p>
      <p className="text-[10px] text-ink-soft/70">{sub}</p>
    </div>
  );
}

interface AdminFees {
  settings: { price: number; boost: number; bunq_me: string };
  sent: number; opened: number; boosts: number; paid: number; amount: number;
  recent: { kind: "bijdrage" | "spoed"; request_id: string; created_at: string; amount: number; opened_at: string | null; paid_at: string | null; first_name: string | null; code: string }[];
}

function Fees() {
  const { backend, act } = useApp();
  const q = useRpc<AdminFees>("admin_fees");
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [zoek, setZoek] = useState("");
  if (!q.data) return <Spinner />;
  const d = q.data;
  const v = f ?? { price: String(d.settings.price).replace(".", ","), boost: String(d.settings.boost).replace(".", ","), bunq: d.settings.bunq_me };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...v, [k]: e.target.value });
  const eur = (n: number) => `€${Number(n).toFixed(2).replace(".", ",")}`;
  const num = (x: string) => Number(x.replace(",", ".")) || 0;
  const z = zoek.trim().toLowerCase();
  const list = d.recent.filter((p) => !z || p.code.includes(z) || (p.first_name ?? "").toLowerCase().includes(z));
  return (
    <Section title="Bijdragen voor de app">
      <div className="grid grid-cols-3 gap-3">
        {([["Afgerond", `${d.opened} van ${d.sent}`], ["Spoedoproepen", String(d.boosts)], ["Afgevinkt", `${d.paid} · ${eur(d.amount)}`]] as const).map(([l, n]) => (
          <div key={l} className="card p-3"><p className="font-display text-xl font-extrabold">{n}</p><p className="text-sm text-ink-soft">{l}</p></div>
        ))}
      </div>
      <div className="card space-y-3">
        <p className="text-sm text-ink-soft">Na een bevestigde afspraak rondt de ouder af met een bijdrage via bunq.me (op vertrouwen); daarna zien ouder en oppas elkaars gegevens en kunnen ze chatten. Een spoedoproep (ook oppassers buiten hun rooster een bericht) kost een eigen bedrag. In de omschrijving staan de voornaam en een code van 5 cijfers; die zoek je hieronder op om af te vinken. Jouw eigen afspraken zijn gratis. Bijdrage 0 of geen bunq.me-naam: contact meteen open en geen spoedoproep.</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="min-w-0"><span className="label">Bijdrage (€)</span><input className="input" inputMode="decimal" value={v.price} onChange={set("price")} /></label>
          <label className="min-w-0"><span className="label">Spoedoproep (€)</span><input className="input" inputMode="decimal" value={v.boost} onChange={set("boost")} /></label>
        </div>
        <label className="block"><span className="label">Jouw bunq.me-naam</span><input className="input" placeholder="bunq.me/…" value={v.bunq} onChange={set("bunq")} /></label>
        <SaveButton onSave={() => backend.call("admin_set_fee", { p_price: num(v.price), p_bunq_me: v.bunq, p_boost: num(v.boost) })} />
      </div>
      {d.recent.length > 0 && <>
        <input className="input" placeholder="Zoek op code of naam" inputMode="search" value={zoek} onChange={(e) => setZoek(e.target.value)} aria-label="Zoek op code of naam" />
        <div className="card divide-y divide-line p-0">
          {list.length === 0 && <p className="px-4 py-3 text-sm text-ink-soft">Niets gevonden.</p>}
          {list.map((p) => (
            <div key={p.kind + p.request_id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span className="min-w-0"><strong className="font-mono">{p.code}</strong> · {p.first_name ?? "?"} · {eur(p.amount)}{p.kind === "spoed" ? " · spoedoproep" : ""}
                <span className="block text-ink-soft">{new Date(p.created_at).toLocaleDateString("nl-NL")}{p.kind === "bijdrage" ? (p.opened_at ? " · afgerond" : " · nog niet afgerond") : ""}</span></span>
              <button className={p.paid_at ? "chip-on" : "chip"} onClick={() => act(() => backend.call("admin_mark_fee", { p_request: p.request_id, p_paid: !p.paid_at, p_kind: p.kind }), p.paid_at ? "Weer open gezet." : "Afgevinkt.")}>
                {p.paid_at ? "Betaald ✓" : "Afvinken"}</button>
            </div>
          ))}
        </div>
      </>}
    </Section>
  );
}

function Counts({ d }: { d: Overview }) {
  const active = d.members.filter((m) => m.status === "active");
  const tiles: [string, number, string][] = [
    ["Oppassers", active.filter((m) => m.is_sitter).length, "bg-mint"],
    ["Zoeken een oppas", active.filter((m) => m.is_parent).length, "bg-sun"],
    ["Allebei", active.filter((m) => m.is_parent && m.is_sitter).length, "bg-sky"],
    ["Wacht op ouder", d.members.filter((m) => m.status === "pending").length, "bg-card-2"],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {tiles.map(([label, n, bg]) => (
        <div key={label} className={`rounded-[18px] border-[2.5px] border-ink p-3 shadow-[var(--shadow)] ${bg}`}>
          <p className="font-display text-3xl font-extrabold leading-none">{n}</p>
          <p className="mt-1 text-sm font-semibold">{label}</p>
        </div>
      ))}
    </div>
  );
}
