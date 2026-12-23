"use client";
import { useState } from "react";
import { Banknote, Check, CircleCheck, Clock3, Copy, Hourglass, Landmark, Send, Share2, X } from "lucide-react";
import { useApp } from "./AppProvider";
import { Modal, SaveButton } from "./ui";
import { euro } from "@/lib/domain/messages";
import { formatDate, formatSlot, slotInstants, toMinutes } from "@/lib/domain/time";
import type { Booking, Me } from "@/lib/types";

function hoursBetween(start: string, end: string) {
  let m = toMinutes(end) - toMinutes(start);
  if (m <= 0) m += 24 * 60;
  return Math.round((m / 60) * 100) / 100;
}

function waNumber(phone: string) {
  let p = phone.replace(/[^\d+]/g, "");
  if (p.startsWith("+")) p = p.slice(1); else if (p.startsWith("00")) p = p.slice(2); else if (p.startsWith("06")) p = "31" + p.slice(1);
  return p;
}

/** bunq.me-links kunnen bedrag en omschrijving meekrijgen; andere links sturen we zoals ze zijn. */
export function payLinkFor(link: string, amount: number, desc: string) {
  try {
    const u = new URL(link);
    if (u.hostname === "bunq.me" && u.pathname.split("/").filter(Boolean).length === 1) {
      return `${u.origin}${u.pathname.replace(/\/$/, "")}/${amount.toFixed(2)}/${encodeURIComponent(desc)}`;
    }
  } catch { /* geen geldige link */ }
  return link;
}

export function paymentText(b: Booking) {
  const h = b.hours!;
  const desc = `Oppas ${formatDate(b.date)}`;
  const parts = [`Hoi ${b.parent.first_name}, bedankt! Oppassen ${formatDate(b.date)} ${formatSlot(h.start_time, h.end_time)}: ${euro(h.hours, false)} uur × €${euro(h.rate)} = €${euro(h.amount)}.`];
  const link = b.sitter.pay_link ? payLinkFor(b.sitter.pay_link, Number(h.amount), desc) : "";
  if (link) parts.push(`Betalen kan via ${link}`);
  if (b.sitter.iban) parts.push(`${link ? "Of maak het over naar" : "Wil je het overmaken naar"} ${b.sitter.iban} t.n.v. ${b.sitter.first_name} ${b.sitter.last_name ?? ""}`.trim() + `, o.v.v. "${desc}"?`);
  return parts.join(" ");
}

/** Uren doorgeven, laten bevestigen en het betaalverzoek. Geld loopt nooit via de app. */
export function HoursBlock({ b }: { b: Booking }) {
  const { backend, act, me } = useApp();
  const [edit, setEdit] = useState(false);
  const [reject, setReject] = useState(false);
  const [why, setWhy] = useState("");
  const [now] = useState(() => Date.now());
  if (!(b.status === "bevestigd" || b.status === "afgerond")) return null;
  const started = slotInstants(b.date, b.start_time, b.end_time).start.getTime() <= now;
  if (!started) return null;
  const h = b.hours;
  const mySide = b.role === "ouder" ? "ouder" : "oppas";
  const submittedBySide = h ? (h.submitted_by === b.parent.id ? "ouder" : "oppas") : null;
  const otherName = mySide === "ouder" ? b.sitter.first_name : b.parent.first_name;
  const canAnswer = h?.status === "ingediend" && submittedBySide !== mySide;

  return (
    <div className="space-y-3 rounded-[22px] bg-card-2 p-4">
      <div className="flex items-center gap-2 text-[15px] font-bold"><Banknote size={18} className="text-mint" /> Uren en betalen</div>

      {!h || h.status === "afgewezen" ? (
        <>
          {h?.status === "afgewezen" && <p className="text-sm text-ink-soft">Niet akkoord{h.answer_note ? `: “${h.answer_note}”` : ""}. Pas de uren aan of overleg even.</p>}
          {!h && <p className="text-sm text-ink-soft">Geef de gewerkte uren door. {otherName} bevestigt ze, daarna {mySide === "oppas" ? "stuur je met één tik je betaalverzoek" : "krijg je een betaalverzoek"}.</p>}
          <button className="btn-primary w-full" onClick={() => setEdit(true)}><Clock3 size={18} /> Uren doorgeven</button>
        </>
      ) : (
        <>
          <div className="flex items-end justify-between">
            <div><p className="text-sm text-ink-soft">{formatSlot(h.start_time, h.end_time)} · {euro(h.hours, false)} uur × €{euro(h.rate)}</p>
              <p className="text-[28px] font-extrabold leading-none tracking-tight">€{euro(h.amount)}</p></div>
            {h.paid_at ? <span className="badge bg-mint/14 text-mint"><CircleCheck size={13} />Betaald</span>
              : h.status === "bevestigd" ? <span className="badge bg-mint/14 text-mint"><Check size={13} />Bevestigd</span>
              : <span className="badge bg-sun/25 text-amber-700"><Hourglass size={13} />Wacht op {canAnswer ? "jou" : otherName}</span>}
          </div>
          {h.note && <p className="text-sm text-ink-soft">“{h.note}”</p>}
          {canAnswer && (
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-primary" onClick={() => act(() => backend.call("answer_hours", { p_booking: b.id, p_accept: true, p_note: "" }), "Uren bevestigd.")}><Check size={18} />Klopt</button>
              <button className="btn-ghost" onClick={() => setReject(true)}><X size={18} />Klopt niet</button>
            </div>
          )}
          {h.status === "ingediend" && !canAnswer && <button className="text-sm font-semibold text-ink-soft underline" onClick={() => setEdit(true)}>Uren aanpassen</button>}
          {h.status === "bevestigd" && !h.paid_at && (mySide === "oppas" ? <SitterPay b={b} /> : <ParentPay b={b} />)}
        </>
      )}

      <HoursModal open={edit} onClose={() => setEdit(false)} b={b} defaultRate={Number(h?.rate ?? b.sitter.hourly_rate ?? me?.sitter?.hourly_rate ?? 0)} />
      <Modal open={reject} onClose={() => setReject(false)} title="Wat klopt er niet?">
        <textarea className="input min-h-24 py-3" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Bijv. we waren om 23:00 thuis" />
        <button className="btn-ink mt-3 w-full" onClick={async () => {
          const ok = await act(() => backend.call("answer_hours", { p_booking: b.id, p_accept: false, p_note: why.trim() }), `Doorgegeven aan ${otherName}.`);
          if (ok !== undefined) setReject(false);
        }}>Doorgeven</button>
      </Modal>
    </div>
  );
}

function HoursModal({ open, onClose, b, defaultRate }: { open: boolean; onClose: () => void; b: Booking; defaultRate: number }) {
  const { backend, act } = useApp();
  const [start, setStart] = useState(b.hours?.start_time.slice(0, 5) ?? b.start_time.slice(0, 5));
  const [end, setEnd] = useState(b.hours?.end_time.slice(0, 5) ?? b.end_time.slice(0, 5));
  const [rate, setRate] = useState(String(defaultRate || ""));
  const [note, setNote] = useState("");
  const hours = start && end ? hoursBetween(start, end) : 0;
  const r = Number(rate.replace(",", "."));
  return (
    <Modal open={open} onClose={onClose} title="Uren doorgeven">
      <p className="mb-3 text-sm text-ink-soft">{formatDate(b.date, { long: true })}. Afgesproken was {formatSlot(b.start_time, b.end_time)}.</p>
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">Begon om</span><input type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label><span className="label">Klaar om</span><input type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>
      <label className="mt-3 block"><span className="label">Uurtarief (€)</span><input inputMode="decimal" className="input" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
      <p className="mt-1 text-xs text-ink-soft">Een ander tarief afgesproken, bijvoorbeeld voor meer kinderen of extra taken? Pas het hier aan.</p>
      <input className="input mt-3" placeholder="Opmerking (optioneel)" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="mt-4 flex items-center justify-between rounded-2xl bg-card-2 p-4">
        <span className="text-sm text-ink-soft">{euro(hours, false)} uur × €{euro(r || 0)}</span>
        <span className="text-2xl font-extrabold">€{euro(Math.round(hours * (r || 0) * 100) / 100)}</span>
      </div>
      <button className="btn-primary mt-4 w-full" disabled={!hours || !(r >= 0) || rate === ""} onClick={async () => {
        const ok = await act(() => backend.call("submit_hours", { p_booking: b.id, p_start: start, p_end: end, p_rate: r, p_note: note.trim() }), "Uren doorgegeven. De ander krijgt een bericht.");
        if (ok !== undefined) onClose();
      }}>Doorgeven ter bevestiging</button>
    </Modal>
  );
}

function SitterPay({ b }: { b: Booking }) {
  const { backend, act, toast } = useApp();
  const text = paymentText(b);
  const hasDetails = !!(b.sitter.iban || b.sitter.pay_link);
  const copy = async (s: string, msg: string) => { try { await navigator.clipboard.writeText(s); toast(msg); } catch { /* */ } };
  return (
    <div className="space-y-2">
      {!hasDetails && <p className="rounded-2xl bg-sun/12 p-3 text-sm">Zet je IBAN of betaallink bij <a className="font-bold underline" href="/profiel#betalen">Profiel</a>, dan staat die meteen in je betaalverzoek.</p>}
      <div className="grid grid-cols-2 gap-2">
        {b.parent.phone && <a className="btn-primary" href={`https://wa.me/${waNumber(b.parent.phone)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><Send size={17} />Via WhatsApp</a>}
        <button className="btn-ghost" onClick={async () => {
          if (navigator.share) { try { await navigator.share({ text }); } catch { /* geannuleerd */ } } else copy(text, "Betaalverzoek gekopieerd.");
        }}><Share2 size={17} />Delen</button>
      </div>
      <TikkieHelper b={b} />
      <button className="w-full text-sm font-semibold text-mint underline" onClick={() => act(() => backend.call("mark_paid", { p_booking: b.id }), "Gemarkeerd als betaald.")}>Ik heb het geld ontvangen</button>
    </div>
  );
}

function ParentPay({ b }: { b: Booking }) {
  const { backend, act, toast } = useApp();
  const desc = `Oppas ${formatDate(b.date)}`;
  const link = b.sitter.pay_link ? payLinkFor(b.sitter.pay_link, Number(b.hours!.amount), desc) : "";
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-soft">Je krijgt een betaalverzoek van {b.sitter.first_name}. Je kunt ook meteen betalen:</p>
      {link && <a className="btn-primary w-full" href={link} target="_blank" rel="noopener noreferrer"><Banknote size={18} />Betalen via link</a>}
      {b.sitter.iban && (
        <button className="flex w-full items-center gap-3 rounded-2xl border border-line bg-card p-3 text-left" onClick={async () => { try { await navigator.clipboard.writeText(b.sitter.iban!); toast("IBAN gekopieerd."); } catch { /* */ } }}>
          <Landmark size={18} className="text-ink-soft" />
          <span className="min-w-0 flex-1"><span className="block font-mono text-sm font-bold">{b.sitter.iban}</span><span className="text-xs text-ink-soft">t.n.v. {b.sitter.first_name} {b.sitter.last_name ?? ""} · o.v.v. “{desc}”</span></span>
          <Copy size={16} className="text-ink-soft" />
        </button>
      )}
      <button className="btn-ghost w-full" onClick={() => act(() => backend.call("mark_paid", { p_booking: b.id }), "Gemarkeerd als betaald.")}><CircleCheck size={18} />Ik heb betaald</button>
    </div>
  );
}

/** Betaalgegevens van de oppas (alleen zichtbaar voor wie een bevestigde afspraak met je heeft). */
export function PaymentSettings({ me }: { me: Me }) {
  const { backend } = useApp();
  const [iban, setIban] = useState(me.iban ?? "");
  const [link, setLink] = useState(me.pay_link ?? "");
  return (
    <div className="card space-y-3" id="betalen">
      <p className="text-sm text-ink-soft">Na het oppassen geef je de uren door en stuur je met één tik een betaalverzoek. Het geld gaat rechtstreeks naar jou; de app rekent niets. Alleen wie een bevestigde afspraak met je heeft ziet dit.</p>
      <label className="block"><span className="label">IBAN</span><input className="input font-mono" value={iban} onChange={(e) => setIban(e.target.value)} placeholder="NL00 BANK 0123 4567 89" autoComplete="off" /></label>
      <label className="block"><span className="label">Vaste betaallink (optioneel)</span><input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://bunq.me/jouwnaam" /></label>
      <p className="text-xs text-ink-soft">Een bunq.me-link krijgt automatisch het bedrag mee. Tikkie maak je per keer in de Tikkie-app; de app kopieert het bedrag voor je.</p>
      <SaveButton okText="Betaalgegevens opgeslagen." onSave={() => backend.call("set_payment_details", { p_iban: iban, p_pay_link: link.trim() })} />
    </div>
  );
}

/** Hulp voor Tikkie of een bankapp: bedrag en omschrijving staan klaar om over te nemen. */
function TikkieHelper({ b }: { b: Booking }) {
  const { toast } = useApp();
  const [open, setOpen] = useState(false);
  const amount = euro(Number(b.hours!.amount));
  const desc = `Oppas ${formatDate(b.date)}`;
  const copy = async (s: string, what: string) => { try { await navigator.clipboard.writeText(s); toast(`${what} gekopieerd.`); } catch { /* */ } };
  return (
    <>
      <button className="btn-ghost w-full" onClick={() => setOpen(true)}><Banknote size={17} />Betaalverzoek via Tikkie of je bankapp</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Betaalverzoek maken">
        <p className="mb-4 text-sm text-ink-soft">Tikkie en bankapps laten andere apps geen verzoek voor je aanmaken. Daarom staat alles hier klaar: tik op een regel om te kopiëren en plak het in je app.</p>
        <div className="overflow-hidden rounded-[22px] border border-line bg-card shadow-card">
          <div className="grad px-5 pb-6 pt-5 text-center text-white">
            <p className="text-sm font-semibold text-white/80">Zo vul je het in</p>
            <button className="mt-1 text-[44px] font-extrabold leading-none tracking-tight" onClick={() => copy(amount, "Bedrag")}>€{amount}</button>
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-white/80"><Copy size={12} />tik om te kopiëren</p>
          </div>
          <button className="flex w-full items-center gap-3 border-b border-line px-5 py-4 text-left" onClick={() => copy(desc, "Omschrijving")}>
            <span className="flex-1"><span className="block text-xs font-semibold text-ink-soft">Omschrijving</span><span className="font-bold">{desc}</span></span><Copy size={16} className="text-ink-soft" />
          </button>
          <div className="flex items-center gap-3 px-5 py-4">
            <span className="flex-1"><span className="block text-xs font-semibold text-ink-soft">Sturen naar</span><span className="font-bold">{b.parent.first_name} {b.parent.last_name ?? ""}</span></span>
          </div>
        </div>
        <ol className="mt-4 space-y-2 text-sm">
          <li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-bg">1</span>Tik op het bedrag hierboven om het te kopiëren.</li>
          <li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-bg">2</span>Open Tikkie of de betaalverzoek-functie van je bank en plak het bedrag. Doe hetzelfde met de omschrijving.</li>
          <li className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-bg">3</span>Deel de link met {b.parent.first_name}, bijvoorbeeld via WhatsApp.</li>
        </ol>
        <a className="btn-primary mt-4 w-full" href="https://tikkie.me" target="_blank" rel="noopener noreferrer" onClick={() => copy(amount, "Bedrag")}>Kopieer bedrag en open Tikkie</a>
        <p className="mt-2 text-center text-xs text-ink-soft">Heb je bunq? Zet je bunq.me-link bij Profiel, dan gaat het bedrag er vanzelf in.</p>
      </Modal>
    </>
  );
}
