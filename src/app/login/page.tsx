"use client";
import Link from "next/link";
import { Centered, LogoMark } from "@/components/Gate";
import { SignInPanel } from "@/components/SignIn";
import { DEMO } from "@/lib/config";

export default function Login() {
  if (DEMO) return <Centered><p className="font-bold">Deze versie is nog niet gekoppeld aan de echte database.</p><p className="text-sm text-ink-soft">Inloggen werkt zodra Supabase is ingesteld. Tot die tijd kun je de demo bekijken.</p><Link href="/" className="btn-primary w-full">Naar de demo</Link></Centered>;
  return (
    <Centered>
      <LogoMark size={64} />
      <h1 className="text-[28px] font-extrabold tracking-tight">Inloggen</h1>
      <div className="card w-full text-left shadow-float"><SignInPanel next="/" allowCreate={false} /></div>
      <p className="text-sm text-ink-soft">Nog geen account? Je hebt een uitnodiging nodig van de beheerder of iemand uit je huishouden.</p>
      <Link href="/" className="text-sm font-semibold text-ink-soft underline underline-offset-4">Terug</Link>
    </Centered>
  );
}
