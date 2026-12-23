// Een afspraak in je eigen agenda: .ics-bestand (Apple Agenda, Outlook, de meeste apps) en links voor Google en Outlook.
// Alleen wat je in de app al ziet gaat mee: voornaam, tijd en het adres zodra dat voor jou zichtbaar is.

export interface CalEvent { uid: string; title: string; start: Date; end: Date; location?: string; description?: string; url?: string }

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Tekst veilig maken voor ics (RFC 5545). */
function esc(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Regels langer dan 75 tekens afbreken (RFC 5545 §3.1). */
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) { out.push(rest.slice(0, 74)); rest = " " + rest.slice(74); }
  out.push(rest);
  return out.join("\r\n");
}

export function toIcs(e: CalEvent, now = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Oppassen in de Bouvy Wijk//NL", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}@oppasmuiden.nl`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(e.start)}`,
    `DTEND:${stamp(e.end)}`,
    `SUMMARY:${esc(e.title)}`,
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : []),
    ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
    ...(e.url ? [`URL:${e.url}`] : []),
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, "TRIGGER:-PT2H", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function googleUrl(e: CalEvent): string {
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${stamp(e.start)}/${stamp(e.end)}`,
    details: [e.description, e.url].filter(Boolean).join("\n\n"), ctz: "Europe/Amsterdam" });
  if (e.location) q.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function outlookUrl(e: CalEvent, work = false): string {
  const q = new URLSearchParams({ path: "/calendar/action/compose", rru: "addevent", subject: e.title,
    startdt: e.start.toISOString(), enddt: e.end.toISOString(), body: [e.description, e.url].filter(Boolean).join("\n\n") });
  if (e.location) q.set("location", e.location);
  return `https://${work ? "outlook.office.com" : "outlook.live.com"}/calendar/0/deeplink/compose?${q}`;
}
