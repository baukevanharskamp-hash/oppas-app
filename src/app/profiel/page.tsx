"use client";
import { DonateSection } from "@/components/Fees";
import { FacePicker } from "@/components/Face";
import { AddressFields, emptyAddress, type AddressValue } from "@/components/AddressFields";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChildCard } from "@/components/Guardian";
import { RateCalculator, RateHelp } from "@/components/RateHelp";
import { PaymentSettings } from "@/components/Hours";
import { TourButton } from "@/components/Tour";
import { WhatsNew } from "@/components/WhatsNew";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Avatar, Modal, ModeSwitch, Page, SaveButton, Section } from "@/components/ui";
import { enablePush, pushSupport } from "@/components/Push";
import { DEMO } from "@/lib/config";
import { Baby, Download, LogOut, PauseCircle, PlayCircle, Trash2, UserPlus } from "lucide-react";
import { TAGS, type Channel, type Me } from "@/lib/types";

const CHANNEL_LABEL: Record<Channel, string> = { push: "Pushbericht", email: "E-mail", sms: "Sms" };

export default function Profiel() {
  return <Gate allowPending><Content /></Gate>;
}

function Content() {
  const { me, mode } = useApp();
  if (!me) return null;
  // Wie beide rollen heeft, ziet alleen de onderdelen van de modus waarin hij nu zit.
  const asSitter = me.is_sitter && mode === "oppas", asParent = mode === "ouder";
  return (
    <Page title="Profiel">
      <ModeSwitch />
      <Details me={me} />
      <TourButton />
      {asSitter && <SitterProfile me={me} />}
      {asSitter && <Section title="Betalen" id="betalen"><PaymentSettings me={me} /></Section>}
      <Notifications me={me} />
      <Away me={me} />
      {me.age < 18 && me.guardians.length > 0 && (
        <Section title="Gekoppelde ouder">
          {me.guardians.map((g) => <div key={g.guardian_id} className="card text-sm"><strong>{g.first_name}</strong> {g.approved ? "heeft je account goedgekeurd" : "moet je account nog goedkeuren"}. Je ouder krijgt een kopie van elke uitnodiging en bevestiging, en kan afspraken annuleren.</div>)}
        </Section>
      )}
      {me.age >= 18 && asParent && <Children me={me} />}
      <Section title="Wat is nieuw" id="nieuw">
        <WhatsNew roles={[...(asSitter ? ["oppas" as const] : []), ...(asParent && me.is_parent ? ["ouder" as const] : []),
          ...(!me.is_parent && !me.is_sitter ? ["meekijker" as const] : []), ...(me.is_admin ? ["beheer" as const] : [])]} />
      </Section>
      <Privacy />
      {me.age >= 18 && <Section title="Over deze app"><DonateSection /></Section>}
    </Page>
  );
}

function Details({ me }: { me: Me }) {
  const { backend, act } = useApp();
  const streets = useRpc<{ id: string; name: string; outside?: boolean }[]>("list_streets");
  const [f, setF] = useState({ first: me.first_name, last: me.last_name, phone: me.phone, email: me.email, parent: me.is_parent, sitter: me.is_sitter, photo: me.photo_url ?? "" });
  const [addr, setAddr] = useState<AddressValue>(emptyAddress(me.street_id, me.house_number, me.postcode ?? ""));
  const outsideStreet = addr.in_area === false || (!addr.street_name && !!streets.data?.find((s) => s.id === addr.street_id)?.outside);
  const minor = me.age < 18;
  const [faceOpen, setFaceOpen] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });


  return (
    <Section title="Jouw gegevens">
      <div className="card space-y-3">
        <div className="flex items-center gap-3">
          <Avatar name={f.first || "?"} url={f.photo || null} size={64} />
          <div className="flex-1"><p className="font-display font-extrabold">Zo herkennen buren je</p>
            <button className="text-sm underline" onClick={() => setFaceOpen(true)}>{f.photo ? "Foto of avatar wijzigen" : "Foto of avatar kiezen"}</button></div>
        </div>
        {!f.photo && <p className="rounded-[14px] border-2 border-ink bg-sun/25 p-3 text-sm">Kies een foto of avatar, dan herkennen jullie elkaar als je afspreekt.</p>}
        <Modal open={faceOpen} onClose={() => setFaceOpen(false)} title="Foto of avatar">
          <FacePicker value={f.photo} minor={minor} onChange={(v) => setF({ ...f, photo: v })} />
          <button className="btn-primary mt-4 w-full" onClick={() => { setFaceOpen(false); act(() => backend.call("set_photo", { p_photo: f.photo }), "Opgeslagen."); }}>Klaar</button>
        </Modal>
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">Voornaam</span><input className="input" value={f.first} onChange={set("first")} /></label>
          <label><span className="label">Achternaam 🔒</span><input className="input" value={f.last} onChange={set("last")} /></label>
          <label><span className="label">Telefoon 🔒</span><input className="input" type="tel" value={f.phone} onChange={set("phone")} /></label>
          <label><span className="label">E-mail 🔒</span><input className="input" type="email" value={f.email} onChange={set("email")} /></label>
          {!me.postcode && <p className="col-span-2 text-sm text-ink-soft">Nu: {me.street} {me.house_number}. Vul je postcode in, dan zoeken we je adres op.</p>}
          <AddressFields value={addr} onChange={setAddr} streets={streets.data ?? undefined} parent={f.parent} />
        </div>
        <p className="text-xs text-ink-soft">🔒 = alleen zichtbaar voor je bevestigde oppas/ouder (en je gekoppelde ouder/kind). Het huisnummer krijgt alleen de oppas.</p>
        {!minor && outsideStreet && <p className="text-sm text-ink-soft">Je woont buiten de wijk, dus je kunt oppassen maar geen oppas vragen.</p>}
        {!minor && (
          <div className="flex gap-4">
            <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-coral" checked={f.parent} disabled={outsideStreet && !f.parent} onChange={set("parent")} /> Ik zoek oppas</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-coral" checked={f.sitter} onChange={set("sitter")} /> Ik pas op</label>
          </div>
        )}
        {!minor && !f.parent && !f.sitter && (
          <p className="text-sm text-ink-soft">Geen van beide aangevinkt: je kijkt alleen mee met je kind dat oppast.</p>
        )}
        <SaveButton disabled={!!addr.postcode && !addr.house} onSave={() => backend.call("update_profile", {
          p_first_name: f.first, p_last_name: f.last, p_phone: f.phone, p_email: f.email, p_street_id: addr.street_id || me.street_id,
          p_street_name: addr.street_name, p_postcode: addr.postcode || null, p_house_number: addr.house || me.house_number, p_is_parent: f.parent, p_is_sitter: f.sitter, p_photo_url: f.photo,
        })} />
      </div>
    </Section>
  );
}

function SitterProfile({ me }: { me: Me }) {
  const { backend } = useApp();
  const s = me.sitter ?? { experience_tags: [], experience_text: "", hourly_rate: 0 };
  const [tags, setTags] = useState<string[]>(s.experience_tags);
  const [text, setText] = useState(s.experience_text);
  const [rate, setRate] = useState(String(s.hourly_rate || "").replace(".", ","));
  const repeats = useRpc<number>("my_repeat_count").data ?? 0;
  const [showRepeat, setShowRepeat] = useState(s.show_repeat !== false);
  return (
    <Section title="Als oppas">
      <div className="card space-y-3">
        <div><span className="label">Ervaring</span>
          <div className="flex flex-wrap gap-2">{Object.entries(TAGS).map(([k, v]) => (
            <button key={k} className={tags.includes(k) ? "chip-on" : "chip"} onClick={() => setTags(tags.includes(k) ? tags.filter((t) => t !== k) : [...tags, k])}>{v}</button>
          ))}</div></div>
        <label className="block"><span className="label">Over jou</span><textarea className="input min-h-24 py-2" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ervaring, wat je leuk vindt, cursussen…" /></label>
        <label className="block"><span className="label">Uurtarief (€)</span><input className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
        <RateHelp age={me.age} rate={Number(rate.replace(",", ".")) || 0} onPick={setRate} />
        <RateCalculator age={me.age} />
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-coral" checked={showRepeat} onChange={(e) => setShowRepeat(e.target.checked)} />
          <span>Laat zien hoeveel gezinnen mij vaker vroegen. <span className="text-ink-soft">Zonder namen, en pas vanaf drie gezinnen. {repeats === 0 ? "Nu nog geen." : `Nu ${repeats} ${repeats === 1 ? "gezin" : "gezinnen"}.`}</span></span></label>
        <p className="text-xs text-ink-soft">Anderen zien: voornaam, leeftijd, straat, ervaring en tarief{me.age < 18 ? ". Geen achternaam." : "."}</p>
        <SaveButton onSave={async () => {
          await backend.call("save_sitter_profile", { p_tags: tags, p_text: text, p_rate: Number(rate.replace(",", ".")) || 0 });
          await backend.call("set_show_repeat", { p_show: showRepeat });
        }} />
      </div>
    </Section>
  );
}

function Notifications({ me }: { me: Me }) {
  const { backend, act } = useApp();
  const all: Channel[] = ["push", "email", "sms"];
  const [order, setOrder] = useState<Channel[]>(me.contact_channels);
  const [support, setSupport] = useState<ReturnType<typeof pushSupport>>("none");
  useEffect(() => setSupport(pushSupport()), []);
  const off = all.filter((c) => !order.includes(c));
  const move = (i: number, d: number) => { const o = [...order]; [o[i], o[i + d]] = [o[i + d], o[i]]; setOrder(o); };
  return (
    <Section title="Hoe wil je bereikt worden?" id="meldingen">
      <div className="card space-y-3">
        <p className="text-sm text-ink-soft">Bovenaan = eerst. Reageer je niet op tijd, dan probeert de app het volgende kanaal. Tussen 22:30 en 07:30 alleen bij spoed (en nooit naar tieners).</p>
        <ol className="space-y-2">
          {order.map((c, i) => (
            <li key={c} className="flex items-center gap-2 rounded-2xl border border-line p-2 pl-3">
              <span className="w-5 font-bold text-coral">{i + 1}</span><span className="flex-1">{CHANNEL_LABEL[c]}{c === "sms" && !me.settings.sms_enabled ? <span className="block text-xs text-ink-soft">Sms staat nu uit bij de beheerder</span> : null}</span>
              <button className="h-11 w-11 rounded-2xl border border-line bg-card disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Omhoog">↑</button>
              <button className="h-11 w-11 rounded-2xl border border-line bg-card disabled:opacity-30" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label="Omlaag">↓</button>
              <button className="h-11 w-11 rounded-2xl border border-line bg-card disabled:opacity-30" disabled={order.length === 1} onClick={() => setOrder(order.filter((x) => x !== c))} aria-label="Uitzetten">✕</button>
            </li>
          ))}
        </ol>
        {off.length > 0 && <div className="flex flex-wrap gap-2">{off.map((c) => <button key={c} className="chip" onClick={() => setOrder([...order, c])}>+ {CHANNEL_LABEL[c]}</button>)}</div>}
        <SaveButton onSave={() => backend.call("set_contact_channels", { p_channels: order })}>Voorkeur opslaan</SaveButton>
        <div className="rounded-2xl bg-surface p-3 text-sm">
          {me.push_count > 0 ? <p className="font-semibold text-mint">Pushberichten staan aan op {me.push_count} {me.push_count === 1 ? "apparaat" : "apparaten"}.</p> :
            support === "ios-browser" ? <p>Op iPhone werken pushberichten alleen als je de app op je beginscherm zet. <Link className="underline" href="/installeren">Zo doe je dat</Link>.</p> :
            support === "none" ? <p>Deze browser ondersteunt geen pushberichten.</p> :
            <button className="btn-primary w-full" onClick={() => act(() => enablePush((fn, a) => backend.call(fn, a)), "Pushberichten staan aan.")}>Pushberichten aanzetten op dit apparaat</button>}
        </div>
        <details className="rounded-2xl border border-line p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Zet de app op je beginscherm</summary>
          <p className="mt-2 text-ink-soft">Dan opent hij als een gewone app en komen meldingen goed aan. Op iPhone werken pushberichten alleen zo.</p>
          <p className="mt-2 font-semibold">iPhone en iPad</p>
          <ol className="list-decimal space-y-0.5 pl-5"><li>Open de app in Safari.</li><li>Tik op Deel (vierkantje met pijl omhoog).</li><li>Kies Zet op beginscherm en tik op Voeg toe.</li><li>Open de app vanaf je beginscherm en zet hierboven pushberichten aan.</li></ol>
          <p className="mt-2 font-semibold">Android</p>
          <ol className="list-decimal space-y-0.5 pl-5"><li>Open de app in Chrome.</li><li>Tik op ⋮ rechtsboven.</li><li>Kies App installeren of Toevoegen aan startscherm.</li></ol>
          <Link className="mt-2 inline-block underline" href="/installeren">Uitgebreide uitleg</Link>
        </details>
        {!me.email && order.includes("email") && <p className="text-sm text-red-700">Vul je e-mailadres in om e-mail te kunnen krijgen.</p>}
        {!me.phone && order.includes("sms") && <p className="text-sm text-red-700">Vul je telefoonnummer in om sms te kunnen krijgen.</p>}
        <Link className="block text-center text-sm underline" href="/meldingen">Bekijk je recente meldingen</Link>
      </div>
    </Section>
  );
}

function awayLabel(until: string) {
  return new Date(until).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" });
}

function Away({ me }: { me: Me }) {
  const { backend, act } = useApp();
  const set = (p: string, ok: string) => act(() => backend.call("set_away", { p_period: p }), ok);
  return (
    <Section title="Even op pauze" id="pauze">
      <div className="card space-y-3 text-sm">
        {me.away_until ? (
          <>
            <p className="flex items-start gap-2"><PauseCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
              <span>Je account staat op pauze tot <strong>{awayLabel(me.away_until)}</strong>. Daarna doe je vanzelf weer mee.</span></p>
            <button className="btn-ink w-full" onClick={() => set("", "Je doet weer mee.")}><PlayCircle size={18} aria-hidden /> Nu weer meedoen</button>
          </>
        ) : (
          <>
            <p className="text-ink-soft">Op vakantie of even geen tijd? Zet je account op pauze. Je krijgt dan geen nieuwe oppasverzoeken en staat niet in de lijst met oppassers. Afspraken die al vaststaan blijven gewoon staan. Na de pauze doe je vanzelf weer mee.</p>
            <div className="grid grid-cols-2 gap-2">
              <button className="btn-ghost" onClick={() => set("week", "Je account staat een week op pauze.")}><PauseCircle size={18} aria-hidden /> Een week</button>
              <button className="btn-ghost" onClick={() => set("maand", "Je account staat een maand op pauze.")}><PauseCircle size={18} aria-hidden /> Een maand</button>
            </div>
          </>
        )}
      </div>
    </Section>
  );
}

function Children({ me }: { me: Me }) {
  const { backend, act } = useApp();
  const [invite, setInvite] = useState<{ link: string; minor: boolean } | null>(null);
  const makeInvite = async (minor: boolean, label: string) => {
    const r = await act(() => backend.call<{ token: string }>("create_household_invite", { p_label: label, p_for_minor: minor }));
    if (r) setInvite({ link: `${location.origin}/uitnodiging/${r.token}`, minor });
  };
  return (
    <Section title="Huishouden en kinderen" id="kinderen">
      {me.children.map((c) => <ChildCard key={c.minor_id} c={c} />)}
      {me.children.length > 0 && <Link href="/kinderen" className="btn-ghost w-full">Meekijken: verzoeken en afspraken van je kind</Link>}
      <div className="card space-y-2">
        <p className="text-sm text-ink-soft">Wil je kind oppassen via de app? Maak een uitnodiging. Is je kind 13 tot 16, dan keur jij het account goed en stel je de eindtijden in. Vanaf 16 beheert je kind het account zelf; via jouw uitnodiging kun je wel meekijken. Ook voor je partner kun je een uitnodiging maken.</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-ink px-3 text-sm" onClick={() => makeInvite(true, "Kind")}><Baby size={18} className="shrink-0" />Kind uitnodigen</button>
          <button className="btn-ink px-3 text-sm" onClick={() => makeInvite(false, "Huisgenoot")}><UserPlus size={18} className="shrink-0" />Huisgenoot uitnodigen</button>
        </div>
      </div>
      <Modal open={!!invite} onClose={() => setInvite(null)} title="Uitnodiging klaar">
        <p className="mb-2 text-sm text-ink-soft">Eenmalige link, 30 dagen geldig. Stuur hem zelf door{invite?.minor ? " naar je kind" : ""}.</p>
        <input readOnly className="input text-sm" value={invite?.link ?? ""} onFocus={(e) => e.target.select()} />
        <button className="btn-primary mt-3 w-full" onClick={async () => {
          try { if (navigator.share) await navigator.share({ title: "Uitnodiging oppas-app", url: invite!.link }); else { await navigator.clipboard.writeText(invite!.link); } } catch { /* */ }
        }}>Delen of kopiëren</button>
      </Modal>
    </Section>
  );
}


function Privacy() {
  const { backend, act, refresh, toast } = useApp();
  const [del, setDel] = useState(false);
  const [confirm, setConfirm] = useState("");
  async function exportData() {
    const data = await act(() => backend.call("export_my_data"));
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mijn-gegevens-oppas-app.json";
    a.click();
    toast("Je gegevens zijn gedownload.");
  }
  return (
    <Section title="Privacy en account">
      <div className="card space-y-2">
        <button className="btn-ghost w-full" onClick={exportData}><Download size={18} />Mijn gegevens downloaden</button>
        <div className="flex justify-center gap-4 text-sm underline"><Link href="/privacy">Privacyverklaring</Link><Link href="/huisregels">Huisregels</Link><Link href="/installeren">Beginscherm</Link></div>
        <button className="btn-ghost w-full" onClick={async () => { await backend.signOut(); await refresh(); }}><LogOut size={18} />{DEMO ? "Ander persoon kiezen (demo)" : "Uitloggen"}</button>
        <button className="btn-danger w-full" onClick={() => setDel(true)}><Trash2 size={18} />Account verwijderen</button>
      </div>
      <Modal open={del} onClose={() => setDel(false)} title="Account verwijderen">
        <p className="mb-2 text-sm">Al je gegevens worden definitief verwijderd: profiel, contactgegevens, beschikbaarheid, verzoeken en afspraken. Lopende afspraken worden geannuleerd. Dit kan niet ongedaan worden.</p>
        <label className="text-sm">Typ <strong>verwijder</strong> om te bevestigen<input className="input mt-1" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
        <button className="btn-danger mt-3 w-full" disabled={confirm.trim().toLowerCase() !== "verwijder"} onClick={async () => {
          try { await backend.deleteAccount(); setDel(false); await refresh(); toast("Je account is verwijderd."); }
          catch (e) { toast((e as Error).message, "error"); }
        }}>Definitief verwijderen</button>
      </Modal>
    </Section>
  );
}
