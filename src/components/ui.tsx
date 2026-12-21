"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { createPortal } from "react-dom";
import {
  CalendarDays, ChevronLeft, Clock3, Flag, Home, Mail, MessageCircle, MessageSquareText, Phone, Plus, UserRound, X,
} from "lucide-react";
import { useApp } from "./AppProvider";

export function Page({ title, subtitle, back, children, action, hero }: {
  title: string; subtitle?: string; back?: string; children: React.ReactNode; action?: React.ReactNode; hero?: React.ReactNode;
}) {
  return (
    <div className="relative mx-auto min-h-dvh max-w-xl pb-36">
      <div className="glow pointer-events-none absolute inset-x-0 top-0 h-72" aria-hidden />
      <header className="sticky top-0 z-30 px-5 pb-3 pt-[max(env(safe-area-inset-top),14px)]">
        <div className="absolute inset-0 -z-10 bg-bg/70 backdrop-blur-xl [mask-image:linear-gradient(to_bottom,black_70%,transparent)]" />
        <div className="flex items-center gap-3">
          {back && (
            <Link href={back} aria-label="Terug" className="pressable -ml-1 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card shadow-card">
              <ChevronLeft size={22} strokeWidth={2.4} />
            </Link>
          )}
          <div className="min-w-0 flex-1">
            {subtitle && <p className="truncate text-[13px] font-semibold text-ink-soft">{subtitle}</p>}
            <h1 className="truncate text-[28px] font-extrabold leading-tight tracking-[-0.03em]">{title}</h1>
          </div>
          {action}
        </div>
      </header>
      <main className="rise relative space-y-5 px-5">{hero}{children}</main>
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-5 pt-24" aria-busy="true" aria-label={label ?? "Laden"}>
      <div className="skeleton h-9 w-2/3" />
      <div className="skeleton h-32" />
      <div className="skeleton h-20" />
      <div className="skeleton h-20" />
      {label && <p className="pt-2 text-center text-sm font-medium text-ink-soft">{label}</p>}
    </div>
  );
}

export function Empty({ children, icon }: { children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-[28px] border border-dashed border-line px-6 py-8 text-center text-[15px] text-ink-soft">
      {icon && <span className="icon-tile bg-card-2 text-ink-soft">{icon}</span>}
      {children}
    </div>
  );
}

export function Section({ title, children, id, action }: { title: string; children: React.ReactNode; id?: string; action?: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 space-y-3">
      <div className="flex items-end justify-between px-1">
        <h2 className="text-[17px] font-extrabold tracking-tight">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const GRADS = [
  ["#ffb199", "#ff5b3a"], ["#a5b4fc", "#7c6cf6"], ["#86efac", "#22a06b"],
  ["#fde68a", "#f59e0b"], ["#7dd3fc", "#3b82f6"], ["#f9a8d4", "#db2777"],
];

export function Avatar({ name, url, size = 48 }: { name: string; url?: string | null; size?: number }) {
  const [a, b] = GRADS[(name.charCodeAt(0) + (name.charCodeAt(1) || 0)) % GRADS.length];
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover ring-2 ring-card" style={{ width: size, height: size }} />;
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full font-extrabold text-white ring-2 ring-card"
      style={{ width: size, height: size, fontSize: size / 2.5, background: `linear-gradient(135deg, ${a}, ${b})` }}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    open: ["Open", "bg-sky/12 text-sky"], ingevuld: ["Ingevuld", "bg-mint/14 text-mint"],
    geannuleerd: ["Geannuleerd", "bg-red-500/10 text-red-500"], voorgesteld: ["Wacht op bevestiging", "bg-sun/20 text-amber-600"],
    bevestigd: ["Bevestigd", "bg-mint/14 text-mint"], afgerond: ["Geweest", "bg-ink/6 text-ink-soft"],
  };
  const [label, cls] = map[status] ?? [status, "bg-ink/6 text-ink-soft"];
  return <span className={`badge ${cls}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{label}</span>;
}

function waNumber(phone: string) {
  let p = phone.replace(/[^\d+]/g, "");
  if (p.startsWith("+")) p = p.slice(1);
  else if (p.startsWith("00")) p = p.slice(2);
  else if (p.startsWith("06")) p = "31" + p.slice(1);
  return p;
}

/** Bel, sms en WhatsApp: alleen na een bevestigde afspraak (dan pas is het nummer zichtbaar). */
export function ContactButtons({ phone, email }: { phone?: string | null; email?: string | null }) {
  if (!phone && !email) return null;
  const item = "pressable flex flex-col items-center gap-1.5 rounded-2xl bg-card-2 py-3 text-[13px] font-bold";
  return (
    <div className="space-y-2">
      {phone && (
        <div className="grid grid-cols-3 gap-2">
          <a className={item} href={`tel:${phone}`}><span className="icon-tile h-10 w-10 bg-mint text-white"><Phone size={18} /></span>Bel</a>
          <a className={item} href={`sms:${phone}`}><span className="icon-tile h-10 w-10 bg-sky text-white"><MessageSquareText size={18} /></span>Sms</a>
          <a className={item} href={`https://wa.me/${waNumber(phone)}`} target="_blank" rel="noopener noreferrer"><span className="icon-tile h-10 w-10 bg-[#25d366] text-white"><MessageCircle size={18} /></span>WhatsApp</a>
        </div>
      )}
      {email && <a className="flex items-center justify-center gap-2 truncate text-sm font-semibold text-ink-soft" href={`mailto:${email}`}><Mail size={15} />{email}</a>}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 flex items-end justify-center bg-black/40 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div className="animate-sheet max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[32px] border border-line bg-card p-6 pb-[max(env(safe-area-inset-bottom),24px)] shadow-float sm:rounded-[32px]"
        onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mx-auto -mt-2 mb-4 h-1.5 w-10 rounded-full bg-ink/15 sm:hidden" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-xl font-extrabold tracking-tight">{title}</h3>
          <button className="pressable flex h-10 w-10 items-center justify-center rounded-full bg-card-2" onClick={onClose} aria-label="Sluiten"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ReportButton({ targetId, bookingId, label = "Melden" }: { targetId?: string; bookingId?: string; label?: string }) {
  const { backend, act } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <>
      <button className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-soft" onClick={() => setOpen(true)}><Flag size={14} /> {label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Melden bij de beheerder">
        <p className="mb-3 text-sm text-ink-soft">Alleen de beheerder leest dit. Gaat het om iets dringends of onveiligs? Bel dan direct 112.</p>
        <textarea className="input min-h-28 py-3" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Wat is er gebeurd?" />
        <button className="btn-primary mt-4 w-full" disabled={reason.trim().length < 3} onClick={async () => {
          const ok = await act(() => backend.call("report", { p_target: targetId ?? null, p_booking: bookingId ?? null, p_reason: reason.trim() }), "Bedankt, de beheerder kijkt ernaar.");
          if (ok !== undefined) { setOpen(false); setReason(""); }
        }}>Versturen</button>
      </Modal>
    </>
  );
}

/** Zwevende tabbalk in glas, met de hoofdactie in het midden. */
export function BottomNav() {
  const { me } = useApp();
  const path = usePathname();
  if (!me || me.status === "paused" || path.startsWith("/uitnodiging")) return null;
  const left = [{ href: "/", label: "Start", Icon: Home }, { href: "/afspraken", label: "Afspraken", Icon: CalendarDays }];
  const right = [
    ...(me.is_sitter ? [{ href: "/beschikbaarheid", label: "Rooster", Icon: Clock3 }] : []),
    { href: "/profiel", label: "Profiel", Icon: UserRound },
  ];
  const Tab = ({ href, label, Icon }: (typeof left)[number]) => {
    const on = href === "/" ? path === "/" : path.startsWith(href);
    return (
      <Link href={href} className={`pressable flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-bold ${on ? "text-coral" : "text-ink-soft"}`}>
        <Icon size={22} strokeWidth={on ? 2.6 : 2} />{label}
      </Link>
    );
  };
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),12px)]">
      <div className="mx-auto flex max-w-md items-center gap-1 rounded-full border border-line bg-[var(--glass)] p-1.5 shadow-float backdrop-blur-2xl backdrop-saturate-150">
        {left.map((t) => <Tab key={t.href} {...t} />)}
        {me.is_parent && (
          <Link href="/verzoek/nieuw" aria-label="Oppas vragen" className="pressable grad mx-1 flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white shadow-[0_10px_24px_-8px_var(--coral)]">
            <Plus size={28} strokeWidth={2.6} />
          </Link>
        )}
        {right.map((t) => <Tab key={t.href} {...t} />)}
      </div>
    </nav>
  );
}

export function IconButton({ href, label, children, dot }: { href: string; label: string; children: React.ReactNode; dot?: boolean }) {
  return (
    <Link href={href} aria-label={label} className="pressable relative flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card shadow-card">
      {children}
      {dot && <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-coral ring-2 ring-card" />}
    </Link>
  );
}
