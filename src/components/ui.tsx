"use client";
import { AvatarArt, avatarKey } from "./Face";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeftRight, Bell, CalendarDays, ChevronLeft, ChevronRight, Clock3, Eye, Flag, Home, Mail, MessageCircle, MessageSquareText, Phone, Plus, Settings2, UserRound, X,
} from "lucide-react";
import { APP_NAME, APP_SUBTITLE } from "@/lib/config";
import { useApp } from "./AppProvider";

export function Page({ title, subtitle, back, children, action, hero, wide }: {
  title: string; subtitle?: string; back?: string; children: React.ReactNode; action?: React.ReactNode; hero?: React.ReactNode;
  /** Op desktop de volle breedte gebruiken (bijv. voor een raster). */
  wide?: boolean;
}) {
  return (
    <div className="relative mx-auto min-h-dvh max-w-xl pb-36 lg:max-w-5xl lg:px-6 lg:pb-16">
      <div className="glow pointer-events-none absolute inset-x-0 top-0 h-72 lg:hidden" aria-hidden />
      <header className="sticky top-0 z-30 px-5 pb-3 pt-[max(env(safe-area-inset-top),14px)] lg:pb-5 lg:pt-10">
        <div className="absolute inset-0 -z-10 bg-bg/70 backdrop-blur-xl [mask-image:linear-gradient(to_bottom,black_70%,transparent)] lg:hidden" />
        <div className="flex items-center gap-3">
          {back && (
            <Link href={back} aria-label="Terug" className="pressable -ml-1 flex h-11 w-11 items-center justify-center rounded-full border border-line bg-card shadow-card">
              <ChevronLeft size={22} strokeWidth={2.4} />
            </Link>
          )}
          <div className="min-w-0 flex-1">
            {subtitle && <p className="truncate text-[13px] font-semibold text-ink-soft">{subtitle}</p>}
            <h1 className="truncate text-[28px] font-extrabold leading-tight tracking-[-0.03em] lg:text-[40px]">{title}</h1>
          </div>
          {action}
        </div>
      </header>
      <main className={`rise relative space-y-5 px-5 ${wide ? "" : "lg:max-w-3xl"}`}>{hero}{children}</main>
    </div>
  );
}

/** Opslaan-knop met zichtbare feedback: bezig, daarna "Opgeslagen" of een foutmelding onder de knop. */
export function SaveButton({ onSave, okText = "Opgeslagen.", onSaved, className = "btn-ink w-full", disabled, children = "Opslaan" }: {
  onSave: () => Promise<unknown>; okText?: string; onSaved?: () => void; className?: string; disabled?: boolean; children?: React.ReactNode;
}) {
  const { act } = useApp();
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  async function click() {
    setState("busy"); setError(null);
    const ok = await act(async () => { await onSave(); return true as const; }, okText, { onError: setError });
    if (ok) {
      setState("done");
      setTimeout(() => setState((s) => (s === "done" ? "idle" : s)), 2500);
      onSaved?.();
    } else setState("idle");
  }
  return (
    <div className={className.includes("w-full") ? "w-full" : undefined}>
      <button type="button" className={`${className} ${state === "done" ? "!bg-mint !text-white" : ""}`} disabled={disabled || state === "busy"} aria-busy={state === "busy"} onClick={click}>
        {state === "busy" ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />Bezig met opslaan…</>
          : state === "done" ? <>✓ Opgeslagen</> : children}
      </button>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-700">Niet opgeslagen: {error}</p>}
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
    <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-line px-6 py-8 text-center text-[15px] text-ink-soft">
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
  ["#f2b134", "#2a2118"], ["#e4572e", "#ffffff"], ["#6f9b6a", "#ffffff"],
  ["#7fb3d5", "#2a2118"], ["#6a7fd0", "#ffffff"], ["#f4a6a0", "#2a2118"],
];

export function Avatar({ name, url, size = 48 }: { name: string; url?: string | null; size?: number }) {
  const [a, b] = GRADS[(name.charCodeAt(0) + (name.charCodeAt(1) || 0)) % GRADS.length];
  const k = avatarKey(url);
  if (k) return <AvatarArt k={k} size={size} />;
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={url} alt="" width={size} height={size} className="shrink-0 rounded-full border-[2px] border-[#2a2118] object-cover" style={{ width: size, height: size }} />;
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full border-[2px] border-[#2a2118] font-display font-extrabold"
      style={{ width: size, height: size, fontSize: size / 2.4, background: a, color: b }}>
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
      <div className="animate-sheet max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[22px] border-[2.5px] border-ink bg-card p-6 pb-[max(env(safe-area-inset-bottom),24px)] shadow-float sm:rounded-[22px]"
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
  const { me, mode } = useApp();
  const path = usePathname();
  if (!me || !showNav(me, path)) return null;
  const left = [{ href: "/", label: "Start", Icon: Home }, { href: "/afspraken", label: "Afspraken", Icon: CalendarDays }];
  const right = [
    ...(mode === "oppas" ? [{ href: "/beschikbaarheid", label: "Rooster", Icon: Clock3 }] : []),
    ...(!me.is_parent && !me.is_sitter ? [{ href: "/kinderen", label: "Meekijken", Icon: Eye }] : []),
    { href: "/profiel", label: "Profiel", Icon: UserRound },
  ];
  const Tab = ({ href, label, Icon }: (typeof left)[number]) => {
    const on = href === "/" ? path === "/" : path.startsWith(href);
    return (
      <Link href={href} className={`pressable flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-[18px] text-[11px] font-extrabold ${on ? "text-coral" : "text-ink"}`}>
        <Icon size={22} strokeWidth={2.4} />{label}
      </Link>
    );
  };
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(env(safe-area-inset-bottom),12px)] lg:hidden">
      <div className="mx-auto flex max-w-md items-center gap-1 rounded-[24px] border-[2.5px] border-ink bg-card p-1.5 shadow-float">
        {left.map((t) => <Tab key={t.href} {...t} />)}
        {mode === "ouder" && me.is_parent && (
          <Link href="/verzoek/nieuw" aria-label="Oppas vragen" className="pressable grad mx-1 flex h-14 w-14 shrink-0 -rotate-3 items-center justify-center rounded-[18px] border-[2.5px] border-ink text-white shadow-card">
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

function showNav(me: ReturnType<typeof useApp>["me"], path: string) {
  return !!me && me.status !== "paused" && !path.startsWith("/uitnodiging");
}

export function LogoMark({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="-rotate-3">
      <rect x="4" y="5" width="56" height="56" rx="16" fill="#2a2118" />
      <rect x="2" y="2" width="56" height="56" rx="16" fill="#f2b134" stroke="#2a2118" strokeWidth="3" />
      <path d="M14 31 30 17l16 14v15a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z" fill="#e4572e" stroke="#2a2118" strokeWidth="3" strokeLinejoin="round" />
      <path d="M25 49v-7a5 5 0 0 1 10 0v7" fill="#fff" stroke="#2a2118" strokeWidth="3" strokeLinejoin="round" />
      <path d="M44 12c2 3 5 4 8 3M47 8l1 4" stroke="#2a2118" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  );
}

/** Zijbalk voor laptop en desktop; op de telefoon blijft de zwevende tabbalk. */
export function SideNav() {
  const { me, mode, dual } = useApp();
  const path = usePathname();
  if (!showNav(me, path) || !me) return null;
  const items = [
    { href: "/", label: "Start", Icon: Home },
    { href: "/afspraken", label: "Afspraken", Icon: CalendarDays },
    ...(mode === "oppas" ? [{ href: "/beschikbaarheid", label: "Mijn rooster", Icon: Clock3 }] : []),
    ...(me.children.length ? [{ href: "/kinderen", label: "Meekijken", Icon: Eye }] : []),
    { href: "/meldingen", label: "Meldingen", Icon: Bell },
    ...(me.is_admin ? [{ href: "/beheer", label: "Beheer", Icon: Settings2 }] : []),
  ];
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 flex-col border-r-[2.5px] border-ink bg-bg-2 p-5 lg:flex">
      <Link href="/" className="flex items-center gap-3 px-2 py-2">
        <LogoMark size={44} />
        <span className="min-w-0"><span className="block truncate text-[15px] font-extrabold leading-tight tracking-tight">{APP_NAME}</span>
          <span className="block truncate text-xs font-semibold text-ink-soft">{APP_SUBTITLE}</span></span>
      </Link>
      {mode === "ouder" && me.is_parent && (
        <Link href="/verzoek/nieuw" className="pressable btn-primary mt-6 w-full"><Plus size={20} strokeWidth={2.6} />Oppas vragen</Link>
      )}
      <nav className="mt-6 flex flex-1 flex-col gap-1">
        {items.map(({ href, label, Icon }) => {
          const on = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link key={href} href={href} className={`flex min-h-12 items-center gap-3 rounded-[16px] px-4 font-display text-[15px] font-extrabold transition ${on ? "border-[2px] border-ink bg-card text-ink shadow-card" : "text-ink hover:bg-card/60"}`}>
              <Icon size={20} strokeWidth={on ? 2.5 : 2} className={on ? "text-coral" : ""} />{label}
            </Link>
          );
        })}
      </nav>
      {dual && <ModeSwitch compact />}
      <Link href="/profiel" className={`flex items-center gap-3 rounded-2xl p-3 transition ${path.startsWith("/profiel") ? "border-[2px] border-ink bg-card shadow-card" : "hover:bg-card/60"}`}>
        <Avatar name={me.first_name} url={me.photo_url} size={40} />
        <span className="min-w-0 flex-1"><span className="block truncate font-bold">{me.first_name}</span><span className="block truncate text-xs text-ink-soft">{me.street}</span></span>
        <UserRound size={18} className="text-ink-soft" />
      </Link>
    </aside>
  );
}

/** Schuift de inhoud opzij als de zijbalk zichtbaar is. */
export function Shell({ children }: { children: React.ReactNode }) {
  const { me } = useApp();
  const path = usePathname();
  return (
    <div className={showNav(me, path) ? "lg:pl-72" : ""}>
      <div className="glow pointer-events-none fixed inset-x-0 top-0 -z-10 hidden h-96 lg:block" aria-hidden />
      {children}
    </div>
  );
}

/** Zoals bij Airbnb "Overschakelen naar hosten": wie ouder én oppas is, wisselt via het profiel. */
export function ModeSwitch({ compact = false }: { compact?: boolean }) {
  const { mode, setMode, dual } = useApp();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  if (!dual) return null;
  const to = mode === "ouder" ? "oppas" : "ouder";
  const label = to === "oppas" ? "Overschakelen naar oppassen" : "Overschakelen naar oppas zoeken";
  const go = () => {
    setBusy(true);
    setTimeout(() => { setMode(to); router.push("/"); setTimeout(() => setBusy(false), 350); }, 650);
  };
  return (
    <>
      {compact ? (
        <button onClick={go} className="flex w-full items-center gap-2 rounded-2xl px-4 py-3 text-left text-sm font-bold text-ink-soft hover:bg-card/60 hover:text-ink">
          <ArrowLeftRight size={18} />{label}
        </button>
      ) : (
        <button onClick={go} className="pressable card flex w-full items-center gap-4 text-left">
          <span className="icon-tile h-14 w-14 rounded-[20px] bg-ink text-bg"><ArrowLeftRight size={24} /></span>
          <span className="flex-1"><span className="block text-[17px] font-extrabold tracking-tight">{label}</span>
            <span className="text-sm text-ink-soft">{to === "oppas" ? "Je rooster, verzoeken voor jou en je uren." : "Oppas vragen, reacties en je afspraken als ouder."}</span></span>
          <ChevronRight size={20} className="text-ink-soft" />
        </button>
      )}
      {busy && typeof document !== "undefined" && createPortal(
        <div className="animate-fade fixed inset-0 z-[70] flex flex-col items-center justify-center gap-5 bg-bg">
          <span className="flex h-20 w-20 animate-pulse items-center justify-center rounded-[22px] grad text-white"><ArrowLeftRight size={34} /></span>
          <p className="text-xl font-extrabold tracking-tight">{to === "oppas" ? "Je gaat naar oppassen" : "Je gaat naar oppas zoeken"}</p>
        </div>, document.body)}
    </>
  );
}
