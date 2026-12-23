"use client";
import { CalendarPlus } from "lucide-react";
import { useState } from "react";
import { googleUrl, outlookUrl, toIcs, type CalEvent } from "@/lib/domain/calendar";
import { DEMO } from "@/lib/config";

/** Knop "Zet in je agenda" met keuze: Apple/iPhone (ics), Google, Outlook, of een .ics-bestand. */
export function AddToCalendar({ event }: { event: CalEvent }) {
  const [open, setOpen] = useState(false);
  const download = () => {
    // In de demo (geen server-route nodig) of als terugval: het bestand direct in de browser maken.
    const blob = new Blob([toIcs(event)], { type: "text/calendar;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `oppassen-${event.start.toISOString().slice(0, 10)}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const fields = { uid: event.uid, title: event.title, start: event.start.toISOString(), end: event.end.toISOString(),
    location: event.location ?? "", description: event.description ?? "" };
  return (
    <div>
      <button type="button" className="btn-ghost w-full" aria-expanded={open} onClick={() => setOpen(!open)}>
        <CalendarPlus size={18} aria-hidden /> Zet in je agenda
      </button>
      {open && (
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
          {DEMO ? (
            <button type="button" className="btn-ghost min-h-11 px-3" onClick={download}>Apple / iPhone</button>
          ) : (
            <form method="post" action="/api/agenda" className="contents">
              {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <button type="submit" className="btn-ghost min-h-11 px-3">Apple / iPhone</button>
            </form>
          )}
          <a className="btn-ghost min-h-11 px-3" href={googleUrl(event)} target="_blank" rel="noopener noreferrer">Google</a>
          <a className="btn-ghost min-h-11 px-3" href={outlookUrl(event)} target="_blank" rel="noopener noreferrer">Outlook.com</a>
          <button type="button" className="btn-ghost min-h-11 px-3" onClick={download}>Ander (.ics)</button>
          <p className="col-span-2 text-xs text-ink-soft">Er gaat alleen mee wat je hier ook ziet: de naam, de tijd en het adres als dat al gedeeld is.</p>
        </div>
      )}
    </div>
  );
}
