"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Avatar, Empty, Page, ReportButton, SaveButton, Section, Spinner, StatusBadge } from "@/components/ui";
import { SitterSummary } from "@/components/SitterCard";
import { GuardianDecline, watchStatus, type Watch } from "@/components/Guardian";
import { ChevronLeft, ChevronRight, Eye, Megaphone, Pencil } from "lucide-react";
import { RateAdvice } from "@/components/RateHelp";
import { ShiftEnd, clock, useShiftEnds } from "@/components/ShiftEnd";
import { TaskList, TaskPicker } from "@/components/Tasks";
import { bunqLink } from "@/components/Fees";
import { formatDate, formatSlot, fromMinutes, localParts, relativeDay, todayLocal } from "@/lib/domain/time";
import type { Occurrence, PublicSitter, RequestRow } from "@/lib/types";

interface Resp { sitter: PublicSitter; answer: string; occurrence_id: string | null; fit_occurrence_ids: string[]; total_count: number; over_budget: boolean }
interface BookingLite { id: string; occurrence_id: string; sitter_id: string; status: string; sitter_first_name?: string }
interface Detail {
  request: RequestRow; is_owner: boolean; occurrences: Occurrence[];
  my_match: { fit_occurrence_ids: string[]; total_count: number; over_budget: boolean } | null;
  my_responses: { answer: string; occurrence_id: string | null }[]; my_bookings: BookingLite[];
  responses: Resp[] | null; matched_count: number | null; bookings: BookingLite[] | null;
  /** Voornamen van wie eerst gevraagd is, zolang de rest nog wacht. */
  first_asked?: string[] | null;
  watching?: Watch[];
  boost?: { created_at: string; reached: number | null } | null;
}

export default function RequestPage() {
  return <Gate><RequestDetail /></Gate>;
}

function RequestDetail() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useRpc<Detail | null>("get_request", { p_request: id });
  if (error) return <Page title="Verzoek" back="/"><Empty>{error}</Empty></Page>;
  if (data === undefined) return <Spinner />;
  if (data === null) return <Page title="Verzoek" back="/"><Empty>Dit verzoek bestaat niet (meer) of is niet voor jou.</Empty></Page>;
  if (data.is_owner) return <OwnerView d={data} />;
  if (!data.my_match && data.watching?.length) return <GuardianView d={data} />;
  if (!data.my_match && !data.my_bookings.length) return (
    <Page title="Oppasverzoek" back="/"><Summary d={data} />
      <Empty>Dit verzoek is niet aan jou gestuurd, dus je kunt er niet op reageren.</Empty></Page>
  );
  return <SitterView d={data} />;
}

function Summary({ d }: { d: Detail }) {
  const r = d.request;
  return (
    <div className="card space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-lg font-bold">{formatDate(r.start_date, { long: true })}</span>
        <StatusBadge status={r.status} />
      </div>
      <p className="text-2xl font-extrabold">{formatSlot(r.start_time, r.end_time)}</p>
      {r.kind === "wekelijks" && <p className="text-sm">Elke week t/m {formatDate(r.series_end_date!)} ({d.occurrences.length} datums)</p>}
      <p className="text-sm text-ink-soft">
        {r.children_count} {r.children_count === 1 ? "kind" : "kinderen"}{r.children_ages.length ? ` (${r.children_ages.join(", ")} jaar)` : ""}
        {r.budget_per_hour != null ? ` · budget €${Number(r.budget_per_hour).toFixed(2).replace(".", ",")}/uur` : ""}
        {` · oppas ${r.min_sitter_age}+`}
      </p>
      {r.is_urgent && <span className="badge bg-coral text-white">Spoed</span>}
      {!!r.tasks?.length && <div className="pt-2"><p className="mb-1 text-sm font-semibold">Wat de oppas kan verwachten</p><TaskList tasks={r.tasks} /></div>}
      {r.note && <p className="mt-2 rounded-2xl bg-surface p-3 text-sm">“{r.note}”</p>}
    </div>
  );
}

function OwnerView({ d }: { d: Detail }) {
  const { backend, act, me } = useApp();
  const r = d.request;
  const today = todayLocal();
  const bySitter = new Map<string, { s: Resp; occ: (string | null)[] }>();
  for (const x of d.responses ?? []) {
    if (x.answer !== "interesse") continue;
    const e = bySitter.get(x.sitter.id) ?? { s: x, occ: [] };
    e.occ.push(x.occurrence_id);
    bySitter.set(x.sitter.id, e);
  }
  const declined = new Set((d.responses ?? []).filter((x) => x.answer === "afgewezen").map((x) => x.sitter.id)).size;
  const activeBookings = (d.bookings ?? []).filter((b) => b.status !== "geannuleerd");
  const openOcc = d.occurrences.filter((o) => o.status === "open" && o.date >= today);
  const stats = useRpc<AdminStat[]>(me?.is_admin ? "admin_sitter_stats" : null).data;
  const statOf = (id: string) => stats?.find((x) => x.id === id);
  const [editing, setEditing] = useState(false);
  const [idx, setIdx] = useState(0);
  const ends = useShiftEnds();
  const list = [...bySitter.values()];
  const cur = list.length ? list[Math.min(idx, list.length - 1)] : null;
  const hasConfirmed = activeBookings.some((b) => b.status === "bevestigd" || b.status === "afgerond");

  return (
    <Page title="Jouw verzoek" back="/">
      {editing ? <EditRequest d={d} locked={hasConfirmed} onDone={() => setEditing(false)} /> : <Summary d={d} />}
      {r.status === "open" && !editing && (
        <button className="btn-ghost w-full" onClick={() => setEditing(true)}><Pencil size={16} /> Verzoek aanpassen</button>
      )}
      {r.status === "open" && r.regulars_until && (
        <div className="card space-y-3 bg-sun/20">
          <p className="text-sm"><strong className="block font-display text-[16px]">Eerst gevraagd: {(d.first_asked ?? []).join(", ")}</strong>
            Is er {until(r.regulars_until)} nog niemand die kan, dan vraagt de app vanzelf de andere oppassers die passen.</p>
          <button className="btn-ghost w-full" onClick={() => act(() => backend.call("open_to_all", { p_request: r.id }), "Je verzoek gaat nu naar iedereen die past.")}>Vraag nu ook de rest</button>
        </div>
      )}
      {r.status !== "geannuleerd" && !(r.status === "open" && r.regulars_until) && (
        <p className="px-1 text-sm text-ink-soft">
          {d.matched_count ? `${d.matched_count} ${d.matched_count === 1 ? "buur past" : "buren passen"} bij dit verzoek en ${d.matched_count === 1 ? "heeft" : "hebben"} een melding gekregen.` :
            "Er is nog niemand die past. Pas tijd, budget of minimale leeftijd aan, of vraag het later opnieuw."}
          {declined ? ` ${declined} kan niet.` : ""}
        </p>
      )}

      {activeBookings.length > 0 && (
        <Section title="Gekozen">
          {activeBookings.map((b) => {
            const o = d.occurrences.find((x) => x.id === b.occurrence_id);
            return <div key={b.id} className="card flex items-center justify-between"><span><strong>{b.sitter_first_name}</strong> · {o && formatDate(o.date)}{ends.find(r.id, b.sitter_id) ? ` · tot ${clock(ends.find(r.id, b.sitter_id)!)} uur` : ""}</span><StatusBadge status={b.status} /></div>;
          })}
          <Link href="/afspraken" className="block text-center text-sm underline">Bevestigt de oppas, dan rond je de afspraak af bij Afspraken en zie je het nummer</Link>
        </Section>
      )}

      {r.status === "open" && (
        <Section title="Reacties">
          {!cur ? <Empty>Nog geen reacties. Je krijgt een melding zodra iemand kan.</Empty> : (() => {
            const { s: x, occ } = cur;
            const can = occ.includes(null) ? x.fit_occurrence_ids : occ.filter(Boolean) as string[];
            const canOpen = can.filter((id) => openOcc.some((o) => o.id === id));
            const already = activeBookings.some((b) => b.sitter_id === x.sitter.id);
            const pos = Math.min(idx, list.length - 1);
            return (
              <div className="card space-y-3">
                {list.length > 1 && (
                  <div className="flex items-center justify-between text-sm font-semibold text-ink-soft">
                    <button className="btn-ghost min-h-9 px-3" disabled={pos === 0} onClick={() => setIdx(pos - 1)} aria-label="Vorige"><ChevronLeft size={16} /></button>
                    <span>{pos + 1} van {list.length} · beste match eerst</span>
                    <button className="btn-ghost min-h-9 px-3" disabled={pos === list.length - 1} onClick={() => setIdx(pos + 1)} aria-label="Volgende"><ChevronRight size={16} /></button>
                  </div>
                )}
                <Link href={`/oppas/${x.sitter.id}`}><SitterSummary s={x.sitter} /></Link>
                {statOf(x.sitter.id) && <StatLine s={statOf(x.sitter.id)!} />}
                <div className="flex flex-wrap gap-2 text-xs">
                  {r.kind === "wekelijks" && <span className="badge bg-sky/12 text-sky">Kan op {can.length} van {x.total_count} datums</span>}
                  {ends.find(r.id, x.sitter.id) && ends.find(r.id, x.sitter.id) !== r.end_time && <span className="badge bg-sun/25 text-amber-700">Kan tot {clock(ends.find(r.id, x.sitter.id)!)} uur</span>}
                  {x.over_budget && <span className="badge bg-sun/25 text-amber-700">Boven budget</span>}
                </div>
                {!already && canOpen.length > 0 && (
                  <div className={list.length > 1 && pos < list.length - 1 ? "grid grid-cols-2 gap-2" : ""}>
                    {list.length > 1 && pos < list.length - 1 && <button className="btn-ghost" onClick={() => setIdx(pos + 1)}>Volgende</button>}
                    <button className="btn-primary w-full" onClick={() => act(() => backend.call("choose_sitter", { p_request: r.id, p_sitter: x.sitter.id, p_occurrence_ids: null }),
                      `${x.sitter.first_name} is gevraagd. Je krijgt bericht als ${x.sitter.first_name} bevestigt.`)}>
                      Kies {x.sitter.first_name}{r.kind === "wekelijks" ? ` (${canOpen.length})` : ""}
                    </button>
                  </div>
                )}
                {already && <p className="text-center text-sm font-semibold text-mint">Gekozen. Wacht op bevestiging.</p>}
              </div>
            );
          })()}
          {list.length > 1 && <p className="px-1 text-xs text-ink-soft">Je ziet de reacties één voor één. Telefoon en adres zie je pas van de oppas die je kiest, als die bevestigt en jij de afspraak afrondt.</p>}
          {list.length === 0 && openOcc.length > 0 && <BoostCard requestId={r.id} sent={d.boost} />}
        </Section>
      )}

      {r.kind === "wekelijks" && (
        <Section title="Datums">
          {d.occurrences.map((o) => (
            <div key={o.id} className="card flex items-center justify-between gap-2">
              <span>{formatDate(o.date)}</span>
              <span className="flex items-center gap-2"><StatusBadge status={o.status} />
                {o.status !== "geannuleerd" && o.date >= today && <button className="text-sm underline" onClick={() => act(() => backend.call("cancel_occurrence", { p_occurrence: o.id }), "Datum geannuleerd.")}>Annuleer</button>}
              </span>
            </div>
          ))}
        </Section>
      )}

      {r.status !== "geannuleerd" && (
        <CancelRequest onConfirm={() => act(() => backend.call("cancel_request", { p_request: r.id }), "Verzoek ingetrokken.")} />
      )}
    </Page>
  );
}

/** "vandaag om 21:30" */
function until(at: string) {
  const { date, minutes } = localParts(new Date(at));
  return `${relativeDay(date)} om ${fromMinutes(minutes)}`;
}

/** Spoedoproep: zeldzaam en bewust, zodat oppassers niet te vaak gestoord worden. */
function BoostCard({ requestId, sent }: { requestId: string; sent?: { reached: number | null } | null }) {
  const { backend, act, refresh } = useApp();
  const offer = useRpc<{ amount: number; bunq_me: string; first_name: string; available: boolean; sent: boolean; code: string | null; reached: number | null } | null>("boost_offer", { p_request: requestId });
  const [open, setOpen] = useState(false);
  const o = offer.data;
  if (sent || o?.sent) {
    const n = sent?.reached ?? o?.reached;
    return <p className="flex items-center gap-2 rounded-[14px] border-2 border-dashed border-ink/40 p-3 text-sm text-ink-soft"><Megaphone size={16} className="shrink-0" />
      Spoedoproep verstuurd{n != null ? ` naar ${n} ${n === 1 ? "oppasser" : "oppassers"} buiten hun rooster` : ""}. Je krijgt bericht als iemand kan.</p>;
  }
  if (!o?.available) return null;
  const eur = `€${Number(o.amount).toFixed(2).replace(".", ",")}`;
  if (!open) return <button className="w-full text-sm font-semibold text-ink-soft underline" onClick={() => setOpen(true)}>Echt dringend? Over de spoedoproep</button>;
  return (
    <div className="card space-y-2">
      <p className="flex items-center gap-2 font-display font-extrabold"><Megaphone size={18} /> Spoedoproep</p>
      <p className="text-sm">Oppassers krijgen alleen een bericht als het in hun rooster past. Zo worden ze niet te vaak gestoord. Is het echt dringend? Dan kun je één keer per verzoek ook de oppassers vragen bij wie het buiten hun rooster valt.</p>
      <p className="text-sm text-ink-soft">Zo&apos;n oproep kost {eur}. Dat houdt het voor uitzonderingen, zodat oppassers niet aan het lijntje worden gehouden. Stille uren en de regels voor tieners blijven gelden.</p>
      <button className="btn-primary w-full" onClick={async () => {
        const b = await act(() => backend.call<{ code: string }>("boost_request", { p_request: requestId }), "Spoedoproep verstuurd.");
        if (b?.code) window.open(bunqLink(o.bunq_me, Number(o.amount), `Oppas-app ${o.first_name} ${b.code}`), "_blank", "noopener");
        await refresh();
      }}>Verstuur spoedoproep ({eur} via bunq.me)</button>
      <button className="w-full text-sm text-ink-soft underline" onClick={() => setOpen(false)}>Toch niet</button>
    </div>
  );
}

/** Verzoek aanpassen. Andere tijd: wie al reageerde, krijgt bericht en reageert opnieuw. */
function EditRequest({ d, locked, onDone }: { d: Detail; locked: boolean; onDone: () => void }) {
  const { backend } = useApp();
  const r = d.request;
  const [f, setF] = useState({ start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5), note: r.note, kids: r.children_count,
    ages: r.children_ages.join(", "), budget: r.budget_per_hour != null ? String(r.budget_per_hour).replace(".", ",") : "" });
  const [tasks, setTasks] = useState<string[]>(r.tasks ?? []);
  const retime = f.start !== r.start_time.slice(0, 5) || f.end !== r.end_time.slice(0, 5);
  function save() {
    return backend.call("update_request", {
      p_request: r.id, p_start_time: f.start, p_end_time: f.end, p_note: f.note, p_tasks: tasks, p_children_count: f.kids,
      p_children_ages: f.ages.split(/[,\s]+/).map((x) => parseInt(x)).filter((x) => !isNaN(x) && x >= 0 && x < 18),
      p_budget: f.budget ? Number(f.budget.replace(",", ".")) : null, p_allow_over_budget: r.allow_over_budget, p_min_age: r.min_sitter_age,
    });
  }
  return (
    <div className="card space-y-3">
      <p className="font-display font-extrabold">Verzoek aanpassen</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 text-sm">Van<input type="time" step={900} className="input mt-1" disabled={locked} value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
        <label className="min-w-0 text-sm">Tot<input type="time" step={900} className="input mt-1" disabled={locked} value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></label>
      </div>
      {locked ? <p className="text-xs text-ink-soft">Er staat al een afspraak, dus de tijd blijft zo.</p>
        : retime && <p className="text-xs text-ink-soft">Andere tijd: wie al reageerde, moet opnieuw laten weten of het past.</p>}
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><span className="label">Kinderen</span><input className="input" inputMode="numeric" value={f.kids} onChange={(e) => setF({ ...f, kids: Math.max(1, Math.min(8, Number(e.target.value) || 1)) })} /></label>
        <label className="min-w-0"><span className="label">Leeftijden</span><input className="input" placeholder="bv. 3, 7" value={f.ages} onChange={(e) => setF({ ...f, ages: e.target.value })} /></label>
      </div>
      <label className="block"><span className="label">Budget per uur (€)</span><input className="input" inputMode="decimal" disabled={locked} value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} /></label>
      <div><span className="label">Wat doet de oppas?</span><TaskPicker value={tasks} onChange={setTasks} /></div>
      <label className="block"><span className="label">Notitie voor de oppas</span><textarea className="input min-h-20 py-2" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      <div className="grid grid-cols-2 gap-2"><button className="btn-ghost" onClick={onDone}>Annuleren</button><SaveButton className="btn-primary w-full" onSave={save} onSaved={onDone}
        okText={retime ? "Aangepast. Passende oppassers krijgen bericht en reageren opnieuw." : "Aangepast. Wie reageerde, krijgt bericht."} /></div>
    </div>
  );
}

function CancelRequest({ onConfirm }: { onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <div className="card space-y-2 text-center"><p>Weet je het zeker? Wie al bevestigd heeft krijgt bericht.</p>
      <div className="flex gap-2"><button className="btn-ghost flex-1" onClick={() => setSure(false)}>Nee</button><button className="btn-danger flex-1" onClick={onConfirm}>Ja, intrekken</button></div></div>
  ) : <button className="btn-danger w-full" onClick={() => setSure(true)}>Verzoek intrekken</button>;
}

function SitterView({ d }: { d: Detail }) {
  const { me, backend, act } = useApp();
  const [until, setUntil] = useState<string | null>(null);
  const ends = useShiftEnds();
  const agreed = me ? ends.find(d.request.id, me.id) : undefined;
  const r = d.request;
  const today = todayLocal();
  const fit = d.my_match?.fit_occurrence_ids ?? [];
  const openFit = d.occurrences.filter((o) => fit.includes(o.id) && o.status === "open" && o.date >= today);
  const [picked, setPicked] = useState<string[] | null>(null);
  const sel = picked ?? openFit.map((o) => o.id);
  const proposed = d.my_bookings.filter((b) => b.status === "voorgesteld");
  const confirmed = d.my_bookings.filter((b) => b.status === "bevestigd" || b.status === "afgerond");
  const answer = d.my_responses[0]?.answer;

  return (
    <Page title="Oppasverzoek" back="/">
      <div className="flex items-center gap-3 px-1"><Avatar name={r.parent_first_name ?? "?"} url={r.parent_photo_url} />
        <div><p className="font-semibold">{r.parent_first_name}</p><p className="text-sm text-ink-soft">{r.street} · huisnummer volgt na bevestiging</p></div>
        <span className="ml-auto"><ReportButton targetId={r.parent_id} /></span></div>
      <Summary d={d} />
      {me && (
        <details className="card py-3 text-sm">
          <summary className="cursor-pointer font-bold">Wat is een gebruikelijk tarief hiervoor?</summary>
          <div className="mt-3"><RateAdvice age={me.age} kids={r.children_count} tasks={r.tasks ?? []} /></div>
        </details>
      )}
      {d.my_match?.over_budget && <p className="card border-sun/40 bg-sun/12 text-sm">Je tarief is hoger dan het budget, maar de ouder wil je toch graag zien.</p>}

      {confirmed.length > 0 ? (
        <div className="card border-mint/30 bg-mint/12 text-center"><p className="font-semibold">Je hebt bevestigd</p><Link href="/afspraken" className="underline">Bekijk de afspraak en contactgegevens</Link></div>
      ) : proposed.length > 0 ? (
        <div className="card space-y-3 border-2 border-sun">
          <p className="font-semibold">{r.parent_first_name} heeft jou gekozen{proposed.length > 1 ? ` voor ${proposed.length} datums` : ""}!</p>
          {agreed && <p className="text-sm">Jij past op tot <strong>{clock(agreed)} uur</strong>.</p>}
          {r.kind === "wekelijks" && <ul className="text-sm">{proposed.map((b) => <li key={b.id}>• {formatDate(d.occurrences.find((o) => o.id === b.occurrence_id)?.date ?? "")}</li>)}</ul>}
          <p className="text-sm text-ink-soft">Bevestig je, dan rondt {r.parent_first_name} de afspraak af. Daarna zien jullie elkaars naam, telefoon en e-mail, krijg je het adres en kunnen jullie chatten.</p>
          <button className="btn-primary w-full" onClick={() => act(() => backend.call("confirm_bookings", { p_request: r.id }), "Bevestigd! Je vindt alles bij Afspraken.")}>Bevestigen</button>
          <button className="btn-ghost w-full" onClick={() => act(() => backend.call("decline_proposal", { p_request: r.id }), "Doorgegeven dat je toch niet kunt.")}>Toch niet</button>
        </div>
      ) : r.status !== "open" ? (
        <Empty>Dit verzoek is al ingevuld. Bedankt voor je reactie!</Empty>
      ) : (
        <div className="card space-y-3">
          {r.kind === "wekelijks" && openFit.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-medium">Je kunt op {fit.length} van de {d.my_match?.total_count} datums. Op welke wil je?</p>
              <div className="flex flex-wrap gap-2">
                {openFit.map((o) => (
                  <button key={o.id} className={sel.includes(o.id) ? "chip-on" : "chip"}
                    onClick={() => setPicked(sel.includes(o.id) ? sel.filter((x) => x !== o.id) : [...sel, o.id])}>{formatDate(o.date)}</button>
                ))}
              </div>
            </div>
          )}
          {me && <ShiftEnd requestId={r.id} sitterId={me.id} start={r.start_time} end={r.end_time} onChange={setUntil} />}
          {answer && <p className="text-center text-sm text-ink-soft">Je antwoord: <strong>{answer === "interesse" ? "Ik kan" : "Ik kan niet"}</strong>. Je kunt het nog aanpassen.</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={() => act(() => backend.call("respond", { p_request: r.id, p_answer: "afgewezen", p_occurrence_ids: null }), "Doorgegeven. Bedankt!")}>Ik kan niet</button>
            <button className="btn-primary" disabled={r.kind === "wekelijks" && sel.length === 0}
              onClick={() => act(async () => {
                if (until && me) await backend.call("set_shift_end", { p_request: r.id, p_sitter: me.id, p_end: until });
                return backend.call("respond", { p_request: r.id, p_answer: "interesse",
                  p_occurrence_ids: r.kind === "wekelijks" && sel.length < openFit.length ? sel : null });
              }, `${r.parent_first_name} ziet nu dat je kunt.`)}>Ik kan</button>
          </div>
        </div>
      )}
    </Page>
  );
}

/** Voor de gekoppelde ouder van een tiener-oppas: meekijken en zo nodig afzeggen. */
function GuardianView({ d }: { d: Detail }) {
  const r = d.request;
  const { me } = useApp();
  return (
    <Page title="Meekijken" subtitle="Verzoek aan je kind" back="/kinderen">
      <div className="flex items-center gap-3 px-1"><Avatar name={r.parent_first_name ?? "?"} url={r.parent_photo_url} />
        <div><p className="font-bold">{r.parent_first_name}</p><p className="text-sm text-ink-soft">{r.street}</p></div>
        <span className="ml-auto"><ReportButton targetId={r.parent_id} /></span></div>
      <Summary d={d} />
      {d.watching!.map((w) => {
        const [label, cls] = watchStatus(w);
        return (
          <div key={w.minor_id} className="card space-y-3">
            <div className="flex items-center gap-3"><span className="icon-tile bg-violet/12 text-violet"><Eye size={20} /></span>
              <span className={`badge ${cls}`}>{label}</span></div>
            <p className="text-sm text-ink-soft">Je krijgt een kopie van elk bericht dat {w.first_name} krijgt. {w.confirmed ? "Annuleren kan bij Afspraken." : `Wil je niet dat ${w.first_name} hier oppast? Zeg dan af namens ${w.first_name}.`}</p>
            {!w.confirmed && !w.proposed && w.answer !== "afgewezen" && r.status === "open" && (me?.children.find((c) => c.minor_id === w.minor_id)?.age ?? 16) < 16 &&
              <ShiftEnd requestId={r.id} sitterId={w.minor_id} name={w.first_name} start={r.start_time} end={r.end_time} />}
            {w.confirmed ? <Link href="/afspraken" className="btn-ghost w-full">Naar de afspraak</Link>
              : w.answer !== "afgewezen" && r.status === "open" && <GuardianDecline requestId={r.id} minorId={w.minor_id} name={w.first_name} />}
          </div>
        );
      })}
    </Page>
  );
}

interface AdminStat { id: string; asked: number; said_yes: number; chosen: number; confirmed: number; done: number; median_response_min: number | null; feedback_yes: number; feedback_no: number; cancelled_by_sitter: number }

/** Alleen voor de beheerder: kort inzicht bij het kiezen. */
function StatLine({ s }: { s: AdminStat }) {
  const items = [
    `${s.done}× opgepast`,
    s.chosen ? `komt ${Math.round((s.confirmed / s.chosen) * 100)}% na` : null,
    s.median_response_min != null ? `reageert in ~${s.median_response_min < 60 ? `${s.median_response_min} min` : `${Math.round(s.median_response_min / 60)} u`}` : null,
    s.feedback_yes + s.feedback_no ? `${s.feedback_yes}/${s.feedback_yes + s.feedback_no} zou weer vragen` : null,
    s.cancelled_by_sitter ? `${s.cancelled_by_sitter}× afgezegd` : null,
  ].filter(Boolean);
  return <p className="rounded-xl bg-violet/8 px-3 py-2 text-xs font-semibold text-violet">Beheer: {items.join(" · ")}</p>;
}
