"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronRight, Hourglass, LogIn, ShieldCheck, Sparkles, UserPlus } from "lucide-react";
import { APP_NAME, APP_SUBTITLE, DEMO } from "@/lib/config";
import type { Persona } from "@/lib/backend/types";
import { useApp } from "./AppProvider";
import { Avatar, LogoMark, Spinner } from "./ui";
export { LogoMark };

/** Toont de pagina alleen aan een actief lid; anders het juiste tussenscherm. */
export function Gate({ children, allowPending = false }: { children: React.ReactNode; allowPending?: boolean }) {
  const { ready, bootError, me, uid } = useApp();
  if (bootError === "NO_WASM") return <Centered><Logo />
    <p className="font-bold">De demo kan in deze browser niet starten.</p>
    <p className="text-sm text-ink-soft">De demo draait een kleine database in je browser en heeft daarvoor WebAssembly nodig. Die staat hier uit, bijvoorbeeld door de Vergrendelingsmodus op iPhone of een strenge beveiligingsinstelling. Probeer een andere browser, of zet de Vergrendelingsmodus voor deze site uit. De echte app (met Supabase) heeft dit niet nodig.</p></Centered>;
  if (bootError) return <Centered><p className="font-bold">De app kon niet starten.</p><p className="text-sm text-ink-soft">{bootError}</p></Centered>;
  if (!ready) return <Spinner label={DEMO ? "Demo starten… (de eerste keer een paar seconden)" : undefined} />;
  if (!uid) return DEMO ? <DemoEntry /> : <Welcome />;
  if (!me) return <ToSignUp />;
  if (me.status === "paused") return <Centered><p className="font-bold">Je account is gepauzeerd.</p>
    <p className="text-sm text-ink-soft">Neem contact op met de beheerder van de buurtapp.</p><SignOut /></Centered>;
  if (me.status === "pending" && !allowPending) return <Centered>
    <span className="icon-tile h-20 w-20 rounded-[22px] bg-sun/20 text-amber-600"><Hourglass size={36} /></span>
    <p className="text-xl font-extrabold tracking-tight">Welkom {me.first_name}! Je ouder/verzorger moet je account nog goedkeuren.</p>
    <p className="text-sm text-ink-soft">{me.guardians.map((g) => g.first_name).join(" of ")} heeft een melding gekregen. Zodra je bent goedgekeurd kunnen buren je zien.</p>
    <Link href="/beschikbaarheid" className="btn-primary w-full">Alvast je beschikbaarheid invullen</Link>
    <Link href="/profiel" className="btn-ghost w-full">Profiel bekijken</Link>
    <SignOut />
  </Centered>;
  return <>{children}</>;
}

/** Ingelogd maar nog geen account: meteen door naar aanmelden. */
function ToSignUp() {
  const router = useRouter();
  useEffect(() => { router.replace("/aanmelden"); }, [router]);
  return <Spinner />;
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
    <div className="grad-night relative overflow-hidden px-6 pb-24 pt-[max(env(safe-area-inset-top),40px)] text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:items-center lg:px-16 lg:pb-16">
      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full border-[3px] border-ink bg-sun" aria-hidden />
      <div className="absolute -left-8 bottom-10 h-24 w-24 rotate-12 rounded-[22px] border-[3px] border-ink bg-coral" aria-hidden />
      <div className="relative mx-auto max-w-md lg:mx-0 lg:max-w-lg">{children}</div>
    </div>
  );
}

/** Demo: eerst het gewone welkomstscherm; de verzonnen buren pas na een bewuste klik. */
function DemoEntry() {
  const [open, setOpen] = useState(false);
  useEffect(() => { try { if (sessionStorage.getItem("oppas-demo-open") === "1") setOpen(true); } catch { /* */ } }, []);
  if (open) return <PersonaPicker />;
  return <Welcome onDemo={() => { try { sessionStorage.setItem("oppas-demo-open", "1"); } catch { /* */ } setOpen(true); }} />;
}

function Welcome({ onDemo }: { onDemo?: () => void }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-2">
      <Hero>
        <LogoMark size={64} />
        <h1 className="mt-6 text-[40px] font-extrabold leading-[1.02] tracking-[-0.04em] lg:text-[64px]">Een oppas,<br />gewoon om<br />de hoek.</h1>
        <p className="mt-4 text-[17px] text-white/80">{APP_NAME} · {APP_SUBTITLE}. Voor en door buren.</p>
      </Hero>
      <div className="rise relative mx-auto -mt-14 max-w-md space-y-3 px-5 pb-10 lg:my-auto lg:mt-0 lg:flex lg:min-h-dvh lg:w-full lg:flex-col lg:justify-center lg:py-16">
        <div className="card space-y-3 shadow-float">
          {onDemo ? <>
            <p className="text-center text-sm text-ink-soft">Deze versie is nog niet gekoppeld aan de echte database. Je kunt de app bekijken met verzonnen buren.</p>
            <button className="btn-primary w-full" onClick={onDemo}><Sparkles size={18} /> Demo bekijken</button>
          </> : <>
            <Link href="/aanmelden" className="btn-primary w-full"><UserPlus size={18} /> Account aanmaken</Link>
            <Link href="/login" className="btn-ghost w-full"><LogIn size={18} /> Inloggen</Link>
            <p className="text-center text-sm text-ink-soft">Oppas vragen kan als je in de wijk woont. Oppassen mag ook als je erbuiten woont, vanaf 16 jaar (jonger via je ouder).</p>
          </>}
        </div>
        <div className="flex items-center gap-3 rounded-[20px] border-2 border-ink bg-mint/15 p-4 text-sm"><ShieldCheck className="shrink-0 text-mint" size={22} />Telefoon, adres en achternaam deel je pas na een bevestigde afspraak.</div>
        <div className="rounded-[20px] border-2 border-ink bg-card p-4 text-sm"><p className="font-display text-base font-extrabold">Waarom deze app?</p><p className="mt-1 text-ink-soft">Ik heb deze app in mijn eigen tijd gebouwd, uit pure frustratie dat het altijd zo&apos;n gedoe is om een oppas te vinden. Nu vind je er een gewoon bij jou om de hoek. Groet, je buurtgenoot.</p></div>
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
    <div className="min-h-dvh lg:grid lg:grid-cols-2">
      <Hero>
        <div className="flex items-center gap-3">
          <LogoMark size={48} />
          <span className="badge bg-white/15 text-white backdrop-blur"><Sparkles size={13} /> Demo</span>
        </div>
        <h1 className="mt-6 text-[36px] font-extrabold leading-[1.04] tracking-[-0.04em] lg:text-[56px]">{APP_NAME}</h1>
        <p className="mt-2 text-white/70">{APP_SUBTITLE} · alles draait in je eigen browser met verzonnen buren. Er gaan geen echte berichten de deur uit.</p>
      </Hero>
      <div className="relative mx-auto -mt-16 max-w-md space-y-3 px-5 pb-10 lg:mt-0 lg:w-full lg:py-16">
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
