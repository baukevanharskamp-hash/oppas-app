// Na een bevestigde afspraak: contact meteen zichtbaar, plus een betaalverzoek via bunq.me (op vertrouwen) met een code die de beheerder afvinkt.
import { beforeEach, describe, expect, test } from "vitest";
import { ID } from "./pg";
import { setup } from "./helpers";
import { todayLocal, zonedToUtc } from "@/lib/domain/time";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  ctx = await setup();
  await ctx.db.query("update app_settings set fee_eur = 1, bunq_me = 'BaukeTest'");
});

async function requestWithResponse() {
  const id = "00000000-0000-4000-8000-000000000e03"; // Joost, vr-avond, Noor past
  const noon = zonedToUtc(todayLocal(), "12:00");
  await ctx.engine.processEvents(noon);
  await ctx.as(ID.noor, "respond", { p_request: id, p_answer: "interesse", p_occurrence_ids: null });
  await ctx.engine.processEvents(noon);
  return id;
}

describe("bijdrage na bevestigde afspraak", () => {
  async function confirmed() {
    const id = await requestWithResponse();
    await ctx.as(ID.joost, "choose_sitter", { p_request: id, p_sitter: ID.noor, p_occurrence_ids: null });
    await ctx.as(ID.noor, "confirm_bookings", { p_request: id });
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    return id;
  }
  const booking = async (uid: string, id: string) => (await ctx.as<Row[]>(uid, "my_bookings")).find((b) => b.request_id === id)!;

  test("contact pas na afronden (op bunq.me tikken); melding noemt de bijdrage; code van 5 cijfers", async () => {
    const id = await requestWithResponse();
    expect(await ctx.as(ID.joost, "fee_request", { p_request: id })).toBeNull(); // nog geen afspraak: niets over betalen
    await ctx.as(ID.joost, "choose_sitter", { p_request: id, p_sitter: ID.noor, p_occurrence_ids: null });
    await ctx.as(ID.noor, "confirm_bookings", { p_request: id });
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    expect((await booking(ID.joost, id)).sitter.phone ?? null).toBeNull();
    expect((await booking(ID.noor, id)).parent.house_number ?? null).toBeNull();
    expect((await booking(ID.joost, id)).unlocked).toBe(false);
    const n = await ctx.db.query<Row>("select body from notification_log where user_id = $1 and kind = 'bevestigd'", [ID.joost]);
    expect(n.rows[0].body).toMatch(/bijdrage van €1,00 voor de app/);

    const f = await ctx.as<Row>(ID.joost, "fee_request", { p_request: id });
    expect(f.code).toMatch(/^[0-9]{5}$/);
    expect([Number(f.amount), f.bunq_me, f.first_name, f.opened, f.paid]).toEqual([1, "BaukeTest", "Joost", false, false]);
    expect((await ctx.as<Row>(ID.joost, "fee_request", { p_request: id })).code).toBe(f.code); // zelfde code bij opnieuw openen
    expect(await ctx.as(ID.noor, "fee_request", { p_request: id })).toBeNull(); // oppas krijgt geen verzoek
    await ctx.as(ID.noor, "fee_opened", { p_request: id }); // de oppas kan het niet voor de ouder doen
    expect((await booking(ID.noor, id)).parent.house_number ?? null).toBeNull();
    await ctx.as(ID.joost, "fee_opened", { p_request: id });
    expect((await ctx.as<Row>(ID.joost, "fee_request", { p_request: id })).opened).toBe(true);
    expect((await booking(ID.joost, id)).sitter.phone).toBeTruthy();
    expect((await booking(ID.noor, id)).parent.house_number).toBeTruthy();
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    const s = await ctx.db.query<Row>("select 1 from notification_log where user_id = $1 and kind = 'contact_open'", [ID.noor]);
    expect(s.rows.length).toBeGreaterThan(0);
  });

  test("beheerder zoekt de code op en vinkt af; anderen kunnen dat niet; eigen afspraken van de beheerder gratis", async () => {
    const id = await confirmed();
    const f = await ctx.as<Row>(ID.joost, "fee_request", { p_request: id });
    await expect(ctx.as(ID.joost, "admin_mark_fee", { p_request: id, p_paid: true })).rejects.toThrow();
    let a = await ctx.as<Row>(ID.marieke, "admin_fees");
    expect([a.sent, a.paid]).toEqual([1, 0]);
    expect(a.recent[0]).toMatchObject({ code: f.code, first_name: "Joost" });
    await ctx.as(ID.marieke, "admin_mark_fee", { p_request: id, p_paid: true });
    a = await ctx.as<Row>(ID.marieke, "admin_fees");
    expect([a.paid, Number(a.amount)]).toEqual([1, 1]);
    expect((await ctx.as<Row>(ID.joost, "fee_request", { p_request: id })).paid).toBe(true);
    await ctx.db.query("update profiles set is_admin = true where id = $1", [ID.joost]);
    await ctx.db.query("delete from fee_requests");
    expect(await ctx.as(ID.joost, "fee_request", { p_request: id })).toBeNull();
  });

  test("prijs 0 of geen bunq.me-naam: geen verzoek en geen bijdrage in de melding", async () => {
    await ctx.as(ID.marieke, "admin_set_fee", { p_price: 0, p_bunq_me: "https://bunq.me/BaukeTest" });
    expect((await ctx.as<Row>(ID.marieke, "admin_fees")).settings.bunq_me).toBe("BaukeTest");
    const id = await confirmed();
    expect(await ctx.as(ID.joost, "fee_request", { p_request: id })).toBeNull();
    const n = await ctx.db.query<Row>("select body from notification_log where user_id = $1 and kind = 'bevestigd'", [ID.joost]);
    expect(n.rows[0].body).not.toMatch(/bijdrage/);
  });
});

describe("doneren", () => {
  test("vrijwillige bijdrage pas na 3 geslaagde beurten, en maar één keer", async () => {
    await ctx.db.query("update profiles set is_admin = (id = $1)", [ID.joost]);
    expect((await ctx.as<Row>(ID.marieke, "my_fees")).donation_due).toBe(false);
    await ctx.db.query(`insert into request_occurrences(request_id, date, status)
      select r.id, current_date - g, 'ingevuld' from requests r, generate_series(20, 21) g
      where r.parent_id = $1 limit 2`, [ID.marieke]);
    await ctx.db.query(`insert into bookings(request_id, occurrence_id, parent_id, sitter_id, status, confirmed_at)
      select o.request_id, o.id, $1, $2, 'afgerond', now() - interval '25 days' from request_occurrences o
      where o.date < current_date - 19 and o.request_id in (select id from requests where parent_id = $1)`, [ID.marieke, ID.noor]);
    const f = await ctx.as<Row>(ID.marieke, "my_fees");
    expect(f.donation_due).toBe(true);
    expect(f.code).toMatch(/^OPPAS-[0-9A-F]{5}$/);
    await ctx.as(ID.marieke, "donation_seen");
    expect((await ctx.as<Row>(ID.marieke, "my_fees")).donation_due).toBe(false);
  });
});
