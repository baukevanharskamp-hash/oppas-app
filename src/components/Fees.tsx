"use client";
// Bijdrage voor de app: €1 per geslaagde oppasbeurt (ouder betaalt via bunq.me) en,
// na drie geslaagde beurten, één keer de vraag om een vrijwillige bijdrage.
import { useState } from "react";
import { Heart, Wallet } from "lucide-react";
import { useApp, useRpc } from "./AppProvider";
import { formatDate } from "@/lib/domain/time";

export interface MyFees {
  fee_eur: number; bunq_me: string; code: string; open_amount: number; donation_due: boolean;
  open: { booking_id: string; date: string; sitter_first_name: string; amount: number }[];
}

const eur = (n: number) => `€${Number(n).toFixed(2).replace(".", ",")}`;
export const bunqLink = (name: string, amount: number, desc: string) =>
  `https://bunq.me/${encodeURIComponent(name)}/${amount.toFixed(2)}/${encodeURIComponent(desc)}`;

export function FeeCards() {
  const { me } = useApp();
  const fees = useRpc<MyFees>(me?.is_parent ? "my_fees" : null);
  if (!fees.data) return null;
  return <><FeeCard f={fees.data} /><DonationCard f={fees.data} /></>;
}

function FeeCard({ f }: { f: MyFees }) {
  if (!f.open.length || !f.bunq_me) return null;
  const n = f.open.length;
  const total = Number(f.open_amount);
  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-3">
        <span className="icon-tile bg-sun text-ink"><Wallet size={22} /></span>
        <span className="flex-1"><span className="block font-display font-extrabold">Bijdrage voor de app</span>
          <span className="text-sm text-ink-soft">{eur(Number(f.fee_eur))} per geslaagde oppasbeurt · {n} {n === 1 ? "beurt" : "beurten"}</span></span>
        <span className="font-display text-2xl font-extrabold">{eur(total)}</span>
      </div>
      <p className="text-sm text-ink-soft">{f.open.map((o) => `${formatDate(o.date)} (${o.sitter_first_name})`).join(" · ")}</p>
      <a className="btn-primary w-full" href={bunqLink(f.bunq_me, total, `${f.code} oppas-app`)} target="_blank" rel="noopener noreferrer">
        Betaal {eur(total)} met bunq.me</a>
      <p className="text-xs text-ink-soft">Laat de omschrijving <strong>{f.code}</strong> staan, dan weet de beheerder dat het van jou is en vinkt het af. Dit is alleen voor de app; de oppas betaal je zelf.</p>
    </div>
  );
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
    <div className="space-y-3 px-1 text-sm text-ink-soft">
      <p>Deze app is gemaakt door een buurtgenoot, in eigen tijd, uit pure frustratie dat een oppas vinden altijd zo lastig is. Vind je hem handig en wil je iets terugdoen? Dat kan, maar het hoeft echt niet.</p>
      {!open ? (
        <button className="inline-flex items-center gap-1.5 font-semibold text-ink underline" onClick={() => setOpen(true)}><Heart size={15} /> Doneren</button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {["2", "5", "10"].map((v) => <button key={v} type="button" className={amount === v ? "chip-on" : "chip"} onClick={() => setAmount(v)}>€{v}</button>)}
          <label className="flex items-center gap-1 font-bold text-ink">€<input className="input w-20" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Eigen bedrag" /></label>
          <a className={`btn-ink ${value < 0.5 ? "pointer-events-none opacity-50" : ""}`} href={bunqLink(f.bunq_me, value, `Donatie ${f.code}`)} target="_blank" rel="noopener noreferrer">Via bunq.me</a>
        </div>
      )}
    </div>
  );
}
