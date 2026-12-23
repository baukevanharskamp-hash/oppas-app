// Eerst de vaste oppassers, oppasbriefje, "vaker gevraagd", vrije momenten en tariefhulp.
import { beforeEach, describe, expect, test } from "vitest";
import { asUser, ID } from "./pg";
import { setup } from "./helpers";
import { evaluateOccurrence, type Candidate } from "@/lib/domain/matching";
import { holdUntil } from "@/lib/domain/notify";
import { adviseRate, usualRate } from "@/lib/domain/rates";
import { addDays, todayLocal, zonedToUtc } from "@/lib/domain/time";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => { ctx = await setup(); });

const noon = zonedToUtc(todayLocal(), "12:00");
const later = (min: number) => new Date(noon.getTime() + min * 60000);

const newRequest = (over: Row = {}, parent = ID.joost) => ctx.as<string>(parent, "create_request", {
  p_kind: "eenmalig", p_start_date: addDays(todayLocal(), 9), p_series_end_date: null, p_start_time: "19:00", p_end_time: "20:00",
  p_budget: 20, p_allow_over_budget: true, p_children_count: 1, p_children_ages: [4], p_min_age: 12,
  p_note: "", p_is_urgent: false, p_escalate_after: 60, ...over,
});

/** Een afspraak in het verleden, of (met een ander aantal dagen) een bevestigde afspraak straks. */
async function booking(parent: string, sitter: string, days = -30, status = "afgerond") {
  const r = await ctx.db.query<{ id: string }>(`
    with r as (insert into requests(parent_id, household_id, kind, start_date, start_time, end_time, children_count, status)
        select $1, household_id, 'eenmalig', $3::date, '10:00', '12:00', 1, 'ingevuld' from profiles where id = $1 returning id),
      o as (insert into request_occurrences(request_id, date, status) select id, $3::date, 'ingevuld' from r returning id, request_id)
    insert into bookings(request_id, occurrence_id, parent_id, sitter_id, status) select request_id, id, $1, $2, $4 from o returning id`,
  [parent, sitter, addDays(todayLocal(), days), status]);
  return r.rows[0].id;
}
const matched = async (id: string) =>
  (await ctx.db.query<Row>("select sitter_id from request_matches where request_id = $1", [id])).rows.map((m) => m.sitter_id as string);
const held = async (id: string) => (await ctx.db.query<Row>("select regulars_until from requests where id = $1", [id])).rows[0].regulars_until;
const cronRuns = () => ctx.db.exec("update app_settings set cron_last_at = now() where true");
/** Iedereen kan altijd, zodat alleen de volgorde van vragen telt. */
const everyoneFree = () => ctx.db.exec(`delete from availability_exceptions; delete from availability_rules;
  insert into availability_rules(user_id, weekday, start_time, end_time, kind)
  select id, d, '08:00', '23:00', 'beschikbaar' from profiles, generate_series(1, 7) d where is_sitter`);

describe("eerst de vaste oppassers", () => {
  beforeEach(async () => { await ctx.db.exec("delete from bookings"); await everyoneFree(); await booking(ID.joost, ID.ruben); await cronRuns(); });

  test("eerst alleen de vaste oppas, na de wachttijd vanzelf de rest", async () => {
    const id = await newRequest({ p_first_minutes: 180 });
    await ctx.engine.processEvents(noon);
    expect(await matched(id)).toEqual([ID.ruben]);
    expect((await ctx.as<Row>(ID.joost, "get_request", { p_request: id })).first_asked).toEqual(["Ruben"]);
    await ctx.engine.tick(later(170));
    expect(await matched(id)).toEqual([ID.ruben]);
    await ctx.engine.tick(later(181));
    expect(await matched(id)).toContain(ID.ingrid);
    expect(await held(id)).toBeNull();
    const n = await ctx.db.query<Row>("select user_id, count(distinct dedupe_key) c from notification_log where request_id = $1 and kind = 'nieuw_verzoek' and user_id = $2 group by 1", [id, ID.ruben]);
    expect(Number(n.rows[0].c)).toBe(1); // de vaste oppas krijgt geen tweede bericht
  });
  test("zegt de vaste oppas nee, dan meteen de rest", async () => {
    const id = await newRequest({ p_first_minutes: 1440 });
    await ctx.engine.processEvents(noon);
    await ctx.as(ID.ruben, "respond", { p_request: id, p_answer: "afgewezen", p_occurrence_ids: null });
    await ctx.engine.processEvents(later(5));
    expect(await matched(id)).toContain(ID.ingrid);
  });
  test("kan de vaste oppas, dan blijft het verzoek bij die oppas, ook na de wachttijd", async () => {
    const id = await newRequest({ p_first_minutes: 60 });
    await ctx.engine.processEvents(noon);
    await ctx.as(ID.ruben, "respond", { p_request: id, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.engine.tick(later(300));
    expect(await matched(id)).toEqual([ID.ruben]);
  });
  test("de ouder kan niet langer wachten; een ander kan dat niet voor de ouder doen", async () => {
    const id = await newRequest({ p_first_minutes: 1440 });
    await ctx.engine.processEvents(noon);
    await ctx.as(ID.ruben, "open_to_all", { p_request: id });
    await ctx.engine.processEvents(later(1));
    expect(await matched(id)).toEqual([ID.ruben]);
    await ctx.as(ID.joost, "open_to_all", { p_request: id });
    await ctx.engine.processEvents(later(2));
    expect(await matched(id)).toContain(ID.ingrid);
  });
  test("zonder keuze, zonder vaste oppas of zonder automatische ronde: meteen iedereen", async () => {
    const zonder = await newRequest();
    await ctx.engine.processEvents(noon);
    expect((await ctx.db.query<Row>("select regulars_minutes from requests where id = $1", [zonder])).rows[0].regulars_minutes).toBeNull();
    expect(await matched(zonder)).toContain(ID.ingrid);

    await ctx.db.exec("update app_settings set cron_last_at = now() - interval '2 hours' where true");
    const geenRonde = await newRequest({ p_first_minutes: 60 });
    await ctx.engine.processEvents(noon);
    expect(await matched(geenRonde)).toContain(ID.ingrid);
    expect(await held(geenRonde)).toBeNull();

    await cronRuns();
    await ctx.db.exec("delete from bookings");
    const geenVaste = await newRequest({ p_first_minutes: 60 });
    await ctx.engine.processEvents(noon);
    expect(await matched(geenVaste)).toContain(ID.ingrid);
  });
  test("één aangetikte oppas gaat eerst; 'liever niet' telt niet als vast", async () => {
    const id = await newRequest({ p_first_minutes: 60, p_first_sitter: ID.ingrid });
    await ctx.engine.processEvents(noon);
    expect(await matched(id)).toEqual([ID.ingrid]);
    expect((await ctx.as<Row[]>(ID.joost, "my_regulars")).map((r) => r.id)).toEqual([ID.ruben]);
    const b = await booking(ID.joost, ID.ruben, -10);
    await ctx.db.query("insert into private_feedback(booking_id, parent_id, sitter_id, would_ask_again) values ($1, $2, $3, false)", [b, ID.joost, ID.ruben]);
    expect(await ctx.as<Row[]>(ID.joost, "my_regulars")).toEqual([]);
  });
  test("wachttijd slaat de nacht over en is hooguit de helft van de resterende tijd", () => {
    const at = (h: string, d = "2027-01-04") => zonedToUtc(d, h);
    expect(holdUntil(at("12:00"), 60, at("19:00", "2027-01-09"), false)).toEqual(at("13:00"));
    expect(holdUntil(at("22:00"), 60, at("19:00", "2027-01-09"), false).getTime()).toBeGreaterThanOrEqual(at("07:30", "2027-01-05").getTime());
    expect(holdUntil(at("12:00"), 180, at("14:00"), false)).toEqual(at("13:00"));
  });
});

describe("oppasbriefje", () => {
  const note = { bedtime: "19:30", food: "", house: "wifi: test", emergency: "oma", doctor: "", health: "", other: "" };
  const save = (n: Row = note, ok = false, who = ID.joost) => ctx.as(who, "save_sitter_note", { p_note: n, p_health_ok: ok });

  test("alleen de oppas van een bevestigde afspraak leest het, niet de beheerder of anderen", async () => {
    await save();
    const b = await booking(ID.joost, ID.ruben, 2, "bevestigd");
    expect((await ctx.as<Row>(ID.ruben, "read_sitter_note", { p_booking: b })).house).toBe("wifi: test");
    for (const uid of [ID.marieke, ID.ingrid, ID.fatima]) {
      expect(await ctx.as(uid, "read_sitter_note", { p_booking: b })).toBeNull();
      expect((await asUser(ctx.db, uid, "select 1 from sitter_notes n join profiles p on p.household_id = n.household_id where p.id = $1", [ID.joost])).length).toBe(0);
    }
    expect((await asUser(ctx.db, ID.ruben, "select 1 from sitter_notes")).length).toBe(0);
    const oud = await booking(ID.joost, ID.ruben, -2, "afgerond");
    expect(await ctx.as(ID.ruben, "read_sitter_note", { p_booking: oud })).toBeNull(); // meer dan 12 uur geleden
    const voorstel = await booking(ID.joost, ID.ingrid, 3, "voorgesteld");
    expect(await ctx.as(ID.ingrid, "read_sitter_note", { p_booking: voorstel })).toBeNull();
  });
  test("pas te lezen als de ouder de afspraak heeft afgerond", async () => {
    await save();
    await ctx.db.exec("update app_settings set fee_eur = 1, bunq_me = 'Test' where true");
    const id = await newRequest();
    await ctx.engine.processEvents(noon);
    await ctx.as(ID.ruben, "respond", { p_request: id, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.joost, "choose_sitter", { p_request: id, p_sitter: ID.ruben, p_occurrence_ids: null });
    await ctx.as(ID.ruben, "confirm_bookings", { p_request: id });
    const mine = async () => (await ctx.as<Row[]>(ID.ruben, "my_bookings")).find((x) => x.request_id === id)!;
    const b = await mine();
    expect(b.has_note).toBe(false);
    expect(await ctx.as(ID.ruben, "read_sitter_note", { p_booking: b.id })).toBeNull();
    await ctx.as(ID.joost, "fee_request", { p_request: id });
    await ctx.as(ID.joost, "fee_opened", { p_request: id });
    expect((await mine()).has_note).toBe(true);
  });
  test("gezondheid alleen met toestemming en na een jaar weg; leeg briefje verdwijnt; oppas kan niets opslaan", async () => {
    await expect(save({ ...note, health: "notenallergie" })).rejects.toThrow(/gezondheidsinformatie/);
    await save({ ...note, health: "notenallergie" }, true);
    await ctx.engine.tick(noon);
    expect((await ctx.as<Row>(ID.joost, "my_sitter_note")).health).toBe("notenallergie");
    await ctx.engine.tick(new Date(noon.getTime() + 367 * 86400000));
    expect(await ctx.as<Row>(ID.joost, "my_sitter_note")).toMatchObject({ health: "", bedtime: "19:30" });
    await save({});
    expect(await ctx.as(ID.joost, "my_sitter_note")).toBeNull();
    await expect(save(note, false, ID.ruben)).rejects.toThrow(/Alleen ouders/);
  });
  test("staat in de gegevensexport en gaat weg met het account", async () => {
    await save();
    expect(JSON.stringify(await ctx.as(ID.joost, "export_my_data"))).toContain("wifi: test");
    await ctx.as(ID.joost, "delete_my_account");
    expect((await ctx.db.query("select 1 from sitter_notes where house = 'wifi: test'")).rows.length).toBe(0);
  });
});

test("vaker gevraagd: pas vanaf drie gezinnen, en uit te zetten", async () => {
  await ctx.db.exec("delete from bookings");
  const shown = async () => (await ctx.db.query<Row>("select repeat_families($1) n", [ID.ruben])).rows[0].n;
  for (const p of [ID.joost, ID.marieke]) { await booking(p, ID.ruben, -40); await booking(p, ID.ruben, -20); }
  await booking(ID.fatima, ID.ruben, -20);
  expect(await ctx.as(ID.ruben, "my_repeat_count")).toBe(2);
  expect(await shown()).toBeNull();
  await booking(ID.fatima, ID.ruben, -10);
  expect(await shown()).toBe(3);
  await ctx.as(ID.ruben, "set_show_repeat", { p_show: false });
  expect(await shown()).toBeNull();
});

describe("vrije momenten", () => {
  const day = addDays(todayLocal(), 12);
  const add = (uid: string, start = "19:00", end = "22:00", d = day) => ctx.as(uid, "add_offer", { p_date: d, p_start: start, p_end: end });
  const seen = async (uid: string) => (await ctx.as<Row[]>(uid, "open_offers")).filter((o) => o.date === day);

  test("ouders zien het, oppassers niet; het gaat voor het weekrooster; weghalen kan", async () => {
    await ctx.db.query("delete from availability_rules where user_id = $1", [ID.ruben]);
    await add(ID.ruben);
    expect((await seen(ID.joost)).map((o) => o.sitter.first_name)).toEqual(["Ruben"]);
    expect(await seen(ID.ingrid)).toEqual([]);
    const id = await newRequest({ p_start_date: day });
    await ctx.engine.processEvents(noon);
    expect(await matched(id)).toContain(ID.ruben);
    const [mine] = (await ctx.as<Row[]>(ID.ruben, "my_offers")).filter((o) => o.date === day);
    await ctx.as(ID.noor, "delete_offer", { p_id: mine.id });
    expect((await seen(ID.joost)).length).toBe(1);
    await ctx.as(ID.ruben, "delete_offer", { p_id: mine.id });
    expect(await seen(ID.joost)).toEqual([]);
  });
  test("onder de 16 tot 22:00 of de vroegere tijd van de ouder; de ouder krijgt bericht", async () => {
    const parentMax = (t: string) => ctx.db.query("update guardian_links set max_end_weekday = $2, max_end_weekend = $2 where minor_id = $1", [ID.lotte, t]);
    await parentMax("23:30"); // Lotte is 15
    await expect(add(ID.lotte, "19:00", "22:30")).rejects.toThrow(/tot 22:00/);
    await expect(add(ID.lotte, "19:00", "00:30")).rejects.toThrow(/tot 22:00/);
    await parentMax("00:30");
    await expect(add(ID.lotte, "19:00", "23:00")).rejects.toThrow(/tot 22:00/);
    await add(ID.lotte, "19:00", "22:00");
    await parentMax("21:00");
    await expect(add(ID.lotte, "19:00", "22:00")).rejects.toThrow(/tot 21:00/);
    await ctx.db.query("update user_birthdate set birthdate = current_date - interval '16 years 2 months' where user_id = $1", [ID.lotte]);
    await add(ID.lotte, "19:00", "23:30"); // vanaf 16 bepaalt de oppas zelf
    await ctx.engine.processEvents(noon);
    const g = await ctx.db.query<Row>("select guardian_id from guardian_links where minor_id = $1", [ID.lotte]);
    const n = await ctx.db.query<Row>("select user_id from notification_log where dedupe_key like 'vrij_moment:%'");
    expect(n.rows.map((r) => r.user_id)).toContain(g.rows[0].guardian_id);
  });
  test("niet in het verleden, niet te ver vooruit en alleen door oppassers", async () => {
    await expect(add(ID.ruben, "19:00", "22:00", addDays(todayLocal(), -1))).rejects.toThrow(/al begonnen/);
    await expect(add(ID.ruben, "19:00", "22:00", addDays(todayLocal(), 40))).rejects.toThrow(/vier weken/);
    await expect(add(ID.joost)).rejects.toThrow(/Alleen oppassers/);
  });
  test("gaat niet voor een boeking of leeftijdsgrens", () => {
    const c: Candidate = {
      id: "s", household_id: "a", birthdate: "2000-01-01", hourly_rate: 8, guardian_approved: false, max_end_weekday: null, max_end_weekend: null,
      rules: [], exceptions: [], bookings: [], offers: [{ date: "2027-01-04", start_time: "18:00", end_time: "00:30" }],
    };
    const r = { id: "r", household_id: "b", start_time: "19:00", end_time: "23:30", budget_per_hour: 10, allow_over_budget: false, min_sitter_age: 12 };
    const ok = (x: Candidate, y = r) => evaluateOccurrence(x, y, { id: "o", date: "2027-01-04" }).ok;
    expect(ok(c)).toBe(true);
    expect(ok(c, { ...r, end_time: "01:00" })).toBe(false);
    expect(ok({ ...c, bookings: [{ date: "2027-01-04", start_time: "20:00", end_time: "21:00" }] })).toBe(false);
    expect(ok({ ...c, birthdate: "2012-01-01", guardian_approved: true, max_end_weekday: "21:00", max_end_weekend: "21:00" })).toBe(false);
  });
});

test("tariefhulp loopt op met de leeftijd", () => {
  expect(usualRate(13)).toEqual({ low: 3.5, high: 5 });
  expect(usualRate(16)).toEqual({ low: 5.5, high: 6 });
  expect(usualRate(45)).toEqual({ low: 9, high: 13 });
});

test("tariefhulp telt kinderen en taken mee, en slapen verlaagt", () => {
  const r = (kids: number, tasks: string[] = [], age = 18) => { const { low, high } = adviseRate(age, kids, tasks); return [low, high]; };
  expect(r(1)).toEqual([6.5, 7]);
  expect(r(1, ["voorlezen", "spelen"])).toEqual([6.5, 7]); // hoort er gewoon bij
  expect(r(1, ["slapen"])).toEqual([6.5, 6.5]);
  expect(r(3)).toEqual([8.5, 9]);
  expect(r(3, ["slapen"])).toEqual([7.5, 7.5]);
  expect(r(3, ["eten", "luier", "bad", "bed"])).toEqual([9.5, 10]);
  expect(r(9)).toEqual(r(4));
});

test("'kinderen slapen al' wordt bij het verzoek bewaard", async () => {
  const id = await newRequest({ p_tasks: ["slapen", "onzin"] });
  expect((await ctx.as<Row>(ID.joost, "get_request", { p_request: id })).request.tasks).toEqual(["slapen"]);
});
