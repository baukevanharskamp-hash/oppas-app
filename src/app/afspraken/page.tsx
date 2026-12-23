"use client";
import { FeeCards, FeeRequestCard } from "@/components/Fees";
import { useState } from "react";
import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { NoteButton } from "@/components/SitterNote";
import { HoursBlock } from "@/components/Hours";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Avatar, ContactButtons, Empty, Modal, Page, ReportButton, Spinner, StatusBadge } from "@/components/ui";
import { formatDate, formatSlot, slotInstants, todayLocal } from "@/lib/domain/time";
import { useBookingsWithEnd } from "@/components/ShiftEnd";
import { AddToCalendar } from "@/components/AddToCalendar";
import type { Booking } from "@/lib/types";

export default function Afspraken() {
  return <Gate><List /></Gate>;
}

function List() {
  const data = useBookingsWithEnd(useRpc<Booking[]>("my_bookings").data);
  const params = useSearchParams();
  const [tab, setTab] = useState<"komend" | "geweest">(params.get("tab") === "geweest" ? "geweest" : "komend");
  const { mode, dual } = useApp();
  const today = todayLocal();
  if (!data) return <Spinner />;
  // Met twee rollen: in oppas-modus je oppasafspraken, in ouder-modus de rest (eigen verzoeken en meekijken).
  const mine = dual ? data.filter((b) => (mode === "oppas") === (b.role === "oppas")) : data;
  const upcoming = mine.filter((b) => b.date >= today && b.status !== "afgerond");
  const past = mine.filter((b) => !(b.date >= today && b.status !== "afgerond")).reverse();
  const list = tab === "komend" ? upcoming : past;
  return (
    <Page title="Afspraken" wide>
      <div className="grid grid-cols-2 gap-1 rounded-full bg-ink/6 p-1 lg:max-w-sm">
        {(["komend", "geweest"] as const).map((t) => (
          <button key={t} className={`min-h-11 rounded-full font-bold transition ${tab === t ? "bg-card text-ink shadow-card" : "text-ink-soft"}`} onClick={() => setTab(t)}>
            {t === "komend" ? `Komend (${upcoming.length})` : `Geweest (${past.length})`}
          </button>
        ))}
      </div>
      <FeeCards />
      {list.length === 0 ? <Empty>{tab === "komend" ? "Geen komende afspraken." : "Nog niets geweest."}</Empty> : <div className="grid gap-5 lg:grid-cols-2 lg:items-start">{list.map((b) => <BookingCard key={b.id} b={b} />)}</div>}
    </Page>
  );
}

function calEvent(b: Booking, showContact: boolean) {
  const { start, end } = slotInstants(b.date, b.start_time, b.end_time);
  const kids = `${b.children_count} ${b.children_count === 1 ? "kind" : "kinderen"}${b.children_ages?.length ? ` (${b.children_ages.join(", ")} jaar)` : ""}`;
  const title = b.role === "oppas" ? `Oppassen bij ${b.parent.first_name}` : b.role === "ouder" ? `Oppas: ${b.sitter.first_name}` : `${b.sitter.first_name} past op bij ${b.parent.first_name}`;
  // Adres alleen als het voor jou al zichtbaar is (na bevestiging en afronden); anders alleen de straat.
  const location = [showContact && b.parent.house_number ? `${b.parent.street} ${b.parent.house_number}` : b.parent.street, "Muiden"].filter(Boolean).join(", ");
  const description = [kids, "Via Oppassen in de Bouvy Wijk"].join("\n");
  return { uid: b.id, title, start, end, location, description };
}

function BookingCard({ b }: { b: Booking }) {
  const { backend, act } = useApp();
  const [cancel, setCancel] = useState(false);
  const [reason, setReason] = useState("");
  const [fb, setFb] = useState(false);
  const today = todayLocal();
  const other = b.role === "ouder" ? b.sitter : b.parent;
  const live = b.status === "bevestigd" || b.status === "voorgesteld";
  const confirmed = b.status === "bevestigd" || b.status === "afgerond";
  const showContact = confirmed && b.unlocked !== false;

  return (
    <article className="card space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div><p className="text-lg font-bold">{formatDate(b.date, { long: true })}</p><p className="font-semibold">{formatSlot(b.start_time, b.end_time)}</p></div>
        <StatusBadge status={b.status} />
      </div>

      {b.role === "meekijker" && <p className="rounded-2xl bg-sky/10 p-3 text-sm">Je kijkt mee als ouder van {b.sitter.first_name}. Je kunt deze afspraak annuleren.</p>}

      <div className="flex items-center gap-3">
        <Avatar name={other.first_name} url={other.photo_url} />
        <div className="min-w-0">
          <p className="font-semibold">{b.role === "oppas" ? "Oppassen bij " : b.role === "ouder" ? "Oppas: " : `${b.sitter.first_name} past op bij `}
            {other.first_name}{showContact && other.last_name ? ` ${other.last_name}` : ""}{b.role === "ouder" && b.sitter.age ? ` (${b.sitter.age})` : ""}</p>
          <p className="text-sm text-ink-soft">
            {b.role !== "ouder" ? (b.parent.house_number ? `${b.parent.street} ${b.parent.house_number}` : `${b.parent.street} · adres na bevestiging`) : other.street}
          </p>
        </div>
      </div>

      <p className="text-sm text-ink-soft">{b.children_count} {b.children_count === 1 ? "kind" : "kinderen"}{b.children_ages?.length ? ` (${b.children_ages.join(", ")} jaar)` : ""}{b.note ? ` · “${b.note}”` : ""}</p>

      {showContact ? (
        <>
          {b.chat_open && <Link href={`/chat/${b.id}`} className="btn-ink w-full"><MessageCircle size={18} /> Chat met {other.first_name}</Link>}
          <ContactButtons phone={other.phone} email={other.email} />
          {b.role === "meekijker" && <div className="border-t border-line pt-3"><p className="mb-2 text-sm font-medium">{b.sitter.first_name}</p><ContactButtons phone={b.sitter.phone} email={b.sitter.email} /></div>}
          {b.role === "ouder" && b.sitter_guardians.length > 0 && b.sitter_guardians.map((g, i) => (
            <div key={i} className="border-t border-line pt-3"><p className="mb-2 text-sm font-medium">Ouder van {b.sitter.first_name}: {g.first_name} {g.last_name ?? ""}</p><ContactButtons phone={g.phone} email={g.email} /></div>
          ))}
        </>
      ) : confirmed ? (
        b.role === "ouder" ? <FeeRequestCard requestId={b.request_id} sitter={b.sitter.first_name} />
          : <p className="rounded-[14px] border-2 border-dashed border-ink/40 p-3 text-sm text-ink-soft">De afspraak staat. Telefoon, adres en chat komen vrij zodra {b.parent.first_name} de afspraak in de app heeft afgerond. Je krijgt dan bericht.</p>
      ) : b.status === "voorgesteld" ? (
        <p className="text-sm text-ink-soft">Wacht op bevestiging. Daarna zien jullie elkaars nummer.</p>
      ) : b.cancel_reason ? <p className="text-sm text-ink-soft">Reden: {b.cancel_reason}</p> : null}

      {(b.role === "oppas" || (live && b.date >= today)) && <NoteButton bookingId={b.id} role={b.role} hasNote={!!b.has_note} />}

      {b.status === "bevestigd" && b.date >= today && <AddToCalendar event={calEvent(b, showContact)} />}

      <HoursBlock b={b} />

      <div className="flex flex-wrap items-center gap-3">
        {live && b.date >= today && <button className="text-sm font-medium text-red-700 underline" onClick={() => setCancel(true)}>Annuleren</button>}
        {b.role === "ouder" && b.status === "afgerond" && !b.has_feedback && <button className="btn-ink min-h-10 px-4 text-sm" onClick={() => setFb(true)}>Hoe ging het?</button>}
        {b.role === "ouder" && b.has_feedback && <span className="badge bg-mint/14 text-mint">Feedback gegeven</span>}
        <span className="ml-auto"><ReportButton targetId={other.id} bookingId={b.id} /></span>
      </div>

      <Modal open={cancel} onClose={() => setCancel(false)} title="Afspraak annuleren">
        <p className="mb-2 text-sm text-ink-soft">Huisregel: meld een afzegging zo vroeg mogelijk. De ander krijgt meteen bericht.</p>
        <input className="input" placeholder="Reden (optioneel)" value={reason} onChange={(e) => setReason(e.target.value)} />
        <button className="btn-danger mt-3 w-full" onClick={async () => {
          await act(() => backend.call("cancel_booking", { p_booking: b.id, p_reason: reason }), "Afspraak geannuleerd.");
          setCancel(false);
        }}>Annuleren bevestigen</button>
      </Modal>

      <Modal open={fb} onClose={() => setFb(false)} title={`Zou je ${b.sitter.first_name} weer vragen?`}>
        <p className="mb-3 text-sm text-ink-soft">Alleen de beheerder ziet je antwoord. Er zijn geen openbare sterren.</p>
        <div className="grid grid-cols-2 gap-2">
          {[true, false].map((v) => (
            <button key={String(v)} className={v ? "btn-primary" : "btn-ghost"} onClick={async () => {
              await act(() => backend.call("give_feedback", { p_booking: b.id, p_again: v, p_comment: "" }), "Bedankt voor je feedback.");
              setFb(false);
            }}>{v ? "Ja" : "Liever niet"}</button>
          ))}
        </div>
      </Modal>
    </article>
  );
}

