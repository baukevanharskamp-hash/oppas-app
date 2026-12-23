// Meer uitleg op het welkomstscherm: zo werkt het, waarom de app er is, veiligheid en veelgestelde vragen.
import { CalendarCheck, Check, ChevronDown, Clock3, Eye, EyeOff, Flag, Hand, Home, Lock, MapPin, Plus, UserPlus, Users } from "lucide-react";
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

type Role = "ouder" | "oppas" | "meekijker";
type Step = { tone: "coral" | "sun" | "mint" | "violet"; icon: ReactNode; title: string; text: string };
type Item = { icon: ReactNode; title: string; text: string };

const STEPS: Record<Role, Step[]> = {
  ouder: [
    { tone: "coral", icon: <Plus size={24} strokeWidth={2.6} />, title: "Vraag een oppas", text: "Kies de dag en de tijd. De app stuurt je vraag alleen naar oppassers die dan kunnen. Heb je al een vaste oppas, dan kan die eerst." },
    { tone: "sun", icon: <Hand size={22} strokeWidth={2.4} />, title: "Een oppas reageert", text: "Buren tikken op Ik kan. Jij ziet wie het zijn en kiest zelf." },
    { tone: "mint", icon: <CalendarCheck size={22} strokeWidth={2.4} />, title: "De afspraak staat", text: "De oppas bevestigt. Na de bijdrage van €1 zien jullie elkaars nummer en adres en kunnen jullie chatten." },
  ],
  oppas: [
    { tone: "violet", icon: <Clock3 size={22} strokeWidth={2.4} />, title: "Zet je rooster", text: "Geef aan wanneer je kunt. Je krijgt alleen vragen die daarbij passen, en 's nachts geen berichten. Een losse avond vrij geef je door op Start." },
    { tone: "sun", icon: <Hand size={22} strokeWidth={2.4} />, title: "Tik op Ik kan", text: "Past een vraag? Laat het weten. De ouder ziet wie er kan en kiest zelf." },
    { tone: "mint", icon: <CalendarCheck size={22} strokeWidth={2.4} />, title: "Bevestig en ga oppassen", text: "Ben je gekozen, bevestig dan. Je ziet het adres en het nummer zodra de ouder de afspraak heeft afgerond." },
  ],
  meekijker: [
    { tone: "coral", icon: <UserPlus size={22} strokeWidth={2.4} />, title: "Nodig je kind uit", text: "Onder Profiel maak je een link voor je kind. Je kind maakt daarmee een eigen account." },
    { tone: "sun", icon: <Check size={22} strokeWidth={2.6} />, title: "Keur het account goed", text: "Is je kind jonger dan 16? Dan doet het pas mee als jij het goedkeurt. Je kiest ook hoe laat het uiterlijk thuis is." },
    { tone: "mint", icon: <Eye size={22} strokeWidth={2.4} />, title: "Kijk mee", text: "Je krijgt een kopie van elk bericht aan je kind. Bij Meekijken zie je verzoeken en afspraken." },
  ],
};

const SAFE: Record<Role, Item[]> = {
  ouder: [
    { icon: <Home size={20} />, title: "Alleen voor buren", text: "Oppas vragen kan alleen als je in de Bouvy Wijk woont. Je account is gekoppeld aan je adres." },
    { icon: <EyeOff size={20} />, title: "Geen nummers vooraf", text: "Telefoon, mail en achternaam zie je pas bij een bevestigde afspraak. Ook de beheerder ziet ze niet." },
    { icon: <MapPin size={20} />, title: "Adres pas na bevestiging", text: "Je huisnummer gaat alleen naar de oppas van een bevestigde afspraak." },
    { icon: <Users size={20} />, title: "Ouders kijken mee", text: "Een tiener onder de 16 doet pas mee als een ouder het goedkeurt. Die ouder krijgt een kopie van elk bericht." },
  ],
  oppas: [
    { icon: <Home size={20} />, title: "Alleen buren vragen je", text: "Wie oppas vraagt, woont in de Bouvy Wijk en heeft een account op een vast adres." },
    { icon: <EyeOff size={20} />, title: "Jouw nummer blijft privé", text: "Je telefoon, mail en achternaam ziet een ouder pas bij een bevestigde afspraak." },
    { icon: <Users size={20} />, title: "Ben je jonger dan 16?", text: "Dan keurt je ouder je account goed, kijkt mee en bepaalt hoe laat je uiterlijk thuis bent. Vragen die later eindigen krijg je niet." },
    { icon: <Flag size={20} />, title: "Voelt iets niet goed?", text: "Zeg de afspraak af of meld het bij een afspraak. De beheerder kijkt ernaar." },
  ],
  meekijker: [
    { icon: <Users size={20} />, title: "Jij houdt overzicht", text: "Je ziet elk bericht aan je kind en kunt een afspraak annuleren." },
    { icon: <EyeOff size={20} />, title: "Nummers blijven privé", text: "Het nummer van je kind ziet een ouder pas bij een bevestigde afspraak. Jij krijgt dan ook het nummer van die ouder." },
    { icon: <MapPin size={20} />, title: "Je weet waar je kind is", text: "Bij een bevestigde afspraak zie je het adres waar je kind gaat oppassen." },
    { icon: <Lock size={20} />, title: "Foto pas na afspraak", text: "De foto van een tiener zien anderen pas na een bevestigde afspraak." },
  ],
};

const FAQ_DATA = {
  kosten: { q: "Wat kost het?", a: "Aanmelden, een oppas zoeken en oppassen kost niets. Staat er een afspraak, dan betaalt de ouder €1 per afspraak voor de app. Een spoedoproep kost apart; het bedrag zie je vooraf. Het oppasgeld spreek je zelf af met de oppas en dat betaal je ook zelf. Daar zit de app niet tussen." },
  bijdrage: { q: "Waarom vraagt de app om €1?", a: "Ik heb deze app in mijn eigen tijd gemaakt. Met €1 per afspraak betaal je mee aan de kosten en aan het werk dat erin zit. Je betaalt na een bevestigde afspraak, via bunq.me." },
  gegevens: { q: "Wie ziet mijn gegevens?", a: "Andere buren zien je voornaam, je straat, je leeftijd en je foto of avatar. De foto van een tiener zie je pas na een afspraak. Je nummer, mail, achternaam en huisnummer ziet alleen degene met wie je een bevestigde afspraak hebt." },
  leeftijd: { q: "Vanaf welke leeftijd mag je oppassen?", a: "Vanaf 16 jaar meld je je zelf aan. Van 13 tot 16 jaar nodigt je ouder je uit en keurt je account goed. Onder de 16 is oppassen op maandag tot en met vrijdag mogelijk tot 19.00 uur en in het weekend tot 20.00 uur. Oppassers mogen ook buiten de wijk wonen." },
  pauze: { q: "Kan ik even niet meedoen?", a: "Ja. Zet je account onder Profiel een week of een maand op pauze. Daarna doe je vanzelf weer mee." },
  verdienen: { q: "Hoeveel verdien ik?", a: "Je kiest zelf je uurtarief onder Profiel. Daar zie je ook wat gebruikelijk is voor jouw leeftijd. Na afloop vul je de uren in, de ouder bevestigt en betaalt jou zelf. De app helpt met een betaalverzoek, maar het geld gaat nooit via de app." },
  oppasbetalen: { q: "Moet ik als oppas iets betalen?", a: "Nee. Oppassen is gratis. Alleen de ouder krijgt na een bevestigde afspraak een verzoek om €1 voor de app." },
  geenvragen: { q: "Ik krijg geen vragen, hoe kan dat?", a: "Je krijgt alleen vragen die passen bij je rooster, je leeftijd en je uurtarief. Zet meer tijden in je rooster of kijk of je tarief past bij wat ouders vragen." },
  briefje: { q: "Wat is het oppasbriefje?", a: "Daarop zet je één keer de bedtijden, het eten en wie je oppas belt bij nood. Je oppas kan het lezen zodra de afspraak is afgerond, tot 12 uur na het oppassen. Verder ziet niemand het." },
  briefjeoppas: { q: "Hoe weet ik wat de kinderen nodig hebben?", a: "Heeft de ouder een oppasbriefje gemaakt, dan lees je dat bij Afspraken zodra de afspraak is afgerond. Daarin staan bijvoorbeeld bedtijden en wie je belt bij nood." },
  vrij: { q: "Ik heb onverwacht een avond vrij. Wat nu?", a: "Geef het moment door op Start. Ouders zien dan dat je kunt en kunnen je meteen vragen. Je beslist per vraag zelf." },
  kindgeld: { q: "Moet mijn kind iets betalen?", a: "Nee. Oppassen is gratis. Je kind spreekt zelf een uurtarief af en de ouder betaalt het rechtstreeks." },
  kindstop: { q: "Kan ik een afspraak van mijn kind afzeggen?", a: "Ja. Bij Meekijken kun je elke afspraak van je kind annuleren. De ouder krijgt meteen bericht." },
  kindleeftijd: { q: "Vanaf welke leeftijd mag mijn kind oppassen?", a: "Vanaf 13 jaar via jouw uitnodiging. Onder de 16 keur jij het account goed. Onder de 16 is oppassen op maandag tot en met vrijdag mogelijk tot 19.00 uur en in het weekend tot 20.00 uur. Vanaf 16 mag je kind zich ook zelf aanmelden en kun jij via je uitnodiging meekijken." },
};
const FAQ: Record<Role | "alle", (keyof typeof FAQ_DATA)[]> = {
  alle: ["kosten", "bijdrage", "gegevens", "leeftijd", "pauze"],
  ouder: ["kosten", "bijdrage", "briefje", "gegevens", "pauze"],
  oppas: ["verdienen", "oppasbetalen", "vrij", "briefjeoppas", "geenvragen", "gegevens", "pauze"],
  meekijker: ["kindleeftijd", "kindstop", "kindgeld", "gegevens"],
};

/** Uitleg voor de startpagina. Zonder rol (nog niet ingelogd) de uitleg voor ouders, met de algemene vragen. */
export function WelcomeInfo({ wide = false, role }: { wide?: boolean; role?: Role }) {
  const r: Role = role ?? "ouder";
  const steps = STEPS[r], safe = SAFE[r], faq = FAQ[role ?? "alle"].map((k) => FAQ_DATA[k]);
  return (
    <div className={wide ? "space-y-2 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:space-y-0" : "space-y-2"}>
      <Block title={role === "oppas" ? "Zo werkt oppassen" : role === "meekijker" ? "Zo kijk je mee" : "Zo werkt het"}>
        <ol className="space-y-3">
          {steps.map((s, i) => (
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
          {safe.map((s) => (
            <div key={s.title} className="flex items-start gap-3">
              <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-[12px] border-2 border-ink bg-mint/20 text-ink" aria-hidden>{s.icon}</span>
              <div className="text-sm"><p className="font-bold">{s.title}</p><p className="text-ink-soft">{s.text}</p></div>
            </div>
          ))}
        </div>
      </Block>

      <Block title="Veelgestelde vragen">
        <div className="card divide-y-2 divide-dashed divide-ink/15 py-1">
          {faq.map((f) => (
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

