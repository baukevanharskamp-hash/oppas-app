import { describe, expect, test } from "vitest";
import {
  evaluateOccurrence, matchRequest, endsWithinLimit, ageOn,
  type Candidate, type MatchRequest,
} from "@/lib/domain/matching";

// 2027-01-04 is een maandag, 2027-01-08 een vrijdag.
const MA = "2027-01-04", DI = "2027-01-05", DO = "2027-01-07", VR = "2027-01-08";

const sitter = (over: Partial<Candidate> = {}): Candidate => ({
  id: "s1", household_id: "h-sitter", birthdate: "2000-01-01", hourly_rate: 8,
  guardian_approved: false, max_end_weekday: null, max_end_weekend: null,
  rules: [1, 2, 3, 4, 5, 6, 7].map((wd) => ({ weekday: wd, start_time: "17:00", end_time: "23:30", kind: "beschikbaar" as const })),
  exceptions: [], bookings: [], ...over,
});

const req = (over: Partial<MatchRequest> = {}): MatchRequest => ({
  id: "r1", household_id: "h-parent", start_time: "19:00", end_time: "22:00",
  budget_per_hour: 10, allow_over_budget: false, min_sitter_age: 12, ...over,
});

const ev = (c: Candidate, r: MatchRequest, date = MA) => evaluateOccurrence(c, r, { id: "o", date });

describe("beschikbaarheid", () => {
  test("tijdvak helemaal binnen beschikbaarheid past", () => {
    expect(ev(sitter(), req()).ok).toBe(true);
  });
  test("tijdvak dat buiten de beschikbaarheid uitloopt past niet", () => {
    const r = ev(sitter(), req({ start_time: "16:00", end_time: "20:00" }));
    expect(r.ok).toBe(false);
    expect(r.reasons).toContain("niet beschikbaar op dit tijdstip");
  });
  test("geen regel op die weekdag = niet beschikbaar", () => {
    const c = sitter({ rules: [{ weekday: 2, start_time: "17:00", end_time: "23:00", kind: "beschikbaar" }] });
    expect(ev(c, req(), MA).ok).toBe(false);
    expect(ev(c, req(), DI).ok).toBe(true);
  });
  test("twee aansluitende blokken tellen samen", () => {
    const c = sitter({ rules: [
      { weekday: 1, start_time: "17:00", end_time: "20:00", kind: "beschikbaar" },
      { weekday: 1, start_time: "20:00", end_time: "23:00", kind: "beschikbaar" },
    ] });
    expect(ev(c, req(), MA).ok).toBe(true);
  });
  test("over middernacht: beschikbaar 20:00–02:00 dekt 21:00–01:00", () => {
    const c = sitter({ rules: [{ weekday: 5, start_time: "20:00", end_time: "02:00", kind: "beschikbaar" }] });
    expect(ev(c, req({ start_time: "21:00", end_time: "01:00" }), VR).ok).toBe(true);
    expect(ev(c, req({ start_time: "21:00", end_time: "03:00" }), VR).ok).toBe(false);
  });
  test("vaste niet-beschikbaar-regel (donderdagavond werken) blokkeert", () => {
    const c = sitter({ rules: [...sitter().rules, { weekday: 4, start_time: "18:00", end_time: "22:00", kind: "niet_beschikbaar" }] });
    const r = ev(c, req(), DO);
    expect(r.ok).toBe(false);
    expect(r.reasons).toContain("vast niet-moment");
    expect(ev(c, req(), DI).ok).toBe(true);
  });
});

describe("uitzonderingen en boekingen", () => {
  test("vakantie die de datum overlapt blokkeert", () => {
    const c = sitter({ exceptions: [{ start_date: "2027-01-02", end_date: "2027-01-04" }] });
    expect(ev(c, req(), MA).reasons).toContain("afwezig (vakantie of uitzondering)");
    expect(ev(c, req(), DI).ok).toBe(true);
  });
  test("vakantie die begint op de dag na een nachtoppas blokkeert ook (na middernacht)", () => {
    const c = sitter({
      rules: [{ weekday: 1, start_time: "20:00", end_time: "02:00", kind: "beschikbaar" }],
      exceptions: [{ start_date: DI, end_date: DI }],
    });
    expect(ev(c, req({ start_time: "21:00", end_time: "01:00" }), MA).ok).toBe(false);
  });
  test("bevestigde boeking op hetzelfde moment blokkeert, aansluitend niet", () => {
    const busy = sitter({ bookings: [{ date: MA, start_time: "18:00", end_time: "20:00" }] });
    expect(ev(busy, req(), MA).reasons).toContain("al een afspraak");
    const before = sitter({ bookings: [{ date: MA, start_time: "17:00", end_time: "19:00" }] });
    expect(ev(before, req(), MA).ok).toBe(true);
  });
});

describe("budget", () => {
  test("tarief boven budget past niet", () => {
    expect(ev(sitter({ hourly_rate: 12 }), req({ budget_per_hour: 10 })).reasons).toContain("tarief boven budget");
  });
  test("tarief gelijk aan budget past", () => {
    expect(ev(sitter({ hourly_rate: 10 }), req({ budget_per_hour: 10 })).ok).toBe(true);
  });
  test("boven budget toegestaan: past, met vlag", () => {
    const r = ev(sitter({ hourly_rate: 12 }), req({ budget_per_hour: 10, allow_over_budget: true }));
    expect(r).toMatchObject({ ok: true, overBudget: true });
  });
  test("geen budget opgegeven: elk tarief past", () => {
    expect(ev(sitter({ hourly_rate: 20 }), req({ budget_per_hour: null })).ok).toBe(true);
  });
});

describe("leeftijd en tieners", () => {
  const ZA = "2027-01-09", MIDDAG = { start_time: "17:00", end_time: "19:00" };
  const teen = (over: Partial<Candidate> = {}) => sitter({
    birthdate: "2011-06-01", guardian_approved: true, max_end_weekday: "21:00", max_end_weekend: "23:00", ...over,
  });
  test("minimale leeftijd", () => {
    expect(ageOn("2011-06-01", MA)).toBe(15);
    expect(ev(teen(), req({ min_sitter_age: 16, ...MIDDAG })).reasons).toContain("te jong voor dit verzoek");
    expect(ev(teen(), req({ min_sitter_age: 15, ...MIDDAG })).ok).toBe(true);
  });
  test("vanaf 13 jaar, ook als een ouder 12 invult", () => {
    expect(ev(teen({ birthdate: "2014-01-04" }), req({ min_sitter_age: 12, ...MIDDAG })).ok).toBe(true);
    expect(ev(teen({ birthdate: "2014-01-05" }), req({ min_sitter_age: 12, ...MIDDAG })).reasons).toContain("te jong voor dit verzoek");
  });
  test("verjaardag telt op de dag zelf", () => {
    expect(ageOn("2011-01-04", MA)).toBe(16);
    expect(ageOn("2011-01-05", MA)).toBe(15);
  });
  test("onder de 16: 22:00 is een advies, de gezinstijd mag later zijn", () => {
    expect(ev(teen({ max_end_weekday: "23:00" }), req({ end_time: "23:00" }), MA).ok).toBe(true);
    expect(ev(teen({ max_end_weekend: "00:30" }), req({ end_time: "00:30" }), ZA).ok).toBe(false); // buiten het rooster (tot 23:30)
  });
  test("onder de 16: een langer verzoek past als het tot de gezinstijd kan", () => {
    const rooster = [1, 5].map((weekday) => ({ weekday, start_time: "17:00", end_time: "21:00", kind: "beschikbaar" as const }));
    expect(ev(teen({ rules: rooster }), req({ end_time: "23:30" }), MA).ok).toBe(true);
    expect(ev(teen({ rules: rooster, max_end_weekday: "21:30" }), req({ end_time: "23:30" }), MA).reasons).toContain("niet beschikbaar op dit tijdstip");
  });
  test("onder de 16: er moet minstens een uur overblijven", () => {
    expect(ev(teen(), req({ start_time: "20:00", end_time: "23:00" }), MA).ok).toBe(true);
    expect(ev(teen(), req({ start_time: "20:15", end_time: "23:00" }), MA).reasons).toContain("begint te laat voor de gezinstijd");
    expect(ev(teen(), req({ start_time: "22:00", end_time: "23:00" }), MA).ok).toBe(false);
  });
  test("tiener zonder goedkeuring van ouder krijgt niets", () => {
    expect(ev(teen({ guardian_approved: false }), req({ end_time: "21:00" })).reasons).toContain("wacht op goedkeuring ouder");
  });
  test("eindtijd-grens over middernacht", () => {
    expect(endsWithinLimit("20:00", "00:30", "01:00")).toBe(true);
    expect(endsWithinLimit("20:00", "00:30", "23:30")).toBe(false);
    expect(endsWithinLimit("19:00", "23:00", "23:00")).toBe(true);
  });
  test("16 of 17 zonder gekoppelde ouder: geen goedkeuring of eindtijd nodig", () => {
    const zestien = teen({ birthdate: "2009-06-01", guardian_approved: false, max_end_weekday: null, max_end_weekend: null } as Partial<Candidate>);
    expect(ev(zestien, req({ end_time: "23:30" }), MA).ok).toBe(true);
  });
  test("16 of 17 met gekoppelde ouder: bepaalt zelf de eindtijd", () => {
    expect(ev(teen({ birthdate: "2009-06-01" }), req({ end_time: "23:30" }), MA).ok).toBe(true);
  });
  test("volwassene heeft geen eindtijd-grens", () => {
    expect(ev(sitter(), req({ end_time: "23:30" })).ok).toBe(true);
  });
  test("eigen huishouden wordt nooit gematcht", () => {
    expect(ev(sitter({ household_id: "h-parent" }), req()).ok).toBe(false);
  });
});

describe("wekelijks verzoek", () => {
  test("telt op hoeveel datums de oppas kan", () => {
    const occ = [0, 7, 14, 21].map((n, i) => ({ id: `o${i}`, date: new Date(Date.UTC(2027, 0, 4 + n)).toISOString().slice(0, 10) }));
    const c = sitter({ exceptions: [{ start_date: "2027-01-11", end_date: "2027-01-18" }] });
    const [m] = matchRequest(req(), occ, [c]);
    expect(m).toMatchObject({ sitter_id: "s1", total_count: 4, fit_occurrence_ids: ["o0", "o3"] });
  });
  test("oppas die op geen enkele datum kan krijgt geen melding", () => {
    expect(matchRequest(req(), [{ id: "o", date: MA }], [sitter({ hourly_rate: 50 })])).toEqual([]);
  });
});
