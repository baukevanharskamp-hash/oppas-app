"use client";
import { FacePicker } from "@/components/Face";
import { AddressFields, addressComplete, emptyAddress, type AddressValue } from "@/components/AddressFields";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppProvider";
import { Centered, LogoMark } from "@/components/Gate";
import { SignInPanel } from "@/components/SignIn";
import { Page, Spinner } from "@/components/ui";
import { enablePush, pushSupport } from "@/components/Push";
import { errorMessage } from "@/lib/backend/types";
import { APP_NAME, DEMO } from "@/lib/config";
import { ageOn } from "@/lib/domain/matching";
import { todayLocal } from "@/lib/domain/time";
import type { Channel } from "@/lib/types";

interface Invite { valid: boolean; open?: boolean; label?: string; for_minor?: boolean; wijk?: string; guardian_first_name?: string | null; streets?: { id: string; name: string; outside?: boolean }[] }

const PRESETS = [
  { label: "Doordeweeks na school", days: [1, 2, 3, 4, 5], start: "15:00", end: "18:00" },
  { label: "Doordeweekse avonden", days: [1, 2, 3, 4, 5], start: "18:00", end: "22:00" },
  { label: "Weekend overdag", days: [6, 7], start: "09:00", end: "18:00" },
  { label: "Vrijdag- en zaterdagavond", days: [5, 6], start: "18:00", end: "00:00" },
];

/** Aanmelden: met een uitnodigingscode (huisgenoot of kind) of zonder (token leeg). */
export function Onboarding({ token }: { token: string }) {
  const { ready, backend, me, uid, refresh, toast } = useApp();
  const router = useRouter();
  const [inv, setInv] = useState<Invite | null>(null);
  const [step, setStep] = useState<"rol" | "profiel" | "beschikbaar" | "bereik">("rol");
  const [role, setRole] = useState<{ parent: boolean; sitter: boolean }>({ parent: true, sitter: false });
  const [f, setF] = useState({ first: "", last: "", birth: "", phone: "", email: "" });
  const [addr, setAddr] = useState<AddressValue>(emptyAddress());
  const [face, setFace] = useState("");
  const email = (ready && backend?.userEmail?.()) || "";
  const [busy, setBusy] = useState(false);
  const [presets, setPresets] = useState<number[]>([]);
  const [channels, setChannels] = useState<Channel[]>(["push", "email", "sms"]);

  useEffect(() => {
    if (!ready) return;
    backend.callAnon<Invite>("check_invite", { p_token: token }).then((i) => {
      setInv(i);
      if (i.for_minor) setRole({ parent: false, sitter: true });
    }).catch(() => setInv({ valid: false }));
  }, [ready, backend, token]);

  if (!ready || !inv) return <Spinner />;
  // Na het aanmaken van het account gaan we verder met beschikbaarheid en bereikbaarheid.
  const onboarded = me && (step === "beschikbaar" || step === "bereik");
  if (me && !onboarded) return <Centered><p className="font-semibold">Je hebt al een account, {me.first_name}.</p><Link href="/" className="btn-primary">Naar de app</Link></Centered>;
  if (!inv.valid && !onboarded) return <Centered><p className="text-4xl">✉️</p><p className="font-semibold">Deze uitnodiging is niet (meer) geldig.</p><p className="text-sm text-ink-soft">Een uitnodiging werkt één keer en 30 dagen lang. Vraag de beheerder of je huisgenoot om een nieuwe.</p></Centered>;

  // Supabase: eerst inloggen (Google of code per mail); daarna maak je hier je account.
  if (!DEMO && !uid) {
    return (
      <Centered>
        <LogoMark size={64} />
        <h1 className="text-[28px] font-extrabold tracking-tight">Welkom bij {APP_NAME}</h1>
        <p className="text-ink-soft">{inv.open ? "Log in met Google of je e-mailadres. Daarna maak je in een paar stappen je account." : `Je bent uitgenodigd${inv.label ? ` (${inv.label})` : ""}. Log in om je account te maken.`}</p>
        <div className="card w-full text-left shadow-float"><SignInPanel next={token ? `/uitnodiging/${token}` : "/aanmelden"} allowCreate /></div>
      </Centered>
    );
  }

  const age = f.birth ? ageOn(f.birth, todayLocal()) : null;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function createAccount() {
    setBusy(true);
    try {
      if (DEMO && !uid) await backend.createDemoUser!();
      await backend.call("accept_invite", {
        p_token: token, p_first_name: f.first, p_last_name: f.last, p_birthdate: f.birth, p_phone: f.phone,
        p_email: f.email || email, p_street_id: addr.street_id || null, p_street_name: addr.street_name, p_postcode: addr.postcode, p_house_number: addr.house, p_is_parent: role.parent, p_is_sitter: role.sitter,
      });
      if (face) await backend.call("set_photo", { p_photo: face }).catch(() => {});
      await backend.afterWrite();
      await refresh();
      setStep(role.sitter ? "beschikbaar" : "bereik");
    } catch (e) {
      toast(errorMessage(e), "error");
      if (DEMO && !me) { await backend.deleteAccount().catch(() => {}); }
    }
    setBusy(false);
  }

  const dots = ["rol", "profiel", "beschikbaar", "bereik"].filter((s) => s !== "beschikbaar" || role.sitter);
  return (
    <Page title={step === "rol" ? "Welkom!" : step === "profiel" ? "Over jou" : step === "beschikbaar" ? "Wanneer kun je?" : "Hoe bereiken we je?"}>
      <div className="flex gap-1">{dots.map((s) => <span key={s} className={`h-1.5 flex-1 rounded-full ${dots.indexOf(s) <= dots.indexOf(step) ? "bg-coral" : "bg-line"}`} />)}</div>

      {step === "rol" && (
        <div className="space-y-3">
          <p className="text-ink-soft">{inv.open ? `Welkom bij de oppas-app van de ${inv.wijk}. Wat wil je doen?` : `Je bent uitgenodigd voor de oppas-app van de ${inv.wijk}${inv.label ? ` (${inv.label})` : ""}.`}
            {inv.for_minor && ` ${inv.guardian_first_name ?? "Je ouder"} heeft je uitgenodigd om op te passen. ${inv.guardian_first_name ?? "Je ouder"} kijkt mee. Ben je jonger dan 16, dan keurt ${inv.guardian_first_name ?? "je ouder"} je account eerst goed.`}</p>
          {!inv.for_minor && (
            <>
              {([["Ik zoek een oppas", "", { parent: true, sitter: false }], ["Ik wil oppassen", "", { parent: false, sitter: true }], ["Allebei", "", { parent: true, sitter: true }],
                ["Ik ben ouder van een oppasser", "Je kind wil oppassen. Jij maakt de uitnodiging, keurt het account goed en kijkt mee.", { parent: false, sitter: false }]] as const).map(([label, sub, val]) => {
                const on = role.parent === val.parent && role.sitter === val.sitter;
                return <button key={label} className={`card w-full text-left ${on ? "ring-2 ring-coral" : ""}`} onClick={() => setRole({ ...val })}>
                  <span className="block text-lg font-semibold">{label}</span>{sub && <span className="mt-0.5 block text-sm text-ink-soft">{sub}</span>}</button>;
              })}
              <p className="text-sm text-ink-soft">Oppas vragen kan als je in de wijk woont. Oppassen mag ook als je erbuiten woont.</p>
              <p className="text-sm text-ink-soft">Ben je 12 tot 16 en wil je oppassen? Vraag je ouder/verzorger om in de app een uitnodiging voor jou te maken. Vanaf 16 meld je je gewoon zelf aan.</p>
            </>
          )}
          <button className="btn-primary w-full" onClick={() => setStep("profiel")}>Verder</button>
        </div>
      )}

      {step === "profiel" && (
        <div className="card space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label><span className="label">Voornaam</span><input className="input" value={f.first} onChange={set("first")} autoComplete="given-name" /></label>
            <label><span className="label">Achternaam 🔒</span><input className="input" value={f.last} onChange={set("last")} autoComplete="family-name" /></label>
            <label className="col-span-2"><span className="label">Geboortedatum 🔒 (anderen zien alleen je leeftijd)</span><input type="date" className="input" value={f.birth} max={todayLocal()} onChange={set("birth")} /></label>
            <label><span className="label">Telefoon 🔒</span><input className="input" type="tel" value={f.phone} onChange={set("phone")} placeholder="06…" autoComplete="tel" /></label>
            <label><span className="label">E-mail 🔒</span><input className="input" type="email" value={f.email || email} onChange={set("email")} autoComplete="email" /></label>
            <AddressFields value={addr} onChange={setAddr} streets={inv.streets} parent={role.parent} />
          </div>
          <div className="space-y-2 pt-2">
            <p className="font-display text-lg font-extrabold">Foto of avatar</p>
            <FacePicker value={face} onChange={setFace} minor={!!inv.for_minor} />
          </div>
          <p className="text-xs text-ink-soft">🔒 Privé. Pas na een bevestigde afspraak zien jij en de ander elkaars naam, telefoon en e-mail; de oppas krijgt dan het huisnummer.</p>
          {age != null && age < 12 && <p className="text-sm text-red-700">Je moet minstens 12 jaar zijn.</p>}
          {age != null && age >= 12 && age < 16 && !inv.for_minor && <p className="text-sm text-red-700">Ben je jonger dan 16? Dan meld je je aan via een uitnodiging van je ouder/verzorger.</p>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" required className="mt-0.5 h-5 w-5 accent-coral" id="akkoord" />
            <span>Ik ga akkoord met de <Link href="/huisregels" className="underline" target="_blank">huisregels</Link> en de <Link href="/privacy" className="underline" target="_blank">privacyverklaring</Link>.</span></label>
          <button className="btn-primary w-full" disabled={busy || !f.first || !f.birth || !face || !addressComplete(addr) || (role.parent && addr.in_area === false)}
            onClick={() => { if (!(document.getElementById("akkoord") as HTMLInputElement).checked) { toast("Vink de huisregels en privacyverklaring aan.", "error"); return; } createAccount(); }}>
            {busy ? "Even bezig…" : "Account aanmaken"}</button>
        </div>
      )}

      {step === "beschikbaar" && (
        <div className="space-y-3">
          <p className="text-ink-soft">Wanneer kun je meestal? Kies wat past; later kun je het precies instellen per dag, en vakanties toevoegen.</p>
          {PRESETS.map((p, i) => (
            <button key={p.label} className={`card flex w-full items-center justify-between text-left ${presets.includes(i) ? "ring-2 ring-coral" : ""}`} onClick={() => setPresets(presets.includes(i) ? presets.filter((x) => x !== i) : [...presets, i])}>
              <span><span className="block font-semibold">{p.label}</span><span className="text-sm text-ink-soft">{p.start}–{p.end}</span></span><span>{presets.includes(i) ? "✓" : ""}</span>
            </button>
          ))}
          <button className="btn-primary w-full" onClick={async () => {
            const rules = presets.flatMap((i) => PRESETS[i].days.map((d) => ({ weekday: d, start_time: PRESETS[i].start, end_time: PRESETS[i].end })));
            try { await backend.call("set_availability", { p_kind: "beschikbaar", p_rules: rules }); } catch (e) { toast(errorMessage(e), "error"); return; }
            setStep("bereik");
          }}>Verder</button>
        </div>
      )}

      {step === "bereik" && (
        <div className="space-y-3">
          <p className="text-ink-soft">Wat werkt het best om je te bereiken? Zet ze op volgorde: komt er geen reactie, dan probeert de app het volgende.</p>
          {channels.map((c, i) => (
            <div key={c} className="card flex items-center gap-2"><span className="w-5 font-bold text-coral">{i + 1}</span>
              <span className="flex-1">{c === "push" ? "Pushbericht" : c === "email" ? "E-mail" : "Sms"}</span>
              <button className="h-11 w-11 rounded-2xl border border-line bg-card disabled:opacity-30" disabled={i === 0} aria-label="Omhoog"
                onClick={() => { const o = [...channels]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; setChannels(o); }}>↑</button>
            </div>
          ))}
          {pushSupport() === "ok" && <button className="btn-ink w-full" onClick={async () => { try { toast(await enablePush((fn, a) => backend.call(fn, a))); } catch (e) { toast(errorMessage(e), "error"); } }}>Pushberichten aanzetten</button>}
          {pushSupport() === "ios-browser" && <p className="card border-sky/25 bg-sky/10 text-sm">Op iPhone: zet de app eerst op je beginscherm (Deel → Zet op beginscherm), open hem daar en zet dan pushberichten aan bij Profiel.</p>}
          <button className="btn-primary w-full" onClick={async () => {
            try { await backend.call("set_contact_channels", { p_channels: channels }); } catch { /* */ }
            await refresh();
            router.push(me?.status === "pending" ? "/" : "/installeren?welkom=1");
          }}>Klaar</button>
        </div>
      )}
    </Page>
  );
}
