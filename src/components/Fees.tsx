"use client";
// Kleine bijdrage voor de app: na een bevestigde afspraak vraagt de app de ouder om €1 via bunq.me, op vertrouwen.
// De omschrijving bevat voornaam en een unieke code, zodat de beheerder de betaling in bunq kan terugvinden en afvinken.
// Daarnaast: doneren via bunq.me, en na drie geslaagde beurten één keer de vraag.
import { useState } from "react";
import { Heart } from "lucide-react";
import { useApp, useRpc } from "./AppProvider";
import { Section } from "./ui";

export interface MyFees { bunq_me: string; code: string; donation_due: boolean }

const eur = (n: number) => `€${Number(n).toFixed(2).replace(".", ",")}`;
export const bunqLink = (name: string, amount: number, desc: string) =>
  `https://bunq.me/${encodeURIComponent(name)}/${amount.toFixed(2)}/${encodeURIComponent(desc)}`;

export function FeeCards() {
  const { me, mode } = useApp();
  const fees = useRpc<MyFees>(me?.is_parent && mode === "ouder" ? "my_fees" : null);
  if (!fees.data) return null;
  return <DonationCard f={fees.data} />;
}

function DonationCard({ f }: { f: MyFees }) {
  const { backend, refresh } = useApp();
  const [amount, setAmount] = useState("5");
  if (!f.donation_due || !f.bunq_me) return null;
  const value = Math.max(0, Number(amount.replace(",", ".")) || 0);
  const seen = async () => { await backend.call("donation_seen").catch(() => {}); await refresh(); };
  return (
    <div className="card space-y-3 bg-sun/15">
      <div className="flex items-center gap-3">
        <span className="icon-tile bg-coral text-white"><Heart size={22} /></span>
        <span className="flex-1"><span className="block font-display font-extrabold">Al drie keer een oppas gevonden!</span>
          <span className="text-sm text-ink-soft">Fijn dat de app werkt. Wil je iets extra&apos;s geven? Het bedrag kies je zelf.</span></span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {["2", "5", "10"].map((v) => <button key={v} type="button" className={amount === v ? "chip-on" : "chip"} onClick={() => setAmount(v)}>€{v}</button>)}
        <label className="flex items-center gap-1 font-bold">€<input className="input w-24" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Eigen bedrag" /></label>
      </div>
      <div className="flex gap-2">
        <a className={`btn-primary flex-1 ${value < 0.5 ? "pointer-events-none opacity-50" : ""}`} href={bunqLink(f.bunq_me, value, `Bijdrage ${f.code}`)}
          target="_blank" rel="noopener noreferrer" onClick={seen}>Geef {value ? `€${value.toFixed(2).replace(".", ",")}` : ""}</a>
        <button className="btn-ghost flex-1" onClick={seen}>Nee, dank je</button>
      </div>
    </div>
  );
}

/** Rustige doneeroptie onder Profiel, voor iedereen. */
export function DonateSection() {
  const fees = useRpc<MyFees>("my_fees");
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("5");
  const f = fees.data;
  if (!f?.bunq_me) return null;
  const value = Math.max(0, Number(amount.replace(",", ".")) || 0);
  return (
    <Section title="Steun de app" id="doneren">
    <div className="rounded-[20px] border-2 border-ink bg-sun/25 p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] border-2 border-ink bg-coral text-white shadow-card" aria-hidden><Heart size={20} fill="currentColor" /></span>
        <div className="text-sm">
          <p className="font-display text-[17px] font-extrabold leading-tight">Vind je de app handig?</p>
          <p className="mt-1 text-ink-soft">Een buurtgenoot bouwde hem in eigen tijd, zonder winstoogmerk. Een kleine donatie helpt de kosten te dragen. Het hoeft echt niet.</p>
        </div>
      </div>
      {!open ? (
        <button className="btn-primary mt-3 w-full" onClick={() => setOpen(true)}><Heart size={18} /> Doneer een klein bedrag</button>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {["2", "5", "10"].map((v) => <button key={v} type="button" className={amount === v ? "chip-on" : "chip"} onClick={() => setAmount(v)}>€{v}</button>)}
            <label className="flex items-center gap-1 text-sm font-bold">€<input className="input w-20" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Eigen bedrag" /></label>
          </div>
          <a className={`btn-primary w-full ${value < 0.5 ? "pointer-events-none opacity-50" : ""}`} href={bunqLink(f.bunq_me, value, `Donatie ${f.code}`)} target="_blank" rel="noopener noreferrer"><Heart size={18} /> Doneer €{amount || "0"} via bunq.me</a>
          <button type="button" className="w-full text-center text-sm text-ink-soft underline" onClick={() => setOpen(false)}>Toch niet</button>
        </div>
      )}
    </div>
    </Section>
  );
}

interface FeeReq { amount: number; bunq_me: string; code: string; first_name: string; opened: boolean; paid: boolean }

/** Afspraak staat: vriendelijk betaalverzoek voor de onkosten van de app. Contact is al zichtbaar. */
export function FeeRequestCard({ requestId, sitter }: { requestId: string; sitter: string }) {
  const { backend, refresh } = useApp();
  const q = useRpc<FeeReq | null>("fee_request", { p_request: requestId });
  const [opened, setOpened] = useState(false);
  const f = q.data;
  if (!f) return null;
  if (f.paid || f.opened) return null;
  const link = bunqLink(f.bunq_me, Number(f.amount), `Oppas-app ${f.first_name} ${f.code}`);
  if (opened) return <p className="flex items-center gap-2 text-sm text-ink-soft"><Heart size={16} className="text-tomato" />Dank je wel voor je bijdrage aan de app!</p>;
  return (
    <div className="space-y-2 rounded-[16px] border-2 border-ink bg-sun/20 p-3">
      <p className="font-display font-extrabold">Top, {sitter} komt oppassen!</p>
      <p className="text-sm">Rond de afspraak af met een bijdrage van {eur(Number(f.amount))} voor de app. Daarna zien jullie elkaars nummer en adres en kunnen jullie chatten. Betalen gaat met één tik via bunq.me (iDEAL kan ook). De oppas zelf betaal je gewoon onderling.</p>
      <a className="btn-primary w-full" href={link} target="_blank" rel="noopener noreferrer"
        onClick={() => { setOpened(true); backend.call("fee_opened", { p_request: requestId }).then(() => refresh()).catch(() => {}); }}>Afronden: {eur(Number(f.amount))} via bunq.me</a>
      <p className="text-xs text-ink-soft">Deze app is gemaakt door een buurtgenoot, zonder winstoogmerk. De bijdrage dekt alleen de onkosten, zoals hosting en aanpassingen. Kenmerk: {f.code}</p>
    </div>
  );
}
