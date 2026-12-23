"use client";
// Het oppasbriefje: de ouder vult het één keer in, de oppas leest het bij een afgeronde afspraak.
import Link from "next/link";
import { useState } from "react";
import { NotebookPen } from "lucide-react";
import type { SitterNote } from "@/lib/types";
import { useRpc } from "./AppProvider";
import { Modal } from "./ui";

export const NOTE_FIELDS: { key: Exclude<keyof SitterNote, "updated_at">; label: string; hint: string }[] = [
  { key: "bedtime", label: "Bedtijd en rituelen", hint: "bv. 19:30 naar bed, eerst tanden poetsen, dan een boekje" },
  { key: "food", label: "Eten en drinken", hint: "bv. fruit mag, geen snoep na het eten" },
  { key: "house", label: "Huis en wifi", hint: "bv. wifi-wachtwoord, sleutel, waar de luiers liggen" },
  { key: "emergency", label: "Wie bel je bij nood?", hint: "bv. eerst mij, daarna oma Els: 06…" },
  { key: "doctor", label: "Huisarts en huisartsenpost", hint: "Naam en telefoonnummer" },
  { key: "health", label: "Gezondheid (alleen als het nodig is)", hint: "bv. allergie voor noten" },
  { key: "other", label: "Verder nog", hint: "Huisdieren, buren, wat wel en niet mag" },
];

/** Knop bij een afspraak: de oppas leest het briefje, de ouder kan het nog invullen of aanpassen. */
export function NoteButton({ bookingId, role, hasNote }: { bookingId: string; role: "ouder" | "oppas" | "meekijker"; hasNote: boolean }) {
  const [open, setOpen] = useState(false);
  const note = useRpc<SitterNote | null>(open ? "read_sitter_note" : null, { p_booking: bookingId });
  if (role === "ouder") return (
    <Link href="/oppasbriefje" className="btn-ghost w-full"><NotebookPen size={18} />{hasNote ? "Oppasbriefje bekijken" : "Oppasbriefje invullen"}</Link>
  );
  if (role !== "oppas" || !hasNote) return null;
  return (
    <>
      <button className="btn-ghost w-full" onClick={() => setOpen(true)}><NotebookPen size={18} />Oppasbriefje lezen</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Oppasbriefje">
        {note.error ? <p className="text-sm">{note.error}</p> : note.data === undefined ? <div className="skeleton h-32" />
          : note.data === null ? <p className="text-sm">Dit briefje is niet meer te lezen.</p> : <NoteText n={note.data} />}
        <p className="mt-4 rounded-[14px] border-2 border-ink bg-coral/15 p-3 text-sm font-semibold">Bij levensgevaar bel je altijd eerst <a className="underline" href="tel:112">112</a>.</p>
        <p className="mt-3 text-xs text-ink-soft">Alleen voor jou bij deze afspraak. Het briefje verdwijnt 12 uur na het oppassen.</p>
      </Modal>
    </>
  );
}

export function NoteText({ n }: { n: SitterNote }) {
  return (
    <dl className="space-y-3 text-sm">
      {NOTE_FIELDS.filter((f) => n[f.key]).map((f) => (
        <div key={f.key}><dt className="font-display font-extrabold">{f.key === "health" ? "Gezondheid" : f.label}</dt><dd className="whitespace-pre-line break-words">{n[f.key]}</dd></div>
      ))}
    </dl>
  );
}
