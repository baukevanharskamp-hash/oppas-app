"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Avatar, Empty, Page, ReportButton, Section, Spinner, StatusBadge } from "@/components/ui";
import { SitterSummary } from "@/components/SitterCard";
import { GuardianDecline, watchStatus, type Watch } from "@/components/Guardian";
import { Eye } from "lucide-react";
import { formatDate, formatSlot, todayLocal } from "@/lib/domain/time";
import type { Occurrence, PublicSitter, RequestRow } from "@/lib/types";

interface Resp { sitter: PublicSitter; answer: string; occurrence_id: string | null; fit_occurrence_ids: string[]; total_count: number; over_budget: boolean }
interface BookingLite { id: string; occurrence_id: string; sitter_id: string; status: string; sitter_first_name?: string }
interface Detail {
  request: RequestRow; is_owner: boolean; occurrences: Occurrence[];
  my_match: { fit_occurrence_ids: string[]; total_count: number; over_budget: boolean } | null;
  my_responses: { answer: string; occurrence_id: string | null }[]; my_bookings: BookingLite[];
  responses: Resp[] | null; matched_count: number | null; bookings: BookingLite[] | null;
  watching?: Watch[];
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

  return (
    <Page title="Jouw verzoek" back="/">
      <Summary d={d} />
      {r.status !== "geannuleerd" && (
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
            return <div key={b.id} className="card flex items-center justify-between"><span><strong>{b.sitter_first_name}</strong> · {o && formatDate(o.date)}</span><StatusBadge status={b.status} /></div>;
          })}
          <Link href="/afspraken" className="block text-center text-sm underline">Contactgegevens staan bij Afspraken zodra de oppas bevestigt</Link>
        </Section>
      )}

      {r.status === "open" && (
        <Section title="Reacties">
          {bySitter.size === 0 ? <Empty>Nog geen reacties. Je krijgt een melding zodra iemand kan.</Empty> :
            [...bySitter.values()].map(({ s, occ }) => {
              const can = occ.includes(null) ? s.fit_occurrence_ids : occ.filter(Boolean) as string[];
              const canOpen = can.filter((id) => openOcc.some((o) => o.id === id));
              const already = activeBookings.some((b) => b.sitter_id === s.sitter.id);
              return (
                <div key={s.sitter.id} className="card space-y-3">
                  <Link href={`/oppas/${s.sitter.id}`}><SitterSummary s={s.sitter} /></Link>
                  {statOf(s.sitter.id) && <StatLine s={statOf(s.sitter.id)!} />}
                  <div className="flex flex-wrap gap-2 text-xs">
                    {r.kind === "wekelijks" && <span className="badge bg-sky/12 text-sky">Kan op {can.length} van {s.total_count} datums</span>}
                    {s.over_budget && <span className="badge bg-sun/25 text-amber-700">Boven budget</span>}
                  </div>
                  {!already && canOpen.length > 0 && (
                    <button className="btn-primary w-full" onClick={() => act(() => backend.call("choose_sitter", { p_request: r.id, p_sitter: s.sitter.id, p_occurrence_ids: null }),
                      `${s.sitter.first_name} is gevraagd. Je krijgt bericht als ${s.sitter.first_name} bevestigt.`)}>
                      Kies {s.sitter.first_name}{r.kind === "wekelijks" ? ` voor ${canOpen.length} ${canOpen.length === 1 ? "datum" : "datums"}` : ""}
                    </button>
                  )}
                </div>
              );
            })}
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

function CancelRequest({ onConfirm }: { onConfirm: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? (
    <div className="card space-y-2 text-center"><p>Weet je het zeker? Wie al bevestigd heeft krijgt bericht.</p>
      <div className="flex gap-2"><button className="btn-ghost flex-1" onClick={() => setSure(false)}>Nee</button><button className="btn-danger flex-1" onClick={onConfirm}>Ja, intrekken</button></div></div>
  ) : <button className="btn-danger w-full" onClick={() => setSure(true)}>Verzoek intrekken</button>;
}

function SitterView({ d }: { d: Detail }) {
  const { backend, act } = useApp();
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
      {d.my_match?.over_budget && <p className="card border-sun/40 bg-sun/12 text-sm">Je tarief is hoger dan het budget, maar de ouder wil je toch graag zien.</p>}

      {confirmed.length > 0 ? (
        <div className="card border-mint/30 bg-mint/12 text-center"><p className="font-semibold">Je hebt bevestigd</p><Link href="/afspraken" className="underline">Bekijk de afspraak en contactgegevens</Link></div>
      ) : proposed.length > 0 ? (
        <div className="card space-y-3 border-2 border-sun">
          <p className="font-semibold">{r.parent_first_name} heeft jou gekozen{proposed.length > 1 ? ` voor ${proposed.length} datums` : ""}!</p>
          {r.kind === "wekelijks" && <ul className="text-sm">{proposed.map((b) => <li key={b.id}>• {formatDate(d.occurrences.find((o) => o.id === b.occurrence_id)?.date ?? "")}</li>)}</ul>}
          <p className="text-sm text-ink-soft">Na bevestigen zien jullie elkaars naam, telefoon en e-mail, en krijg je het adres.</p>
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
          {answer && <p className="text-center text-sm text-ink-soft">Je antwoord: <strong>{answer === "interesse" ? "Ik kan" : "Ik kan niet"}</strong>. Je kunt het nog aanpassen.</p>}
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-ghost" onClick={() => act(() => backend.call("respond", { p_request: r.id, p_answer: "afgewezen", p_occurrence_ids: null }), "Doorgegeven. Bedankt!")}>Ik kan niet</button>
            <button className="btn-primary" disabled={r.kind === "wekelijks" && sel.length === 0}
              onClick={() => act(() => backend.call("respond", { p_request: r.id, p_answer: "interesse",
                p_occurrence_ids: r.kind === "wekelijks" && sel.length < openFit.length ? sel : null }), `${r.parent_first_name} ziet nu dat je kunt.`)}>Ik kan</button>
          </div>
        </div>
      )}
    </Page>
  );
}

/** Voor de gekoppelde ouder van een tiener-oppas: meekijken en zo nodig afzeggen. */
function GuardianView({ d }: { d: Detail }) {
  const r = d.request;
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
