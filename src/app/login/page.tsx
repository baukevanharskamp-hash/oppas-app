"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Centered } from "@/components/Gate";
import { errorMessage } from "@/lib/backend/types";
import { DEMO } from "@/lib/config";

export default function Login() {
  const { backend, ready, toast } = useApp();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  if (DEMO) return <Centered><p>In de demo log je niet in; je kiest een persoon.</p><Link href="/" className="btn-primary">Naar de demo</Link></Centered>;
  return (
    <Centered>
      <h1 className="text-2xl font-extrabold">Inloggen</h1>
      <p className="text-ink-soft">Je krijgt een link per e-mail. Geen wachtwoord nodig.</p>
      {sent ? <p className="card border-mint/30 bg-mint/12">Check je mail en tik op de link op dit apparaat.</p> : <>
        <input className="input" type="email" autoComplete="email" placeholder="jij@voorbeeld.nl" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn-primary w-full" disabled={!ready || !email.includes("@")} onClick={async () => {
          try { await backend.sendMagicLink!(email, "/", false); setSent(true); } catch (e) { toast(errorMessage(e), "error"); }
        }}>Stuur mij een inloglink</button></>}
      <Link href="/" className="text-sm underline text-ink-soft">Terug</Link>
    </Centered>
  );
}
