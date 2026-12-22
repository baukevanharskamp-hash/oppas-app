"use client";
import { useEffect, useState } from "react";
import { Centered, LogoMark } from "@/components/Gate";

/**
 * Hier komt Google terug als je inlogt vanuit de app op je iPhone-beginscherm. Dit venster heeft een
 * eigen opslag, dus we geven de login door aan de app en vragen je dit venster te sluiten.
 */
export default function Overdracht() {
  const [state, setState] = useState<"bezig" | "klaar" | "fout">("bezig");
  useEffect(() => {
    const n = new URLSearchParams(location.search).get("n") ?? "";
    const hash = new URLSearchParams(location.hash.slice(1));
    const rt = hash.get("refresh_token");
    history.replaceState(null, "", location.pathname); // tokens niet in de adresbalk laten staan
    if (!n || !rt) { setState("fout"); return; }
    fetch("/api/handoff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "put", n, rt }) })
      .then((r) => setState(r.ok ? "klaar" : "fout")).catch(() => setState("fout"));
  }, []);
  return (
    <Centered>
      <LogoMark size={64} />
      {state === "bezig" && <p className="font-bold">Even inloggen…</p>}
      {state === "klaar" && <>
        <p className="text-xl font-extrabold">Gelukt!</p>
        <p className="text-ink-soft">Sluit dit venster (tik linksboven op <strong>Gereed</strong> of het kruisje). Je bent dan in de app ingelogd.</p>
      </>}
      {state === "fout" && <>
        <p className="font-bold">Dat ging niet goed.</p>
        <p className="text-sm text-ink-soft">Sluit dit venster en probeer het opnieuw, of log in met een code per mail.</p>
      </>}
    </Centered>
  );
}
