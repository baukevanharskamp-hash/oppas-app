"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Avatar, Modal, Page, Section } from "@/components/ui";
import { enablePush, pushSupport } from "@/components/Push";
import { DEMO } from "@/lib/config";
import { TAGS, type Channel, type Me } from "@/lib/types";

const CHANNEL_LABEL: Record<Channel, string> = { push: "Pushbericht", email: "E-mail", sms: "Sms" };

export default function Profiel() {
  return <Gate allowPending><Content /></Gate>;
}

function Content() {
  const { me } = useApp();
  if (!me) return null;
  return (
    <Page title="Profiel">
      <Details me={me} />
      {me.is_sitter && <SitterProfile me={me} />}
      <Notifications me={me} />
      {me.age < 18 && me.guardians.length > 0 && (
        <Section title="Gekoppelde ouder">
          {me.guardians.map((g) => <div key={g.guardian_id} className="card text-sm"><strong>{g.first_name}</strong> {g.approved ? "heeft je account goedgekeurd" : "moet je account nog goedkeuren"}. Je ouder krijgt een kopie van elke uitnodiging en bevestiging, en kan afspraken annuleren.</div>)}
        </Section>
      )}
      {me.age >= 18 && <Children me={me} />}
      <Privacy />
    </Page>
  );
}

function Details({ me }: { me: Me }) {
  const { backend, act } = useApp();
  const streets = useRpc<{ id: string; name: string }[]>("list_streets");
  const [f, setF] = useState({ first: me.first_name, last: me.last_name, phone: me.phone, email: me.email, street: me.street_id, house: me.house_number, parent: me.is_parent, sitter: me.is_sitter, photo: me.photo_url ?? "" });
  const minor = me.age < 18;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  async function pickPhoto(file: File) {
    const img = await createImageBitmap(file);
    const size = 256, c = document.createElement("canvas");
    c.width = c.height = size;
    const s = Math.min(img.width, img.height);
    c.getContext("2d")!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    setF({ ...f, photo: c.toDataURL("image/jpeg", 0.8) });
  }

  return (
    <Section title="Jouw gegevens">
      <div className="card space-y-3">
        <div className="flex items-center gap-3">
          <Avatar name={f.first || "?"} url={f.photo || null} size={64} />
          <div className="flex flex-col gap-1 text-sm">
            <label className="cursor-pointer underline">Foto kiezen (optioneel)<input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && pickPhoto(e.target.files[0])} /></label>
            {f.photo && <button className="text-left underline text-ink-soft" onClick={() => setF({ ...f, photo: "" })}>Foto weghalen</button>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label><span className="label">Voornaam</span><input className="input" value={f.first} onChange={set("first")} /></label>
          <label><span className="label">Achternaam 🔒</span><input className="input" value={f.last} onChange={set("last")} /></label>
          <label><span className="label">Telefoon 🔒</span><input className="input" type="tel" value={f.phone} onChange={set("phone")} /></label>
          <label><span className="label">E-mail 🔒</span><input className="input" type="email" value={f.email} onChange={set("email")} /></label>
          <label><span className="label">Straat</span><select className="input" value={f.street} onChange={set("street")}>{(streets.data ?? [{ id: me.street_id, name: me.street }]).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label><span className="label">Huisnummer 🔒</span><input className="input" value={f.house} onChange={set("house")} /></label>
        </div>
        <p className="text-xs text-ink-soft">🔒 = alleen zichtbaar voor je bevestigde oppas/ouder (en je gekoppelde ouder/kind). Het huisnummer krijgt alleen de oppas.</p>
        {!minor && (
          <div className="flex gap-4">
            <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-coral" checked={f.parent} onChange={set("parent")} /> Ik zoek oppas</label>
            <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-coral" checked={f.sitter} onChange={set("sitter")} /> Ik pas op</label>
          </div>
        )}
        <button className="btn-ink w-full" onClick={() => act(() => backend.call("update_profile", {
          p_first_name: f.first, p_last_name: f.last, p_phone: f.phone, p_email: f.email, p_street_id: f.street,
          p_house_number: f.house, p_is_parent: f.parent, p_is_sitter: f.sitter, p_photo_url: f.photo,
        }), "Opgeslagen.")}>Opslaan</button>
      </div>
    </Section>
  );
}

function SitterProfile({ me }: { me: Me }) {
  const { backend, act } = useApp();
  const s = me.sitter ?? { experience_tags: [], experience_text: "", hourly_rate: 0, vog_self_declared: false };
  const [tags, setTags] = useState<string[]>(s.experience_tags);
  const [text, setText] = useState(s.experience_text);
  const [rate, setRate] = useState(String(s.hourly_rate || ""));
  const [vog, setVog] = useState(s.vog_self_declared);
  return (
    <Section title="Als oppas">
      <div className="card space-y-3">
        <div><span className="label">Ervaring</span>
          <div className="flex flex-wrap gap-2">{Object.entries(TAGS).map(([k, v]) => (
            <button key={k} className={tags.includes(k) ? "chip-on" : "chip"} onClick={() => setTags(tags.includes(k) ? tags.filter((t) => t !== k) : [...tags, k])}>{v}</button>
          ))}</div></div>
        <label className="block"><span className="label">Over jou</span><textarea className="input min-h-24 py-2" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ervaring, wat je leuk vindt, cursussen…" /></label>
        <label className="block"><span className="label">Uurtarief (€)</span><input className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
        {me.age >= 18 && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 accent-coral" checked={vog} onChange={(e) => setVog(e.target.checked)} />
          Ik heb een geldige VOG (Verklaring Omtrent het Gedrag). Dit is je eigen opgave; de app controleert het niet.</label>}
        <p className="text-xs text-ink-soft">Anderen zien: voornaam, leeftijd, straat, ervaring en tarief{me.age < 18 ? ". Geen achternaam." : "."}</p>
        <button className="btn-ink w-full" onClick={() => act(() => backend.call("save_sitter_profile", { p_tags: tags, p_text: text, p_rate: Number(rate.replace(",", ".")) || 0, p_vog: vog }), "Opgeslagen.")}>Opslaan</button>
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
        <button className="btn-ink w-full" onClick={() => act(() => backend.call("set_contact_channels", { p_channels: order }), "Opgeslagen.")}>Voorkeur opslaan</button>
        <div className="rounded-2xl bg-surface p-3 text-sm">
          {me.push_count > 0 ? <p className="font-semibold text-mint">Pushberichten staan aan op {me.push_count} {me.push_count === 1 ? "apparaat" : "apparaten"}.</p> :
            support === "ios-browser" ? <p>Op iPhone werken pushberichten alleen als je de app op je beginscherm zet. <Link className="underline" href="/installeren">Zo doe je dat</Link>.</p> :
            support === "none" ? <p>Deze browser ondersteunt geen pushberichten.</p> :
            <button className="btn-primary w-full" onClick={() => act(() => enablePush((fn, a) => backend.call(fn, a)), "Pushberichten staan aan.")}>Pushberichten aanzetten op dit apparaat</button>}
        </div>
        {!me.email && order.includes("email") && <p className="text-sm text-red-700">Vul je e-mailadres in om e-mail te kunnen krijgen.</p>}
        {!me.phone && order.includes("sms") && <p className="text-sm text-red-700">Vul je telefoonnummer in om sms te kunnen krijgen.</p>}
        <Link className="block text-center text-sm underline" href="/meldingen">Bekijk je recente meldingen</Link>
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
      <div className="card space-y-2">
        <p className="text-sm text-ink-soft">Wil je kind (12–17) oppassen via de app? Maak een uitnodiging. Jij keurt het account goed en stelt de eindtijden in. Ook voor je partner kun je een uitnodiging maken.</p>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-ghost text-sm" onClick={() => makeInvite(true, "Kind")}>Uitnodiging voor mijn kind</button>
          <button className="btn-ghost text-sm" onClick={() => makeInvite(false, "Huisgenoot")}>Uitnodiging voor huisgenoot</button>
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

function ChildCard({ c }: { c: Me["children"][number] }) {
  const { backend, act } = useApp();
  const [wk, setWk] = useState(c.max_end_weekday.slice(0, 5));
  const [we, setWe] = useState(c.max_end_weekend.slice(0, 5));
  return (
    <div className={`card space-y-3 ${!c.approved ? "border-2 border-sun" : ""}`}>
      <p className="font-semibold">{c.first_name} ({c.age}) · {c.approved ? "goedgekeurd" : "wacht op jouw goedkeuring"}</p>
      <div className="grid grid-cols-2 gap-3">
        <label><span className="label">Uiterlijk thuis, doordeweeks</span><input type="time" className="input" value={wk} onChange={(e) => setWk(e.target.value)} /></label>
        <label><span className="label">Vrijdag en zaterdag</span><input type="time" className="input" value={we} onChange={(e) => setWe(e.target.value)} /></label>
      </div>
      <p className="text-xs text-ink-soft">{c.first_name} krijgt alleen verzoeken die vóór deze tijd eindigen. Jij krijgt een kopie van elke uitnodiging en bevestiging, en kunt afspraken annuleren bij Afspraken.</p>
      {c.approved ? (
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-ink" onClick={() => act(() => backend.call("guardian_set", { p_minor: c.minor_id, p_approve: true, p_max_weekday: wk, p_max_weekend: we }), "Opgeslagen.")}>Opslaan</button>
          <button className="btn-danger" onClick={() => act(() => backend.call("guardian_set", { p_minor: c.minor_id, p_approve: false, p_max_weekday: wk, p_max_weekend: we }), `${c.first_name} is niet meer zichtbaar.`)}>Goedkeuring intrekken</button>
        </div>
      ) : (
        <button className="btn-primary w-full" onClick={() => act(() => backend.call("guardian_set", { p_minor: c.minor_id, p_approve: true, p_max_weekday: wk, p_max_weekend: we }), `${c.first_name} is goedgekeurd.`)}>Goedkeuren</button>
      )}
    </div>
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
        <button className="btn-ghost w-full" onClick={exportData}>Mijn gegevens downloaden</button>
        <div className="flex justify-center gap-4 text-sm underline"><Link href="/privacy">Privacyverklaring</Link><Link href="/huisregels">Huisregels</Link><Link href="/installeren">Beginscherm</Link></div>
        <button className="btn-ghost w-full" onClick={async () => { await backend.signOut(); await refresh(); }}>{DEMO ? "Ander persoon kiezen (demo)" : "Uitloggen"}</button>
        <button className="btn-danger w-full" onClick={() => setDel(true)}>Account verwijderen</button>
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
