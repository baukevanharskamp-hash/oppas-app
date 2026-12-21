"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Page } from "@/components/ui";

export default function Installeren() {
  const [os, setOs] = useState<"ios" | "android" | "anders">("anders");
  const [welkom, setWelkom] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent;
    setOs(/iphone|ipad|ipod/i.test(ua) ? "ios" : /android/i.test(ua) ? "android" : "anders");
    setWelkom(new URLSearchParams(location.search).has("welkom"));
  }, []);
  return (
    <Page title="Op je beginscherm" back="/">
      {welkom && <div className="card border-mint/30 bg-mint/12"><strong>Welkom in de buurtapp!</strong> Nog één ding: zet de app op je beginscherm, dan komen meldingen echt aan.</div>}
      <div className="card border-sun/40 bg-sun/12 text-sm"><strong>Waarom?</strong> Dan opent de app als een gewone app, en op iPhone werken pushberichten <em>alleen</em> als je de app via het beginscherm opent (iOS 16.4 of nieuwer).</div>

      <section className={`card space-y-2 ${os === "ios" ? "ring-2 ring-coral" : ""}`}>
        <h2 className="text-lg font-bold">iPhone en iPad</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Open deze pagina in <strong>Safari</strong>.</li>
          <li>Tik op de knop <strong>Deel</strong> (vierkantje met pijl omhoog).</li>
          <li>Kies <strong>Zet op beginscherm</strong> en tik op <strong>Voeg toe</strong>.</li>
          <li>Open de app vanaf je beginscherm en ga naar <strong>Profiel → Pushberichten aanzetten</strong>.</li>
        </ol>
      </section>

      <section className={`card space-y-2 ${os === "android" ? "ring-2 ring-coral" : ""}`}>
        <h2 className="text-lg font-bold">Android</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Open deze pagina in <strong>Chrome</strong>.</li>
          <li>Tik op <strong>⋮</strong> rechtsboven.</li>
          <li>Kies <strong>App installeren</strong> of <strong>Toevoegen aan startscherm</strong>.</li>
          <li>Sta meldingen toe als daarom gevraagd wordt (of via Profiel).</li>
        </ol>
      </section>

      <p className="px-1 text-sm text-ink-soft">Liever geen pushberichten? Kies bij Profiel voor e-mail of sms.</p>
      <Link href="/" className="btn-primary w-full">Naar de app</Link>
    </Page>
  );
}
