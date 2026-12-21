import { describe, expect, test } from "vitest";
import { planDeliveries, isQuiet, smsAllowed, type RecipientInfo } from "@/lib/domain/notify";
import { zonedToUtc, localParts } from "@/lib/domain/time";

const r = (over: Partial<RecipientInfo> = {}): RecipientInfo => ({
  id: "u", channels: ["push", "email", "sms"], email: "a@b.nl", phone: "+316", is_minor: false, push: [{}], ...over,
});
const all = { email: true, sms: true };
const at = (date: string, time: string) => zonedToUtc(date, time);

describe("tijdzone", () => {
  test("Nederlandse tijd, ook rond zomertijd", () => {
    expect(localParts(at("2027-01-10", "20:15"))).toMatchObject({ date: "2027-01-10", minutes: 20 * 60 + 15 });
    expect(localParts(at("2027-07-10", "07:30"))).toMatchObject({ date: "2027-07-10", minutes: 450 });
  });
});

describe("stille uren", () => {
  test("22:30–07:30 is stil", () => {
    expect(isQuiet(at("2027-01-10", "22:29"))).toBe(false);
    expect(isQuiet(at("2027-01-10", "22:30"))).toBe(true);
    expect(isQuiet(at("2027-01-11", "07:29"))).toBe(true);
    expect(isQuiet(at("2027-01-11", "07:30"))).toBe(false);
  });
  test("niet-spoed in stille uren wacht tot 07:30", () => {
    const [p] = planDeliveries(r(), all, { now: at("2027-01-10", "23:00"), urgent: false, escalateAfterMinutes: null });
    expect(p.at.getTime()).toBe(at("2027-01-11", "07:30").getTime());
  });
  test("spoed gaat wel door stille uren", () => {
    const now = at("2027-01-10", "23:00");
    const [p] = planDeliveries(r(), all, { now, urgent: true, escalateAfterMinutes: null });
    expect(p.at.getTime()).toBe(now.getTime());
  });
  test("nooit naar minderjarigen in stille uren, ook niet bij spoed", () => {
    const [p] = planDeliveries(r({ is_minor: true }), all, { now: at("2027-01-10", "23:00"), urgent: true, escalateAfterMinutes: null });
    expect(p.at.getTime()).toBe(at("2027-01-11", "07:30").getTime());
  });
});

describe("voorkeur en spoedregel", () => {
  test("volgorde van voorkeur, volgende kanaal na N minuten", () => {
    const now = at("2027-01-10", "12:00");
    const plan = planDeliveries(r({ channels: ["email", "push", "sms"] }), all, { now, urgent: false, escalateAfterMinutes: 60 });
    expect(plan.map((p) => p.channel)).toEqual(["email", "push", "sms"]);
    expect(plan.map((p) => (p.at.getTime() - now.getTime()) / 60000)).toEqual([0, 60, 120]);
  });
  test("escalatie die in stille uren valt schuift naar 07:30", () => {
    const plan = planDeliveries(r(), all, { now: at("2027-01-10", "22:00"), urgent: false, escalateAfterMinutes: 60 });
    expect(plan[1].at.getTime()).toBe(at("2027-01-11", "07:30").getTime());
  });
  test("kanalen zonder gegevens vallen weg", () => {
    const plan = planDeliveries(r({ push: [], phone: "" }), all, { now: at("2027-01-10", "12:00"), urgent: false, escalateAfterMinutes: 30 });
    expect(plan.map((p) => p.channel)).toEqual(["email"]);
  });
  test("sms alleen als de beheerder het aanzet", () => {
    const plan = planDeliveries(r({ channels: ["sms", "email"] }), { email: true, sms: false },
      { now: at("2027-01-10", "12:00"), urgent: false, escalateAfterMinutes: 30 });
    expect(plan.map((p) => p.channel)).toEqual(["email"]);
  });
  test("sms-maandlimiet in euro's", () => {
    expect(smsAllowed({ enabled: true, limit: 10, cost: 0.09, spent: 9.9 })).toBe(true);
    expect(smsAllowed({ enabled: true, limit: 10, cost: 0.09, spent: 9.95 })).toBe(false);
    expect(smsAllowed({ enabled: false, limit: 10, cost: 0.09, spent: 0 })).toBe(false);
  });
});
