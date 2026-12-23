// Meer uitleg op het welkomstscherm: zo werkt het, waarom de app er is, veiligheid en veelgestelde vragen.
import { CalendarCheck, ChevronDown, EyeOff, Hand, Home, MapPin, Plus, Users } from "lucide-react";
import type { ReactNode } from "react";

function Sticker({ tone, children }: { tone: "coral" | "sun" | "mint" | "violet"; children: ReactNode }) {
  const bg = { coral: "bg-coral text-white", sun: "bg-sun text-ink", mint: "bg-mint text-white", violet: "bg-violet text-white" }[tone];
  return <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-[16px] border-2 border-ink shadow-card ${bg}`} aria-hidden>{children}</span>;
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 pt-4">
      <h2 className="px-1 text-[20px] font-extrabold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

const STEPS = [
  { tone: "coral" as const, icon: <Plus size={24} strokeWidth={2.6} />, title: "Vraag een oppas", text: "Kies de dag en de tijd. De app stuurt je vraag alleen naar oppassers die dan kunnen, en als je wilt eerst naar je vaste oppas." },
  { tone: "sun" as const, icon: <Hand size={22} strokeWidth={2.4} />, title: "Een oppas reageert", text: "Buren tikken op Ik kan. Jij ziet wie het zijn en kiest zelf." },
  { tone: "mint" as const, icon: <CalendarCheck size={22} strokeWidth={2.4} />, title: "De afspraak staat", text: "De oppas bevestigt. Na de bijdrage van €1 zien jullie elkaars nummer en adres en kunnen jullie chatten." },
];

const SAFE = [
  { icon: <Home size={20} />, title: "Alleen voor buren", text: "Oppas vragen kan alleen als je in de Bouvy Wijk woont. Je account is gekoppeld aan je adres." },
  { icon: <EyeOff size={20} />, title: "Geen nummers vooraf", text: "Telefoon, mail en achternaam zie je pas bij een bevestigde afspraak. Ook de beheerder ziet ze niet." },
  { icon: <MapPin size={20} />, title: "Adres pas na bevestiging", text: "Je huisnummer gaat alleen naar de oppas van een bevestigde afspraak." },
  { icon: <Users size={20} />, title: "Ouders kijken mee", text: "Een tiener onder de 16 doet pas mee als een ouder het goedkeurt. Die ouder krijgt een kopie van elk bericht." },
];

const FAQ = [
  { q: "Wat kost het?", a: "Aanmelden, een oppas zoeken en oppassen kost niets. Staat er een afspraak, dan betaalt de ouder €1 per afspraak voor de app. Een spoedoproep kost apart; het bedrag zie je vooraf. Het oppasgeld spreek je zelf af met de oppas en dat betaal je ook zelf. Daar zit de app niet tussen." },
  { q: "Waarom vraagt de app om €1?", a: "Ik heb deze app in mijn eigen tijd gemaakt. Met €1 per afspraak betaal je mee aan de kosten en aan het werk dat erin zit. Je betaalt na een bevestigde afspraak, via bunq.me." },
  { q: "Wie ziet mijn gegevens?", a: "Andere buren zien je voornaam, je straat, je leeftijd en je foto of avatar. De foto van een tiener zie je pas na een afspraak. Je nummer, mail, achternaam en huisnummer ziet alleen degene met wie je een bevestigde afspraak hebt." },
  { q: "Vanaf welke leeftijd mag je oppassen?", a: "Vanaf 16 jaar meld je je zelf aan. Tussen 12 en 16 jaar nodigt je ouder je uit en keurt je account goed. Oppassers mogen ook buiten de wijk wonen." },
  { q: "Wat is het oppasbriefje?", a: "Daarop zet je één keer de bedtijden, het eten en wie je oppas belt bij nood. Je oppas kan het lezen zodra de afspraak is afgerond, tot 12 uur na het oppassen. Verder ziet niemand het." },
  { q: "Kan ik even niet meedoen?", a: "Ja. Zet je account onder Profiel een week of een maand op pauze. Daarna doe je vanzelf weer mee." },
];

export function WelcomeInfo({ wide = false }: { wide?: boolean }) {
  return (
    <div className={wide ? "space-y-2 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:space-y-0" : "space-y-2"}>
      <Block title="Zo werkt het">
        <ol className="space-y-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card flex items-start gap-3">
              <Sticker tone={s.tone}>{s.icon}</Sticker>
              <div>
                <p className="font-display text-[17px] font-extrabold leading-tight"><span className="text-ink-soft">{i + 1}.</span> {s.title}</p>
                <p className="mt-1 text-sm text-ink-soft">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Block>

      <Block title="Waarom deze app?">
        <div className="relative rounded-[20px] border-2 border-ink bg-sun/25 p-4 text-[15px] shadow-card">
          <p>Ik heb deze app in mijn eigen tijd gebouwd, uit pure frustratie dat het altijd zo&apos;n gedoe is om een oppas te vinden. Terwijl er om de hoek vaak iemand woont die graag wil oppassen.</p>
          <p className="mt-2">De app is alleen voor de Bouvy Wijk. Met €1 per afspraak betaal je mee aan de kosten en aan het werk dat erin zit. Er zijn geen advertenties en je gegevens worden niet verkocht.</p>
          <p className="mt-3 font-display font-extrabold">Bauke, je buurtgenoot</p>
        </div>
      </Block>

      <Block title="Veilig en privé">
        <div className="card space-y-3">
          {SAFE.map((s) => (
            <div key={s.title} className="flex items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-[12px] border-2 border-ink bg-mint/20 text-ink" aria-hidden>{s.icon}</span>
              <div className="text-sm"><p className="font-bold">{s.title}</p><p className="text-ink-soft">{s.text}</p></div>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Veelgestelde vragen">
        <div className="card divide-y-2 divide-dashed divide-ink/15 py-1">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-1 font-bold [&::-webkit-details-marker]:hidden">
                {f.q}<ChevronDown size={18} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <p className="pb-1 pt-1 text-sm text-ink-soft">{f.a}</p>
            </details>
          ))}
        </div>
      </Block>
    </div>
  );
}

