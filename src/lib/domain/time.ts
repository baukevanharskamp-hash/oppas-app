// Tijd-hulpjes. Alle tijden in de app zijn Nederlandse tijd (Europe/Amsterdam).
export const TZ = "Europe/Amsterdam";

/** "19:30" of "19:30:00" → minuten sinds middernacht */
export function toMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function fromMinutes(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Dagnummer sinds 1970-01-01 voor een "YYYY-MM-DD"-datum (los van tijdzones). */
export function dayNumber(date: string): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function dateFromDayNumber(n: number): string {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  return dateFromDayNumber(dayNumber(date) + n);
}

/** ISO-weekdag: 1 = maandag ... 7 = zondag */
export function isoWeekday(date: string): number {
  const wd = new Date(dayNumber(date) * 86400000).getUTCDay();
  return wd === 0 ? 7 : wd;
}

/** Datum, minuten en weekdag van een moment, in Nederlandse tijd. */
export function localParts(at: Date): { date: string; minutes: number; weekday: number } {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, minutes: Number(p.hour) * 60 + Number(p.minute), weekday: isoWeekday(date) };
}

/** Een lokale (Nederlandse) datum + tijd als Date. */
export function zonedToUtc(date: string, time: string): Date {
  const guess = new Date(dayNumber(date) * 86400000 + toMinutes(time) * 60000);
  for (let i = 0; i < 2; i++) {
    const lp = localParts(guess);
    const diff = (dayNumber(lp.date) * 1440 + lp.minutes) - (dayNumber(date) * 1440 + toMinutes(time));
    if (diff === 0) break;
    guess.setTime(guess.getTime() - diff * 60000);
  }
  return guess;
}

/** Begin en eind van een tijdvak; eindtijd <= begintijd betekent tot na middernacht. */
export function slotInstants(date: string, start: string, end: string): { start: Date; end: Date } {
  const endDate = toMinutes(end) <= toMinutes(start) ? addDays(date, 1) : date;
  return { start: zonedToUtc(date, start), end: zonedToUtc(endDate, end) };
}

export function todayLocal(now = new Date()): string {
  return localParts(now).date;
}

const DAGEN = ["maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag", "zondag"];
const DAGEN_KORT = ["ma", "di", "wo", "do", "vr", "za", "zo"];
const MAANDEN = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
export const weekdayName = (wd: number) => DAGEN[wd - 1];
export const weekdayShort = (wd: number) => DAGEN_KORT[wd - 1];

/** "vr 26 dec" */
export function formatDate(date: string, opts: { long?: boolean } = {}): string {
  const [, m, d] = date.slice(0, 10).split("-").map(Number);
  const wd = isoWeekday(date);
  return `${opts.long ? weekdayName(wd) : weekdayShort(wd)} ${d} ${MAANDEN[m - 1]}`;
}

export function formatSlot(start: string, end: string): string {
  return `${start.slice(0, 5)}–${end.slice(0, 5)}`;
}

/** "vandaag", "morgen" of de datum */
export function relativeDay(date: string, now = new Date()): string {
  const diff = dayNumber(date) - dayNumber(todayLocal(now));
  if (diff === 0) return "vandaag";
  if (diff === 1) return "morgen";
  if (diff === -1) return "gisteren";
  return formatDate(date);
}
