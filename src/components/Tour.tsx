"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Banknote, Bell, CalendarCheck, Check, Clock3, Eye, HeartHandshake, MessageCircle, Phone as PhoneIcon, ShieldCheck, Sparkles, Users, X, Zap,
} from "lucide-react";
import { useApp } from "./AppProvider";
import { Avatar } from "./ui";
import type { Me } from "@/lib/types";

interface Slide { key: string; title: string; text: string; bg: string; art: React.ReactNode }

/* ---------- kleine "schermpjes" als illustratie ---------- */

function Phone({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-[230px] origin-center scale-[.86] rounded-[22px] border-[6px] border-ink/90 bg-bg p-3 shadow-[0_30px_60px_-20px_rgba(0,0,0,.45)]">
      <div className="mx-auto mb-2 h-1.5 w-14 rounded-full bg-ink/15" />
      <div className="space-y-2">{children}</div>
    </div>
  );
}
const Mini = ({ children, className = "" }: { children: React.ReactNode; className?: string }) =>
  <div className={`rounded-2xl border border-line bg-card p-2.5 text-[11px] shadow-card ${className}`}>{children}</div>;
const Bubble = ({ icon, title, body, delay = 0 }: { icon: React.ReactNode; title: string; body: string; delay?: number }) => (
  <div className="tour-pop flex items-start gap-2 rounded-2xl bg-card/95 p-2.5 text-left text-[11px] shadow-float backdrop-blur" style={{ animationDelay: `${delay}ms` }}>
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg grad text-white">{icon}</span>
    <span><span className="block font-bold">{title}</span><span className="text-ink-soft">{body}</span></span>
  </div>
);
const Big = ({ children }: { children: React.ReactNode }) => (
  <div className="relative mx-auto flex h-40 w-40 items-center justify-center rounded-[44px] bg-white/20 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,.3)] backdrop-blur">
    {children}
  </div>
);

const ART = {
  welkom: (wijk: string) => (
    <div className="space-y-3 text-center text-white">
      <Big><HeartHandshake size={76} strokeWidth={1.6} /></Big>
      <p className="text-sm font-semibold text-white/80">{wijk}</p>
    </div>
  ),
  vragen: (
    <Phone>
      <p className="px-1 text-[13px] font-extrabold">Oppas vragen</p>
      <Mini><p className="mb-1.5 font-bold">1 · Wanneer?</p><div className="flex gap-1">{["Vandaag", "Morgen", "vr 26"].map((d, i) => <span key={d} className={`rounded-full px-2 py-1 font-semibold ${i === 2 ? "bg-ink text-bg" : "border border-line"}`}>{d}</span>)}</div></Mini>
      <Mini><p className="mb-1.5 font-bold">2 · Hoe laat?</p><div className="grid grid-cols-2 gap-1">{["Avond 19–23", "Laat 20–00"].map((d, i) => <span key={d} className={`rounded-lg px-2 py-1.5 text-center font-semibold ${i === 0 ? "bg-ink text-bg" : "border border-line"}`}>{d}</span>)}</div></Mini>
      <Mini><p className="mb-1.5 font-bold">3 · Kinderen</p><div className="flex gap-1">{[1, 2, 3].map((n) => <span key={n} className={`flex-1 rounded-full py-1 text-center font-bold ${n === 2 ? "bg-ink text-bg" : "border border-line"}`}>{n}</span>)}</div></Mini>
      <div className="rounded-xl grad py-2 text-center text-[11px] font-bold text-white">Vraag oppas</div>
    </Phone>
  ),
  matching: (
    <div className="relative mx-auto h-64 w-64">
      <div className="absolute left-1/2 top-1/2 flex h-20 w-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-coral shadow-float"><Users size={34} /></div>
      {[["N", "Noor", "top-0 left-6", "bg-mint"], ["R", "Ruben", "top-6 right-0", "bg-mint"], ["L", "Lotte", "bottom-2 left-0", "bg-mint"], ["I", "Ingrid", "bottom-0 right-6", "bg-white/30"]].map(([l, n, pos, tone], i) => (
        <div key={n} className={`tour-pop absolute ${pos} flex flex-col items-center gap-1`} style={{ animationDelay: `${150 * i}ms` }}>
          <span className="relative"><Avatar name={l} size={52} />
            <span className={`absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full ${tone} text-white ring-2 ring-white`}>{tone === "bg-mint" ? <Check size={12} strokeWidth={3} /> : <X size={12} strokeWidth={3} />}</span></span>
          <span className="text-xs font-bold text-white">{n}</span>
        </div>
      ))}
    </div>
  ),
  kiezen: (
    <Phone>
      <p className="px-1 text-[13px] font-extrabold">2 reacties</p>
      {[["Noor", "21 · €11/u · EHBO"], ["Lotte", "15 · €6/u · ouder kijkt mee"]].map(([n, d], i) => (
        <Mini key={n} className="flex items-center gap-2">
          <Avatar name={n} size={30} />
          <span className="flex-1"><span className="block font-bold">{n}</span><span className="text-ink-soft">{d}</span></span>
          <span className={`rounded-full px-2 py-1 font-bold ${i === 0 ? "grad text-white" : "border border-line"}`}>Kies</span>
        </Mini>
      ))}
      <Mini className="bg-mint/12 text-center font-bold text-mint">Noor heeft bevestigd</Mini>
    </Phone>
  ),
  contact: (
    <Phone>
      <Mini><p className="font-bold">vr 26 dec · 19:00–23:00</p><p className="text-ink-soft">Oppas: Noor Hendriks (21)</p></Mini>
      <div className="grid grid-cols-3 gap-1.5">
        {[[PhoneIcon, "Bel", "bg-mint"], [MessageCircle, "Sms", "bg-sky"], [MessageCircle, "WhatsApp", "bg-[#25d366]"]].map(([I, l, c]) => {
          const Icon = I as typeof PhoneIcon;
          return <div key={l as string} className="flex flex-col items-center gap-1 rounded-xl bg-card p-2 shadow-card"><span className={`flex h-7 w-7 items-center justify-center rounded-lg ${c} text-white`}><Icon size={14} /></span><span className="text-[10px] font-bold">{l as string}</span></div>;
        })}
      </div>
      <Mini className="flex items-center gap-2"><ShieldCheck size={16} className="text-mint" /><span>Nummer en adres pas zichtbaar na bevestigen</span></Mini>
    </Phone>
  ),
  betalen: (
    <Phone>
      <Mini className="space-y-1"><p className="flex items-center gap-1 font-bold"><Banknote size={13} className="text-mint" />Uren en betalen</p>
        <p className="text-ink-soft">19:00–23:15 · 4,25 uur × €11</p><p className="text-2xl font-extrabold">€46,75</p>
        <div className="grid grid-cols-2 gap-1"><span className="rounded-lg grad py-1.5 text-center font-bold text-white">Klopt</span><span className="rounded-lg border border-line py-1.5 text-center font-bold">Klopt niet</span></div>
      </Mini>
      <Bubble icon={<Banknote size={14} />} title="Betaalverzoek van Noor" body="€46,75 · via je eigen bank of Tikkie" />
    </Phone>
  ),
  privacy: (
    <div className="space-y-3 text-center text-white">
      <Big><ShieldCheck size={76} strokeWidth={1.6} /></Big>
      <div className="flex justify-center gap-2 text-[11px] font-bold">{["Besloten", "Geen trackers", "Geen reclame"].map((t) => <span key={t} className="rounded-full bg-white/20 px-3 py-1 backdrop-blur">{t}</span>)}</div>
    </div>
  ),
  rooster: (
    <Phone>
      <p className="px-1 text-[13px] font-extrabold">Wanneer kun je?</p>
      <Mini>
        <div className="grid grid-cols-7 gap-0.5 text-center text-[9px] font-bold text-ink-soft">{["ma", "di", "wo", "do", "vr", "za", "zo"].map((d) => <span key={d}>{d}</span>)}</div>
        {[0, 1, 2, 3].map((r) => (
          <div key={r} className="mt-0.5 grid grid-cols-7 gap-0.5">{[0, 1, 2, 3, 4, 5, 6].map((c) => {
            const on = (r === 2 && c < 5) || (r === 3 && (c === 4 || c === 5)) || (r === 0 && c > 4);
            return <span key={c} className={`h-5 rounded ${on ? "grad" : "bg-card-2"}`} />;
          })}</div>
        ))}
      </Mini>
      <Mini className="flex items-center gap-2"><CalendarCheck size={14} className="text-violet" />Op vakantie? Zet een pauze, dan krijg je niks.</Mini>
    </Phone>
  ),
  melding: (
    <div className="mx-auto w-64 space-y-2">
      <Bubble icon={<Bell size={14} />} title="Oppas gezocht in de buurt" body="Marieke zoekt een oppas op vr 26 dec 19:00–23:00. Kun jij?" />
      <Bubble icon={<Sparkles size={14} />} title="Je bent gekozen als oppas" body="Marieke wil graag dat jij oppast. Bevestig je het?" delay={250} />
      <Bubble icon={<Check size={14} />} title="Oppas bevestigd" body="Jullie kunnen nu elkaars nummer zien." delay={500} />
    </div>
  ),
  jazeggen: (
    <Phone>
      <Mini><p className="font-bold">vr 26 dec · 19:00–23:00</p><p className="text-ink-soft">Marieke, Voorbeeldstraat · 2 kinderen</p></Mini>
      <div className="grid grid-cols-2 gap-1.5"><span className="rounded-xl border border-line bg-card py-2 text-center text-[11px] font-bold">Ik kan niet</span><span className="rounded-xl grad py-2 text-center text-[11px] font-bold text-white">Ik kan</span></div>
      <Mini className="border-sun/50 bg-sun/10"><p className="font-bold">Je bent gekozen!</p><span className="mt-1 block rounded-lg grad py-1.5 text-center font-bold text-white">Bevestigen</span></Mini>
    </Phone>
  ),
  uren: (
    <Phone>
      <Mini className="space-y-1"><p className="font-bold">Uren doorgeven</p>
        <div className="grid grid-cols-2 gap-1"><span className="rounded-lg bg-card-2 px-2 py-1.5">Begon 19:00</span><span className="rounded-lg bg-card-2 px-2 py-1.5">Klaar 23:15</span></div>
        <div className="flex justify-between rounded-lg bg-card-2 px-2 py-1.5"><span className="text-ink-soft">4,25 × €11</span><span className="font-extrabold">€46,75</span></div>
      </Mini>
      <div className="rounded-xl bg-[#25d366] py-2 text-center text-[11px] font-bold text-white">Betaalverzoek via WhatsApp</div>
      <div className="rounded-xl border border-line bg-card py-2 text-center text-[11px] font-bold">Tikkie of bankapp</div>
    </Phone>
  ),
  push: (
    <div className="space-y-3 text-center text-white">
      <Big><Bell size={76} strokeWidth={1.6} /><span className="absolute right-6 top-6 flex h-8 w-8 items-center justify-center rounded-full bg-white text-sm font-extrabold text-coral">1</span></Big>
      <p className="text-sm font-semibold text-white/80">Push · e-mail · sms</p>
    </div>
  ),
  tiener: (
    <Phone>
      <Mini className="flex items-center gap-2"><Avatar name="Sanne" size={30} /><span className="flex-1"><span className="block font-bold">Je ouder kijkt mee</span><span className="text-ink-soft">Krijgt een kopie van je berichten</span></span><Eye size={16} className="text-violet" /></Mini>
      <Mini><p className="font-bold">Uiterlijk thuis</p><div className="mt-1 grid grid-cols-2 gap-1"><span className="rounded-lg bg-card-2 px-2 py-1.5">ma–do 21:30</span><span className="rounded-lg bg-card-2 px-2 py-1.5">vr/za 23:30</span></div></Mini>
      <Mini className="flex items-center gap-2"><Clock3 size={14} className="text-coral" />Na 22:30 sturen we je niks</Mini>
    </Phone>
  ),
  meekijken: (
    <Phone>
      <p className="px-1 text-[13px] font-extrabold">Meekijken</p>
      <div className="grid grid-cols-3 gap-1">{[["1", "verzoek"], ["1", "afspraak"], ["21:30", "thuis"]].map(([v, l]) => <Mini key={l} className="p-2 text-center"><p className="text-sm font-extrabold">{v}</p><p className="text-[9px] text-ink-soft">{l}</p></Mini>)}</div>
      <Mini><p className="font-bold">Verzoek aan Lotte</p><p className="text-ink-soft">Fatima · do 16:00–19:00</p><span className="mt-1 inline-block rounded-full bg-sky/12 px-2 py-0.5 font-bold text-sky">Lotte zei ja</span></Mini>
      <div className="rounded-xl border border-line bg-card py-2 text-center text-[11px] font-bold">Liever niet, ik zeg af voor Lotte</div>
    </Phone>
  ),
};

/* ---------- welke slides voor wie ---------- */

export function tourSlides(me: Me, mode?: "ouder" | "oppas"): Slide[] {
  // Met twee rollen: alleen de slides van de modus waarin je zit.
  const parent = me.is_parent && (!me.is_sitter || mode !== "oppas");
  const sitter = me.is_sitter && (!me.is_parent || mode === "oppas");
  const wijk = `${me.settings.wijk} · voor en door buren`;
  const minor = me.age < 18;
  const out: Slide[] = [{
    key: "welkom", title: `Welkom, ${me.first_name}!`, bg: "grad",
    text: "Dit is de oppas-app van je eigen buurt. In een paar slides laten we zien hoe het werkt.", art: ART.welkom(wijk),
  }];
  if (parent) out.push(
    { key: "vragen", title: "Oppas vragen in drie tikken", bg: "grad", text: "Kies een dag, een tijdvak en het aantal kinderen. Wekelijks terugkerend kan ook, en bij spoed vinken we dat aan.", art: ART.vragen },
    { key: "matching", title: "Alleen wie echt kan, krijgt een seintje", bg: "bg-violet", text: "De app kijkt naar ieders rooster, leeftijd, tarief en eindtijden. Buren die niet passen, worden niet lastiggevallen.", art: ART.matching },
    { key: "kiezen", title: "Kies uit de reacties", bg: "bg-sun", text: "Je ziet de reacties één voor één, beste match eerst, met ervaring en tarief. Jij kiest, de oppas bevestigt.", art: ART.kiezen },
    { key: "contact", title: "Afronden, dan nummer en adres", bg: "bg-mint", text: "Bevestigt de oppas, dan rond je de afspraak af. Daarna zie je nummer en adres en kun je in de app chatten. Tot die tijd blijft alles privé.", art: ART.contact },
    { key: "betalen", title: "Uren bevestigen, zelf betalen", bg: "grad", text: "Na afloop zien jullie allebei dezelfde uren en hetzelfde bedrag. Betalen doe je rechtstreeks aan de oppas.", art: ART.betalen },
  );
  if (sitter) out.push(
    { key: "rooster", title: minor ? "Vul in wanneer je kunt" : "Jouw rooster, jouw regels", bg: "bg-violet", text: "Tik de blokken aan waarop je meestal kunt. Je krijgt alleen verzoeken die daarin passen.", art: ART.rooster },
    { key: "melding", title: "Een seintje als je nodig bent", bg: "grad", text: "Zoekt een buur een oppas die bij jou past? Dan krijg je een melding. Geen zin of geen tijd? Gewoon nee zeggen mag.", art: ART.melding },
    { key: "jazeggen", title: "Ja zeggen, gekozen worden, bevestigen", bg: "bg-sun", text: "Zeg je ja, dan kan de ouder jou kiezen. Bevestig je daarna, dan staat de afspraak vast.", art: ART.jazeggen },
    { key: "uren", title: "Uren doorgeven en betaald worden", bg: "bg-mint", text: "Na het oppassen geef je je uren door. Is de ouder akkoord, dan stuur je met één tik een betaalverzoek.", art: ART.uren },
  );
  if (minor && (me.age < 16 || me.guardians.length > 0)) out.push({ key: "tiener", title: "Je ouder kijkt mee", bg: "bg-violet", text: "Je ouder keurt je account goed, kiest hoe laat je thuis moet zijn en krijgt een kopie van je berichten. Zo is het voor iedereen veilig.", art: ART.tiener });
  if (!me.is_parent && !me.is_sitter) out.push({ key: "meekijken-start", title: "Jij kijkt mee met je kind", bg: "bg-violet", text: "Maak bij Profiel een uitnodiging voor je kind. Is je kind jonger dan 16, dan keur jij het account goed en kies je hoe laat het thuis moet zijn.", art: ART.meekijken });
  else if (me.children.length && !sitter) out.push({ key: "meekijken", title: "Jij houdt het overzicht", bg: "bg-violet", text: `Je krijgt een kopie van elk bericht aan ${me.children.map((c) => c.first_name).join(" en ")}, ziet elk verzoek en kunt afzeggen of annuleren.`, art: ART.meekijken });
  out.push(
    { key: "push", title: "Zet meldingen aan", bg: "grad", text: "Dan mis je niks. Op iPhone werkt dat als je de app eerst op je beginscherm zet. Na 22:30 sturen we alleen iets bij spoed.", art: ART.push },
    { key: "privacy", title: "Van en voor de buurt", bg: "grad-night", text: "Besloten, zonder reclame of trackers." + (parent ? " Voor elke geslaagde oppasbeurt vraagt de app één euro, zodat hij kan blijven draaien." : "") + " Klopt er iets niet? Gebruik de meldknop.", art: ART.privacy },
  );
  return out;
}

/* ---------- de rondleiding zelf ---------- */

const seenKey = (uid: string) => `oppas-tour-${uid}`;

/** Toont de rondleiding de eerste keer automatisch; met `open` handmatig opnieuw. */
export function Tour({ open, onClose }: { open?: boolean; onClose?: () => void }) {
  const { me, uid, mode } = useApp();
  const path = usePathname();
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    if (!uid || !me || me.status !== "active" || path.startsWith("/uitnodiging")) return;
    try { if (!localStorage.getItem(seenKey(uid)) && localStorage.getItem("oppas-tour-off") !== "1") setAuto(true); } catch { /* */ }
  }, [uid, me, path]);
  const show = open || auto;
  if (!show || !me) return null;
  const close = () => { try { if (uid) localStorage.setItem(seenKey(uid), "1"); } catch { /* */ } setAuto(false); onClose?.(); };
  return <TourSlides slides={tourSlides(me, mode)} onClose={close} />;
}

function TourSlides({ slides, onClose }: { slides: Slide[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const go = (n: number) => track.current?.scrollTo({ left: n * track.current.clientWidth, behavior: "smooth" });
  const last = i === slides.length - 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); if (e.key === "ArrowRight") go(Math.min(i + 1, slides.length - 1)); if (e.key === "ArrowLeft") go(Math.max(i - 1, 0)); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, slides.length, onClose]);
  return (
    <div className="animate-fade fixed inset-0 z-[60] flex items-stretch justify-center bg-black/50 backdrop-blur-sm lg:items-center" role="dialog" aria-modal="true" aria-label="Rondleiding">
      <div className="relative flex w-full flex-col overflow-hidden bg-bg lg:h-[760px] lg:max-w-[440px] lg:rounded-[22px] lg:shadow-float">
        <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),16px)] text-white">
          <span className="text-sm font-bold text-white/80">{i + 1} / {slides.length}</span>
          <button className="rounded-full bg-white/20 px-4 py-2 text-sm font-bold backdrop-blur" onClick={onClose}>Overslaan</button>
        </div>
        <div ref={track} className="relative flex flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          onScroll={(e) => { const el = e.currentTarget; const n = Math.round(el.scrollLeft / el.clientWidth); if (n !== i) setI(n); }}>
          {slides.map((sl, n) => (
            <section key={sl.key} className="flex w-full shrink-0 snap-center flex-col" aria-hidden={n !== i}>
              <div className={`flex h-[60%] items-center justify-center overflow-hidden rounded-b-[36px] border-b-[3px] border-ink px-6 pt-14 ${sl.bg}`}>{n === i || Math.abs(n - i) === 1 ? sl.art : null}</div>
              <div className="flex flex-1 flex-col px-7 pt-7">
                <h2 className="text-[28px] font-extrabold leading-[1.1] tracking-[-0.03em]">{sl.title}</h2>
                <p className="mt-3 text-[16px] leading-relaxed text-ink-soft">{sl.text}</p>
              </div>
            </section>
          ))}
        </div>
        <div className="relative flex items-center gap-4 px-7 pb-[max(env(safe-area-inset-bottom),24px)] pt-2">
          <div className="flex flex-1 gap-1.5">{slides.map((sl, n) => (
            <button key={sl.key} aria-label={`Slide ${n + 1}`} onClick={() => go(n)} className={`h-2 rounded-full transition-all ${n === i ? "w-6 bg-coral" : "w-2 bg-ink/15"}`} />
          ))}</div>
          <button className="btn-primary min-w-36" onClick={() => last ? onClose() : go(i + 1)}>
            {last ? <><Zap size={18} />Aan de slag</> : "Volgende"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function TourButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-ghost w-full" onClick={() => setOpen(true)}><Sparkles size={18} />Rondleiding bekijken</button>
      {open && <Tour open onClose={() => setOpen(false)} />}
    </>
  );
}

