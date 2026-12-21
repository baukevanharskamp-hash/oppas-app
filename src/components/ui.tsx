"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useApp } from "./AppProvider";

export function Page({ title, subtitle, back, children, action }: { title: string; subtitle?: string; back?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-xl pb-28">
      <header className="sticky top-0 z-30 flex items-center gap-2 bg-surface/90 px-4 pb-2 pt-[max(env(safe-area-inset-top),12px)] backdrop-blur">
        {back && <Link href={back} className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-2xl" aria-label="Terug">‹</Link>}
        <div className="min-w-0 flex-1"><h1 className="truncate text-2xl font-bold tracking-tight">{title}</h1>{subtitle && <p className="truncate text-sm text-ink-soft">{subtitle}</p>}</div>
        {action}
      </header>
      <main className="space-y-4 px-4">{children}</main>
    </div>
  );
}

export function Spinner({ label = "Even laden…" }: { label?: string }) {
  return <div className="flex items-center justify-center gap-3 py-16 text-ink-soft"><span className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-coral" />{label}</div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-3xl border border-dashed border-line p-6 text-center text-ink-soft">{children}</div>;
}

export function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return <section id={id} className="space-y-2 scroll-mt-20"><h2 className="px-1 text-sm font-semibold uppercase tracking-wide text-ink-soft">{title}</h2>{children}</section>;
}

export function Avatar({ name, url, size = 48 }: { name: string; url?: string | null; size?: number }) {
  const colors = ["#ffd166", "#bde0fe", "#cdeac0", "#ffc8dd", "#e2d1f9", "#ffdcc2"];
  const c = colors[(name.charCodeAt(0) + (name.charCodeAt(1) || 0)) % colors.length];
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return <span className="flex shrink-0 items-center justify-center rounded-full font-bold text-ink" style={{ width: size, height: size, background: c, fontSize: size / 2.4 }}>{name.slice(0, 1)}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    open: ["Open", "bg-sky text-ink"], ingevuld: ["Ingevuld", "bg-mint text-green-900"],
    geannuleerd: ["Geannuleerd", "bg-red-50 text-red-700"], voorgesteld: ["Wacht op bevestiging", "bg-sun/50 text-ink"],
    bevestigd: ["Bevestigd", "bg-mint text-green-900"], afgerond: ["Geweest", "bg-surface text-ink-soft"],
  };
  const [label, cls] = map[status] ?? [status, "bg-surface"];
  return <span className={`badge ${cls}`}>{label}</span>;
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
  return (
    <div className="grid grid-cols-3 gap-2">
      {phone && <a className="btn-ghost px-2 text-sm" href={`tel:${phone}`}>📞 Bel</a>}
      {phone && <a className="btn-ghost px-2 text-sm" href={`sms:${phone}`}>💬 Sms</a>}
      {phone && <a className="btn-ghost px-2 text-sm" href={`https://wa.me/${waNumber(phone)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
      {email && <a className="col-span-3 truncate text-center text-sm text-ink-soft underline" href={`mailto:${email}`}>{email}</a>}
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 sm:items-center" onClick={onClose}>
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[max(env(safe-area-inset-bottom),20px)] sm:rounded-3xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mb-3 flex items-center justify-between"><h3 className="text-lg font-bold">{title}</h3>
          <button className="h-11 w-11 rounded-full text-xl" onClick={onClose} aria-label="Sluiten">✕</button></div>
        {children}
      </div>
    </div>
  );
}

export function ReportButton({ targetId, bookingId, label = "Melden" }: { targetId?: string; bookingId?: string; label?: string }) {
  const { backend, act } = useApp();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <>
      <button className="text-sm text-ink-soft underline" onClick={() => setOpen(true)}>⚑ {label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Melden bij de beheerder">
        <p className="mb-3 text-sm text-ink-soft">Alleen de beheerder leest dit. Gaat het om iets dringends of onveiligs? Bel dan direct 112.</p>
        <textarea className="input min-h-28 py-2" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Wat is er gebeurd?" />
        <button className="btn-primary mt-3 w-full" disabled={reason.trim().length < 3} onClick={async () => {
          const ok = await act(() => backend.call("report", { p_target: targetId ?? null, p_booking: bookingId ?? null, p_reason: reason.trim() }), "Bedankt, de beheerder kijkt ernaar.");
          if (ok !== undefined) { setOpen(false); setReason(""); }
        }}>Versturen</button>
      </Modal>
    </>
  );
}

export function BottomNav() {
  const { me } = useApp();
  const path = usePathname();
  if (!me || me.status === "paused") return null;
  const items = [
    { href: "/", label: "Start", icon: "⌂" },
    ...(me.is_parent ? [{ href: "/verzoek/nieuw", label: "Oppas vragen", icon: "+" }] : []),
    { href: "/afspraken", label: "Afspraken", icon: "▦" },
    ...(me.is_sitter ? [{ href: "/beschikbaarheid", label: "Beschikbaar", icon: "◷" }] : []),
    { href: "/profiel", label: "Profiel", icon: "☺" },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className="mx-auto flex max-w-xl">
        {items.map((it) => {
          const on = it.href === "/" ? path === "/" : path.startsWith(it.href);
          return (
            <Link key={it.href} href={it.href} className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium ${on ? "text-coral" : "text-ink-soft"}`}>
              <span className={`text-xl leading-none ${it.icon === "+" ? "flex h-8 w-8 items-center justify-center rounded-full bg-coral text-white" : ""}`}>{it.icon}</span>
              {it.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
