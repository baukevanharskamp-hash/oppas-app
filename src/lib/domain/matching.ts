// Matching: welke oppas past bij welk verzoek? Pure functies, zonder database,
// zodat dezelfde code op de server, in de demo en in de tests draait.
import { addDays, dayNumber, isoWeekday, toMinutes } from "./time";

export type RuleKind = "beschikbaar" | "niet_beschikbaar";
export interface Rule { weekday: number; start_time: string; end_time: string; kind: RuleKind }
export interface DateRange { start_date: string; end_date: string }
export interface BookedSlot { date: string; start_time: string; end_time: string; request_id?: string }

export interface Candidate {
  id: string;
  household_id: string;
  birthdate: string;
  hourly_rate: number;
  guardian_approved: boolean;
  max_end_weekday: string | null;
  max_end_weekend: string | null;
  rules: Rule[];
  exceptions: DateRange[];
  bookings: BookedSlot[];
  /** Vrije momenten die de oppas zelf doorgaf ("zaterdag kan ik"); gaan voor het weekrooster. */
  offers?: BookedSlot[];
}

export interface MatchRequest {
  id: string;
  household_id: string;
  start_time: string;
  end_time: string;
  budget_per_hour: number | null;
  allow_over_budget: boolean;
  min_sitter_age: number;
}

export interface Occurrence { id: string; date: string }

export interface Evaluation { ok: boolean; overBudget: boolean; reasons: string[] }

export interface MatchResult {
  sitter_id: string;
  fit_occurrence_ids: string[];
  total_count: number;
  over_budget: boolean;
}

/** Interval in "lokale minuten sinds 1970" (wandklok, los van zomertijd). */
type Interval = [number, number];

function slot(date: string, start: string, end: string): Interval {
  const s = dayNumber(date) * 1440 + toMinutes(start);
  let e = dayNumber(date) * 1440 + toMinutes(end);
  if (e <= s) e += 1440; // over middernacht
  return [s, e];
}

/** Alle intervallen van regels van één soort rond een datum (dag ervoor t/m dag erna). */
function ruleIntervals(rules: Rule[], kind: RuleKind, date: string): Interval[] {
  const out: Interval[] = [];
  for (let off = -1; off <= 1; off++) {
    const d = addDays(date, off);
    const wd = isoWeekday(d);
    for (const r of rules) if (r.kind === kind && r.weekday === wd) out.push(slot(d, r.start_time, r.end_time));
  }
  return out;
}

function merge(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1]);
    else out.push([iv[0], iv[1]]);
  }
  return out;
}

const overlaps = (a: Interval, b: Interval) => a[0] < b[1] && b[0] < a[1];

export function ageOn(birthdate: string, date: string): number {
  const [by, bm, bd] = birthdate.slice(0, 10).split("-").map(Number);
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** Vrijdag- en zaterdagavond tellen als weekend (de volgende dag is vrij). */
export function isWeekendEvening(date: string): boolean {
  const wd = isoWeekday(date);
  return wd === 5 || wd === 6;
}

/**
 * Eindtijd van een tiener toetsen aan het maximum van de ouder.
 * Een maximum vóór 06:00 betekent "na middernacht" (bv. 00:30).
 */
export function endsWithinLimit(start: string, end: string, max: string): boolean {
  const s = toMinutes(start);
  let e = toMinutes(end);
  if (e <= s) e += 1440;
  let m = toMinutes(max);
  if (m < 360) m += 1440;
  return e <= m;
}

/** Vanaf deze leeftijd mag je oppassen. */
export const MIN_SITTER_AGE = 13;

/** Advies van de app voor de eindtijd onder de 16. Geen grens: ouder en oppas kiezen zelf. */
export const TEEN_ADVICE_END = "22:00";
export const TEEN_ADVICE = "Advies van de app: onder de 16 tot 22.00 uur. De overheid noemt voor 13 tot en met 15 jaar vroegere tijden, van 19.00 tot 21.00 uur.";

/** De tijd die ouder en kind hebben gekozen. Alleen onder de 16. */
function familyEnd(c: Candidate, date: string): string | null {
  if (ageOn(c.birthdate, date) >= 16) return null;
  return isWeekendEvening(date) ? c.max_end_weekend : c.max_end_weekday;
}

export interface MatchOptions { /** Spoedoproep: het vaste rooster telt niet mee (vakantie en andere afspraken wel). */ anyTime?: boolean }

export function evaluateOccurrence(c: Candidate, req: MatchRequest, occ: Occurrence, opts: MatchOptions = {}): Evaluation {
  const reasons: string[] = [];
  let overBudget = false;
  // Onder de 16: loopt het verzoek langer door dan de gezinstijd, dan kijken we of het tot die tijd past.
  // De oppas laat daarbij zien tot hoe laat het kan (zie set_shift_end). Er moet minstens een uur overblijven.
  const family = familyEnd(c, occ.date);
  const shorter = family != null && !endsWithinLimit(req.start_time, req.end_time, family);
  const familyMinutes = family == null ? 0 : toMinutes(family) + (toMinutes(family) < 360 ? 1440 : 0);
  const startsInTime = !shorter || familyMinutes - toMinutes(req.start_time) >= 60;
  const want = slot(occ.date, req.start_time, shorter && startsInTime ? family!.slice(0, 5) : req.end_time);

  if (c.household_id === req.household_id) reasons.push("eigen huishouden");

  // 1. Het hele tijdvak valt binnen de beschikbaarheid.
  //    Een zelf doorgegeven vrij moment dat het hele tijdvak dekt, gaat voor het weekrooster.
  const offered = (c.offers ?? []).some((o) => { const [s, e] = slot(o.date, o.start_time, o.end_time); return s <= want[0] && e >= want[1]; });
  if (!opts.anyTime && !offered) {
    const avail = merge(ruleIntervals(c.rules, "beschikbaar", occ.date));
    if (!avail.some(([s, e]) => s <= want[0] && e >= want[1])) reasons.push("niet beschikbaar op dit tijdstip");

    // 2. Geen vaste niet-beschikbaar-regel die overlapt.
    if (ruleIntervals(c.rules, "niet_beschikbaar", occ.date).some((iv) => overlaps(iv, want)))
      reasons.push("vast niet-moment");
  }

  // 3. Geen uitzondering (vakantie) die overlapt.
  for (const ex of c.exceptions) {
    const iv: Interval = [dayNumber(ex.start_date) * 1440, (dayNumber(ex.end_date) + 1) * 1440];
    if (overlaps(iv, want)) { reasons.push("afwezig (vakantie of uitzondering)"); break; }
  }

  // 4. Geen andere bevestigde boeking op hetzelfde moment.
  for (const b of c.bookings) {
    if (b.request_id && b.request_id === req.id) continue;
    if (overlaps(slot(b.date, b.start_time, b.end_time), want)) { reasons.push("al een afspraak"); break; }
  }

  // 5. Tarief binnen budget (of tonen als "boven budget").
  if (req.budget_per_hour != null && c.hourly_rate > req.budget_per_hour) {
    if (req.allow_over_budget) overBudget = true;
    else reasons.push("tarief boven budget");
  }

  // 6. Minimale leeftijd.
  const age = ageOn(c.birthdate, occ.date);
  if (age < Math.max(MIN_SITTER_AGE, req.min_sitter_age)) reasons.push("te jong voor dit verzoek");

  // 7. Jonger dan 16: goedgekeurd door de ouder, en het begint ruim voor de gezinstijd.
  //    Vanaf 16 bepaalt de oppas zelf hoe laat het wordt, ook als een ouder meekijkt.
  if (age < 16 && !c.guardian_approved) reasons.push("wacht op goedkeuring ouder");
  if (!startsInTime) reasons.push("begint te laat voor de gezinstijd");

  return { ok: reasons.length === 0, overBudget, reasons };
}

/** Matching voor een heel verzoek. Alleen oppassers die op minstens één datum kunnen. */
export function matchRequest(req: MatchRequest, occurrences: Occurrence[], candidates: Candidate[], opts: MatchOptions = {}): MatchResult[] {
  const out: MatchResult[] = [];
  for (const c of candidates) {
    const fits: string[] = [];
    let over = false;
    for (const o of occurrences) {
      const ev = evaluateOccurrence(c, req, o, opts);
      if (ev.ok) { fits.push(o.id); over ||= ev.overBudget; }
    }
    if (fits.length) out.push({ sitter_id: c.id, fit_occurrence_ids: fits, total_count: occurrences.length, over_budget: over });
  }
  return out;
}
