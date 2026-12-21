// Taken, verzoek aanpassen, spoedoproep, chat en geen contactgegevens in vrije tekst.
import { beforeEach, describe, expect, test } from "vitest";
import { asUser, ID } from "./pg";
import { setup } from "./helpers";
import { zonedToUtc, addDays, todayLocal } from "@/lib/domain/time";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => { ctx = await setup(); });
const noon = () => zonedToUtc(todayLocal(), "12:00");
const kinds = async (uid: string, kind: string) =>
  (await asUser<Row>(ctx.db, ID.marieke, "select * from notification_log where user_id = $1 and kind = $2", [uid, kind])).length;
const matched = async (id: string) =>
  (await asUser<Row>(ctx.db, ID.joost, "select sitter_id from request_matches where request_id = $1", [id])).map((m) => m.sitter_id);

async function newRequest(over: Row = {}) {
  const date = addDays(todayLocal(), 7);
  return ctx.as<string>(ID.joost, "create_request", {
    p_kind: "eenmalig", p_start_date: date, p_series_end_date: null, p_start_time: "19:00", p_end_time: "22:00",
    p_budget: 12, p_allow_over_budget: false, p_children_count: 1, p_children_ages: [4], p_min_age: 12,
    p_note: "", p_is_urgent: false, p_escalate_after: 60, ...over,
  });
}

describe("taken en vrije tekst", () => {
  test("taken worden opgeslagen; onbekende vallen weg; medicijnen = oppas van 18+", async () => {
    const id = await newRequest({ p_tasks: ["eten", "bed", "onzin", "medicijnen"] });
    const r = (await ctx.as<Row>(ID.joost, "get_request", { p_request: id })).request;
    expect(r.tasks).toEqual(["bed", "eten", "medicijnen"]);
    expect(r.min_sitter_age).toBe(18);
  });
  test("geen telefoonnummer of e-mail in notitie of profiel", async () => {
    await expect(newRequest({ p_note: "bel me op 06-12345678" })).rejects.toThrow(/telefoonnummer/);
    await expect(newRequest({ p_note: "mail joost@example.com" })).rejects.toThrow(/e-mailadres/);
    await expect(ctx.as(ID.noor, "save_sitter_profile", { p_tags: [], p_text: "app me: +31 6 1234 5678", p_rate: 10 })).rejects.toThrow(/telefoonnummer/);
    expect(await newRequest({ p_note: "2 kinderen, 4 en 7 jaar, bedtijd 19:30" })).toBeTruthy();
  });
});

describe("verzoek aanpassen", () => {
  test("andere tijd: reacties vervallen, matching opnieuw, oppassers krijgen bericht", async () => {
    const id = await newRequest();
    await ctx.engine.processEvents(noon());
    const before = await matched(id);
    expect(before).toContain(ID.ruben);
    await ctx.as(ID.ruben, "respond", { p_request: id, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.joost, "update_request", { p_request: id, p_start_time: "18:30", p_end_time: "21:30", p_note: "eten om 18:30",
      p_tasks: ["eten"], p_children_count: 1, p_children_ages: [4], p_budget: 12, p_allow_over_budget: false, p_min_age: 12 });
    const g = await ctx.as<Row>(ID.joost, "get_request", { p_request: id });
    expect(g.responses).toEqual([]);
    expect(g.request.start_time).toBe("18:30:00");
    await ctx.engine.processEvents(noon());
    expect(await kinds(ID.ruben, "verzoek_gewijzigd")).toBe(1);
  });
  test("alleen notitie of taken: reacties blijven, wie niet afwees krijgt een seintje", async () => {
    const id = await newRequest();
    await ctx.engine.processEvents(noon());
    await ctx.as(ID.ruben, "respond", { p_request: id, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.joost, "update_request", { p_request: id, p_start_time: "19:00", p_end_time: "22:00", p_note: "hond is lief",
      p_tasks: ["huisdier"], p_children_count: 1, p_children_ages: [4], p_budget: 12, p_allow_over_budget: false, p_min_age: 12 });
    expect((await ctx.as<Row>(ID.joost, "get_request", { p_request: id })).responses.length).toBe(1);
    await ctx.engine.processEvents(noon());
    expect(await kinds(ID.ruben, "verzoek_aangepast")).toBe(1);
  });
  test("niet jouw verzoek: geweigerd", async () => {
    const id = await newRequest();
    await expect(ctx.as(ID.fatima, "update_request", { p_request: id, p_start_time: "19:00", p_end_time: "22:00", p_note: "",
      p_tasks: [], p_children_count: 1, p_children_ages: [], p_budget: 12, p_allow_over_budget: false, p_min_age: 12 })).rejects.toThrow(/Niet jouw/);
  });
});

describe("spoedoproep", () => {
  beforeEach(async () => { await ctx.db.query("update app_settings set bunq_me = 'BaukeTest', fee_eur = 1, boost_eur = 2.5"); });
  test("bereikt ook oppassers buiten hun rooster, één keer, met code voor de beheerder", async () => {
    const id = await newRequest({ p_start_time: "09:00", p_end_time: "11:00" }); // overdag: bijna niemand kan
    await ctx.engine.processEvents(noon());
    const first = await matched(id);
    const offer = await ctx.as<Row>(ID.joost, "boost_offer", { p_request: id });
    expect([offer.available, Number(offer.amount)]).toEqual([true, 2.5]);
    const b = await ctx.as<Row>(ID.joost, "boost_request", { p_request: id });
    expect(b.code).toMatch(/^[0-9]{5}$/);
    await expect(ctx.as(ID.joost, "boost_request", { p_request: id })).rejects.toThrow(/niet meer/);
    await ctx.engine.processEvents(noon());
    const after = await matched(id);
    expect(after.length).toBeGreaterThan(first.length);
    const extra = after.filter((x) => !first.includes(x));
    expect(await kinds(extra[0], "spoedoproep")).toBe(1);
    expect((await ctx.as<Row>(ID.joost, "boost_offer", { p_request: id })).reached).toBe(extra.length);
    const a = await ctx.as<Row>(ID.marieke, "admin_fees");
    expect(a.recent.find((x: Row) => x.kind === "spoed").code).toBe(b.code);
    await ctx.as(ID.marieke, "admin_mark_fee", { p_request: id, p_paid: true, p_kind: "spoed" });
    expect((await ctx.as<Row>(ID.marieke, "admin_fees")).paid).toBe(1);
  });
  test("andermans verzoek of bedrag 0: geen spoedoproep", async () => {
    const id = await newRequest();
    expect(await ctx.as(ID.fatima, "boost_offer", { p_request: id })).toBeNull();
    await ctx.db.query("update app_settings set boost_eur = 0");
    expect(await ctx.as(ID.joost, "boost_offer", { p_request: id })).toBeNull();
  });
});

describe("chat", () => {
  test("pas open na afronden, alleen voor ouder en oppas, en weg na het oppassen", async () => {
    await ctx.db.query("update app_settings set bunq_me = 'BaukeTest', fee_eur = 1");
    const id = await newRequest();
    await ctx.engine.processEvents(noon());
    await ctx.as(ID.ruben, "respond", { p_request: id, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.joost, "choose_sitter", { p_request: id, p_sitter: ID.ruben, p_occurrence_ids: null });
    await ctx.as(ID.ruben, "confirm_bookings", { p_request: id });
    const booking = (await ctx.as<Row[]>(ID.joost, "my_bookings")).find((b) => b.request_id === id)!;
    expect(booking.chat_open).toBe(false);
    await expect(ctx.as(ID.joost, "chat_send", { p_booking: booking.id, p_body: "Hoi!" })).rejects.toThrow(/gesloten/);
    await ctx.as(ID.joost, "fee_request", { p_request: id });
    await ctx.as(ID.joost, "fee_opened", { p_request: id });
    await ctx.as(ID.joost, "chat_send", { p_booking: booking.id, p_body: "Hoi Ruben, tot zaterdag!" });
    await ctx.as(ID.ruben, "chat_send", { p_booking: booking.id, p_body: "Top, ik ben er om 7 uur." });
    const t = await ctx.as<Row>(ID.ruben, "chat_thread", { p_booking: booking.id });
    expect(t.messages.map((m: Row) => [m.from, m.mine])).toEqual([["ouder", false], ["oppas", true]]);
    await expect(ctx.as(ID.fatima, "chat_thread", { p_booking: booking.id })).rejects.toThrow(/niet voor jou/);
    await ctx.engine.processEvents(noon());
    expect(await kinds(ID.ruben, "chat")).toBe(1);
    // Na het oppassen (+12 uur) is alles weg.
    expect((await ctx.db.query<Row>("select count(*)::int n from chat_messages")).rows[0].n).toBe(2);
    await ctx.rpc.asService("svc_cron_work", { p_now: zonedToUtc(addDays(todayLocal(), 9), "12:00").toISOString() });
    expect((await ctx.db.query<Row>("select count(*)::int n from chat_messages")).rows[0].n).toBe(0);
  });
});
