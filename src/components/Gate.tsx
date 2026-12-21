"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { APP_NAME, APP_SUBTITLE, DEMO } from "@/lib/config";
import type { Persona } from "@/lib/backend/types";
import { useApp } from "./AppProvider";
import { Avatar, Spinner } from "./ui";

/** Toont de pagina alleen aan een actief lid; anders het juiste tussenscherm. */
export function Gate({ children, allowPending = false }: { children: React.ReactNode; allowPending?: boolean }) {
  const { ready, bootError, me, uid } = useApp();
  if (bootError === "NO_WASM") return <Centered><Logo />
    <p className="font-semibold">De demo kan in deze browser niet starten.</p>
    <p className="text-sm text-ink-soft">De demo draait een kleine database in je browser en heeft daarvoor WebAssembly nodig. Die staat hier uit, bijvoorbeeld door de Vergrendelingsmodus op iPhone of een strenge beveiligingsinstelling. Probeer een andere browser, of zet de Vergrendelingsmodus voor deze site uit. De echte app (met Supabase) heeft dit niet nodig.</p></Centered>;
  if (bootError) return <Centered><p className="font-semibold">De app kon niet starten.</p><p className="text-sm text-ink-soft">{bootError}</p></Centered>;
  if (!ready) return <Spinner label={DEMO ? "Demo starten… (de eerste keer een paar seconden)" : "Even laden…"} />;
  if (!uid) return DEMO ? <PersonaPicker /> : <Welcome />;
  if (!me) return <Centered><p className="font-semibold">Je bent ingelogd, maar hebt nog geen account in de buurtapp.</p>
    <p className="text-sm text-ink-soft">Open de uitnodigingslink die je van de beheerder of je huisgenoot kreeg.</p><SignOut /></Centered>;
  if (me.status === "paused") return <Centered><p className="font-semibold">Je account is gepauzeerd.</p>
    <p className="text-sm text-ink-soft">Neem contact op met de beheerder van de buurtapp.</p><SignOut /></Centered>;
  if (me.status === "pending" && !allowPending) return <Centered>
    <p className="text-4xl">⏳</p>
    <p className="font-semibold">Welkom {me.first_name}! Je ouder/verzorger moet je account nog goedkeuren.</p>
    <p className="text-sm text-ink-soft">{me.guardians.map((g) => g.first_name).join(" of ")} heeft een melding gekregen. Zodra je bent goedgekeurd kunnen buren je zien.</p>
    <Link href="/beschikbaarheid" className="btn-ghost">Alvast je beschikbaarheid invullen</Link>
    <Link href="/profiel" className="btn-ghost">Profiel bekijken</Link>
    <SignOut />
  </Centered>;
  return <>{children}</>;
}

function SignOut() {
  const { backend, refresh } = useApp();
  return <button className="text-sm underline text-ink-soft" onClick={async () => { await backend.signOut(); await refresh(); }}>{DEMO ? "Ander persoon kiezen" : "Uitloggen"}</button>;
}

export function Centered({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">{children}</div>;
}

function Logo() {
  return (
    <div className="flex flex-col items-center gap-2">
      <svg width="88" height="88" viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="18" fill="#1d2a44" />
        <path d="M14 34 32 18l18 16v16a2 2 0 0 1-2 2H16a2 2 0 0 1-2-2z" fill="#ff6b4a" />
        <circle cx="32" cy="38" r="6" fill="#ffd166" />
        <path d="M24 52c1-5 4-8 8-8s7 3 8 8" fill="#ffd166" />
      </svg>
      <h1 className="text-3xl font-extrabold leading-tight">{APP_NAME}</h1>
      <p className="text-ink-soft">{APP_SUBTITLE}</p>
    </div>
  );
}

function Welcome() {
  return (
    <Centered>
      <Logo />
      <p className="text-ink-soft">Een besloten buurtapp om een oppas te vinden bij jou om de hoek. Alleen op uitnodiging, geen kosten, geen commissie.</p>
      <Link href="/login" className="btn-primary w-full">Inloggen met e-mail</Link>
      <p className="text-sm text-ink-soft">Nieuw? Je hebt een uitnodigingslink nodig van de beheerder of van iemand uit je huishouden.</p>
      <div className="flex gap-4 text-sm underline text-ink-soft"><Link href="/privacy">Privacy</Link><Link href="/huisregels">Huisregels</Link><Link href="/installeren">Op je beginscherm</Link></div>
    </Centered>
  );
}

function PersonaPicker() {
  const { backend, refresh } = useApp();
  const router = useRouter();
  const [list, setList] = useState<Persona[] | null>(null);
  useEffect(() => { backend.personas!().then(setList); }, [backend]);
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-8">
      <Logo />
      <div className="card bg-sun/30 text-sm">
        <strong>Demo-modus.</strong> Alles draait in je eigen browser met verzonnen buren. Er gaan geen echte berichten
        de deur uit. Kies wie je bent; wissel later via Profiel. Tip: open de app in twee tabbladen als twee personen.
      </div>
      {!list ? <Spinner /> : (
        <ul className="space-y-2">
          {list.map((p) => (
            <li key={p.id}>
              <button className="card flex w-full items-center gap-3 text-left active:scale-[.99]"
                onClick={async () => { backend.setPersona!(p.id); await refresh(); router.push("/"); }}>
                <Avatar name={p.first_name} />
                <span className="flex-1">
                  <span className="block font-semibold">{p.first_name}{p.age != null && p.age < 18 ? ` (${p.age})` : ""}</span>
                  <span className="block text-sm text-ink-soft">{p.roles}{p.status === "pending" ? " · wacht op goedkeuring" : ""}</span>
                </span>
                <span className="text-ink-soft">›</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Link href="/uitnodiging/demo-uitnodiging" className="btn-ghost w-full">Of: probeer de aanmelding met een uitnodiging</Link>
    </div>
  );
}
