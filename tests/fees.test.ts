// Wie kan oppassen zie je pas na een kleine betaling per oppasvraag; doneren kan altijd, de app vraagt het één keer.
import { beforeEach, describe, expect, test } from "vitest";
import { ID } from "./pg";
import { setup } from "./helpers";
import { todayLocal, zonedToUtc } from "@/lib/domain/time";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  ctx = await setup();
  await ctx.db.query("update app_settings set unlock_price_eur = 1, unlock_bundle = 3, unlock_bundle_after = 3, demo = false");
});

async function requestWithResponse() {
  const id = "00000000-0000-4000-8000-000000000e03"; // Joost, vr-avond, Noor past
  const noon = zonedToUtc(todayLocal(), "12:00");
  await ctx.engine.processEvents(noon);
  await ctx.as(ID.noor, "respond", { p_request: id, p_answer: "interesse", p_occurrence_ids: null });
  await ctx.engine.processEvents(noon);
  return id;
}

describe("contact na bevestigen en betalen", () => {
  async function confirmed() {
    const id = await requestWithResponse();
    await ctx.as(ID.joost, "choose_sitter", { p_request: id, p_sitter: ID.noor, p_occurrence_ids: null }); // kiezen is gratis
    await ctx.as(ID.noor, "confirm_bookings", { p_request: id });
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    return id;
  }
  const booking = async (uid: string, id: string) => (await ctx.as<Row[]>(uid, "my_bookings")).find((b) => b.request_id === id)!;

  test("bevestigd maar niet betaald: geen contact; na betalen wel, ook voor de oppas", async () => {
    const id = await confirmed();
    let b = await booking(ID.joost, id);
    expect(b.status).toBe("bevestigd");
    expect(b.unlocked).toBe(false);
    expect(b.sitter.phone ?? null).toBeNull();
    expect((await booking(ID.noor, id)).parent.house_number ?? null).toBeNull();
    const n = await ctx.db.query<Row>("select body from notification_log where user_id = $1 and kind = 'bevestigd'", [ID.joost]);
    expect(n.rows[0].body).toMatch(/winstoogmerk/);

    const offer = await ctx.as<Row>(ID.joost, "my_unlock_offer");
    expect([Number(offer.amount), offer.credits]).toEqual([1, 1]);
    expect(await ctx.as(ID.joost, "unlock_request", { p_request: id })).toBe(false); // geen tegoed
    await ctx.rpc.asService("svc_create_payment", { p_id: "tr_1", p_user: ID.joost, p_request: id, p_amount: 1, p_credits: 1 });
    expect(await ctx.rpc.asService("svc_payment_status", { p_id: "tr_1", p_status: "paid" })).toBe(true);
    expect(await ctx.rpc.asService("svc_payment_status", { p_id: "tr_1", p_status: "paid" })).toBe(true); // dubbel melden
    b = await booking(ID.joost, id);
    expect(b.unlocked).toBe(true);
    expect(b.sitter.phone).toBeTruthy();
    expect((await booking(ID.noor, id)).parent.house_number).toBeTruthy();
    expect((await ctx.as<Row>(ID.joost, "my_unlock_offer")).balance).toBe(0);
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    const s = await ctx.db.query<Row>("select 1 from notification_log where user_id = $1 and kind = 'contact_open'", [ID.noor]);
    expect(s.rows.length).toBe(1);
  });

  test("eerste 3 keer per stuk, daarna een bundel van 3; tegoed gebruiken kan pas na bevestiging", async () => {
    for (let i = 1; i <= 3; i++) {
      const o = await ctx.as<Row>(ID.joost, "my_unlock_offer");
      expect(o.credits).toBe(1);
      await ctx.rpc.asService("svc_create_payment", { p_id: `tr_${i}`, p_user: ID.joost, p_request: null, p_amount: 1, p_credits: 1 });
      await ctx.rpc.asService("svc_payment_status", { p_id: `tr_${i}`, p_status: "paid" });
    }
    const o = await ctx.as<Row>(ID.joost, "my_unlock_offer");
    expect([o.credits, Number(o.amount), o.balance]).toEqual([3, 3, 3]);
    const id = await requestWithResponse();
    await expect(ctx.as(ID.joost, "unlock_request", { p_request: id })).rejects.toThrow(/bevestigde/);
    await ctx.as(ID.joost, "choose_sitter", { p_request: id, p_sitter: ID.noor, p_occurrence_ids: null });
    await ctx.as(ID.noor, "confirm_bookings", { p_request: id });
    expect(await ctx.as(ID.joost, "unlock_request", { p_request: id })).toBe(true);
    expect((await ctx.as<Row>(ID.joost, "my_unlock_offer")).balance).toBe(2);
  });

  test("mislukte betaling geeft niets; alleen de server kan status zetten; demo-betalen alleen in de demo", async () => {
    const id = await confirmed();
    await ctx.rpc.asService("svc_create_payment", { p_id: "tr_x", p_user: ID.joost, p_request: id, p_amount: 1, p_credits: 1 });
    expect(await ctx.rpc.asService("svc_payment_status", { p_id: "tr_x", p_status: "failed" })).toBe(false);
    expect((await booking(ID.joost, id)).unlocked).toBe(false);
    await expect(ctx.as(ID.joost, "svc_payment_status", { p_id: "tr_x", p_status: "paid" })).rejects.toThrow();
    await expect(ctx.as(ID.joost, "demo_pay", { p_request: id })).rejects.toThrow(/demo/);
    await ctx.db.query("update app_settings set demo = true");
    expect(await ctx.as(ID.joost, "demo_pay", { p_request: id })).toBe(true);
    expect((await booking(ID.joost, id)).unlocked).toBe(true);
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
