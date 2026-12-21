"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronRight, Hourglass, Mail, ShieldCheck, Sparkles } from "lucide-react";
import { APP_NAME, APP_SUBTITLE, DEMO } from "@/lib/config";
import type { Persona } from "@/lib/backend/types";
import { useApp } from "./AppProvider";
import { Avatar, Spinner } from "./ui";

/** Toont de pagina alleen aan een actief lid; anders het juiste tussenscherm. */
export function Gate({ children, allowPending = false }: { children: React.ReactNode; allowPending?: boolean }) {
  const { ready, bootError, me, uid } = useApp();
  if (bootError === "NO_WASM") return <Centered><Logo />
    <p className="font-bold">De demo kan in deze browser niet starten.</p>
    <p className="text-sm text-ink-soft">De demo draait een kleine database in je browser en heeft daarvoor WebAssembly nodig. Die staat hier uit, bijvoorbeeld door de Vergrendelingsmodus op iPhone of een strenge beveiligingsinstelling. Probeer een andere browser, of zet de Vergrendelingsmodus voor deze site uit. De echte app (met Supabase) heeft dit niet nodig.</p></Centered>;
  if (bootError) return <Centered><p className="font-bold">De app kon niet starten.</p><p className="text-sm text-ink-soft">{bootError}</p></Centered>;
  if (!ready) return <Spinner label={DEMO ? "Demo starten… (de eerste keer een paar seconden)" : undefined} />;
  if (!uid) return DEMO ? <PersonaPicker /> : <Welcome />;
  if (!me) return <Centered><p className="font-bold">Je bent ingelogd, maar hebt nog geen account in de buurtapp.</p>
    <p className="text-sm text-ink-soft">Open de uitnodigingslink die je van de beheerder of je huisgenoot kreeg.</p><SignOut /></Centered>;
  if (me.status === "paused") return <Centered><p className="font-bold">Je account is gepauzeerd.</p>
    <p className="text-sm text-ink-soft">Neem contact op met de beheerder van de buurtapp.</p><SignOut /></Centered>;
  if (me.status === "pending" && !allowPending) return <Centered>
    <span className="icon-tile h-20 w-20 rounded-[28px] bg-sun/20 text-amber-600"><Hourglass size={36} /></span>
    <p className="text-xl font-extrabold tracking-tight">Welkom {me.first_name}! Je ouder/verzorger moet je account nog goedkeuren.</p>
    <p className="text-sm text-ink-soft">{me.guardians.map((g) => g.first_name).join(" of ")} heeft een melding gekregen. Zodra je bent goedgekeurd kunnen buren je zien.</p>
    <Link href="/beschikbaarheid" className="btn-primary w-full">Alvast je beschikbaarheid invullen</Link>
    <Link href="/profiel" className="btn-ghost w-full">Profiel bekijken</Link>
    <SignOut />
  </Centered>;
  return <>{children}</>;
}

function SignOut() {
  const { backend, refresh } = useApp();
  return <button className="text-sm font-semibold text-ink-soft underline underline-offset-4" onClick={async () => { await backend.signOut(); await refresh(); }}>{DEMO ? "Ander persoon kiezen" : "Uitloggen"}</button>;
}

export function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-dvh overflow-hidden">
      <div className="glow pointer-events-none absolute inset-x-0 top-0 h-96" aria-hidden />
      <div className="rise relative mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">{children}</div>
    </div>
  );
}

export function LogoMark({ size = 72 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="drop-shadow-[0_14px_24px_rgba(255,91,58,.35)]">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ff9a3c" /><stop offset="1" stopColor="#ff5b3a" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="20" fill="url(#lg)" />
      <path d="M15 33 32 19l17 14v15a3 3 0 0 1-3 3H18a3 3 0 0 1-3-3z" fill="#fff" fillOpacity=".95" />
      <circle cx="32" cy="36" r="5.5" fill="#ff5b3a" />
      <path d="M24.5 51c1-4.6 3.9-7.5 7.5-7.5s6.5 2.9 7.5 7.5" fill="#ff5b3a" />
    </svg>
  );
}

function Logo() {
  return (
    <div className="flex flex-col items-center gap-3">
      <LogoMark size={84} />
      <h1 className="text-[32px] font-extrabold leading-[1.05] tracking-[-0.035em]">{APP_NAME}</h1>
      <p className="font-semibold text-ink-soft">{APP_SUBTITLE}</p>
    </div>
  );
}

function Hero({ children }: { children: React.ReactNode }) {
  return (
    <div className="grad-night relative overflow-hidden px-6 pb-24 pt-[max(env(safe-area-inset-top),40px)] text-white">
      <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-coral/50 blur-3xl" aria-hidden />
      <div className="absolute -left-20 top-24 h-56 w-56 rounded-full bg-violet/50 blur-3xl" aria-hidden />
      <div className="relative mx-auto max-w-md">{children}</div>
    </div>
  );
}

function Welcome() {
  return (
    <div className="min-h-dvh">
      <Hero>
        <LogoMark size={64} />
        <h1 className="mt-6 text-[40px] font-extrabold leading-[1.02] tracking-[-0.04em]">Een oppas,<br />gewoon om<br />de hoek.</h1>
        <p className="mt-4 text-[17px] text-white/75">{APP_NAME} · {APP_SUBTITLE}. Besloten, alleen op uitnodiging. Geen kosten, geen commissie.</p>
      </Hero>
      <div className="rise relative mx-auto -mt-14 max-w-md space-y-3 px-5 pb-10">
        <div className="card space-y-3 shadow-float">
          <Link href="/login" className="btn-primary w-full"><Mail size={18} /> Inloggen met e-mail</Link>
          <p className="text-center text-sm text-ink-soft">Nieuw? Je hebt een uitnodigingslink nodig van de beheerder of iemand uit je huishouden.</p>
        </div>
        <div className="flex items-center gap-3 rounded-[24px] bg-mint/12 p-4 text-sm"><ShieldCheck className="shrink-0 text-mint" size={22} />Telefoon, adres en achternaam deel je pas na een bevestigde afspraak.</div>
        <div className="flex justify-center gap-5 pt-2 text-sm font-semibold text-ink-soft"><Link href="/privacy">Privacy</Link><Link href="/huisregels">Huisregels</Link><Link href="/installeren">Installeren</Link></div>
      </div>
    </div>
  );
}

function PersonaPicker() {
  const { backend, refresh } = useApp();
  const router = useRouter();
  const [list, setList] = useState<Persona[] | null>(null);
  useEffect(() => { backend.personas!().then(setList); }, [backend]);
  return (
    <div className="min-h-dvh">
      <Hero>
        <div className="flex items-center gap-3">
          <LogoMark size={48} />
          <span className="badge bg-white/15 text-white backdrop-blur"><Sparkles size={13} /> Demo</span>
        </div>
        <h1 className="mt-6 text-[36px] font-extrabold leading-[1.04] tracking-[-0.04em]">{APP_NAME}</h1>
        <p className="mt-2 text-white/70">{APP_SUBTITLE} · alles draait in je eigen browser met verzonnen buren. Er gaan geen echte berichten de deur uit.</p>
      </Hero>
      <div className="relative mx-auto -mt-16 max-w-md space-y-3 px-5 pb-10">
        <div className="card p-2 shadow-float">
          <p className="px-3 pb-1 pt-3 text-[13px] font-bold uppercase tracking-wider text-ink-soft">Wie ben jij?</p>
          {!list ? <div className="space-y-2 p-2">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-16" />)}</div> : (
            <ul className="rise">
              {list.map((p) => (
                <li key={p.id}>
                  <button className="pressable flex w-full items-center gap-3 rounded-[20px] p-3 text-left hover:bg-card-2"
                    onClick={async () => { backend.setPersona!(p.id); await refresh(); router.push("/"); }}>
                    <Avatar name={p.first_name} size={46} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{p.first_name}{p.age != null && p.age < 18 ? ` · ${p.age}` : ""}</span>
                      <span className="block truncate text-sm text-ink-soft">{p.roles}{p.status === "pending" ? " · wacht op goedkeuring" : ""}</span>
                    </span>
                    <ChevronRight size={18} className="text-ink-soft" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="px-2 text-center text-sm text-ink-soft">Tip: open de app in twee tabbladen als twee personen. Wisselen kan later via Profiel.</p>
        <Link href="/uitnodiging/demo-uitnodiging" className="btn-ghost w-full">Probeer de aanmelding met een uitnodiging <ArrowRight size={18} /></Link>
      </div>
    </div>
  );
}
