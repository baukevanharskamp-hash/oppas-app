"use client";
import { useEffect, useState } from "react";
import { isIosHomeScreenApp } from "@/lib/ios";
import { ArrowLeft, Mail } from "lucide-react";
import { useApp } from "./AppProvider";
import { errorMessage } from "@/lib/backend/types";

function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Inloggen met Google of met een code per mail. Wie nog geen account heeft, gaat daarna naar aanmelden. */
export function SignInPanel({ next, allowCreate }: { next: string; allowCreate: boolean }) {
  const { backend, ready, toast, refresh } = useApp();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [homeApp, setHomeApp] = useState(false);
  useEffect(() => { setHomeApp(isIosHomeScreenApp()); }, []);
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast(errorMessage(e), "error"); } setBusy(false); };

  if (sent) return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">We hebben een mail gestuurd naar <strong className="text-ink">{email}</strong>. Vul de code van 6 cijfers in, of tik op de link in de mail.</p>
      <input className="input text-center font-mono text-2xl tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••"
        value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} autoFocus />
      <button className="btn-primary w-full" disabled={code.length !== 6 || busy} onClick={() => run(async () => {
        await backend.verifyCode!(email, code); await refresh(); location.assign(next);
      })}>Inloggen</button>
      <button className="flex w-full items-center justify-center gap-1 text-sm font-semibold text-ink-soft" onClick={() => { setSent(false); setCode(""); }}><ArrowLeft size={14} />Ander e-mailadres</button>
    </div>
  );

  return (
    <div className="space-y-3">
      <button className="btn-ghost w-full" disabled={!ready || busy} onClick={() => run(async () => {
        if (await backend.signInWithGoogle!(next)) { await refresh(); location.assign(next); }
      })}><GoogleG />{busy && homeApp ? "Wachten op Google…" : "Doorgaan met Google"}</button>
      {busy && homeApp && <p className="text-center text-sm text-ink-soft">Log in het venster van Google in en sluit dat venster daarna. Je bent dan hier ingelogd.</p>}
      <div className="flex items-center gap-3 text-xs font-bold uppercase tracking-wider text-ink-soft"><span className="h-px flex-1 bg-line" />of<span className="h-px flex-1 bg-line" /></div>
      <input className="input" type="email" autoComplete="email" placeholder="jij@voorbeeld.nl" value={email} onChange={(e) => setEmail(e.target.value.trim())} />
      <button className="btn-primary w-full" disabled={!ready || !/^\S+@\S+\.\S+$/.test(email) || busy}
        onClick={() => run(async () => { await backend.sendMagicLink!(email, next, allowCreate); setSent(true); })}>
        <Mail size={18} />Stuur mij een inlogcode
      </button>
      <p className="text-center text-xs text-ink-soft">Geen wachtwoord nodig. Je blijft 60 dagen ingelogd op dit apparaat.</p>
    </div>
  );
}
