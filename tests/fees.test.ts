// Bijdrage voor de app: €1 per geslaagde oppasbeurt, afvinken door de beheerder, vrijwillige extra na 3 beurten.
import { beforeEach, describe, expect, test } from "vitest";
import { ID } from "./pg";
import { setup } from "./helpers";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  ctx = await setup();
  // Joost wordt beheerder, zodat Marieke (met een afgeronde afspraak) als gewone ouder telt.
  await ctx.db.query("update profiles set is_admin = (id = $1)", [ID.joost]);
});

describe("bijdrage voor de app", () => {
  test("geslaagde beurt staat open, beheerder vinkt af", async () => {
    const f = await ctx.as<Row>(ID.marieke, "my_fees");
    expect(f.open.length).toBe(1);
    expect(Number(f.open_amount)).toBe(1);
    expect(f.code).toMatch(/^OPPAS-[0-9A-F]{5}$/);
    expect(f.bunq_me).toBe("voorbeeld");
    // de toekomstige afspraak telt nog niet mee
    await expect(ctx.as(ID.marieke, "admin_mark_fees", { p_parent: ID.marieke, p_status: "betaald" })).rejects.toThrow();
    const a = await ctx.as<Row>(ID.joost, "admin_fees");
    expect(a.parents.find((p: Row) => p.id === ID.marieke).open_count).toBe(1);
    expect(await ctx.as(ID.joost, "admin_mark_fees", { p_parent: ID.marieke, p_status: "betaald" })).toBe(1);
    expect((await ctx.as<Row>(ID.marieke, "my_fees")).open.length).toBe(0);
    expect((await ctx.as<Row>(ID.joost, "admin_fees")).parents.find((p: Row) => p.id === ID.marieke).paid_count).toBe(1);
  });

  test("beheerder betaalt niet, oppas niet, en 0 zet het uit", async () => {
    await ctx.db.query("update profiles set is_admin = (id = $1)", [ID.marieke]);
    expect((await ctx.as<Row>(ID.marieke, "my_fees")).open.length).toBe(0);
    await ctx.db.query("update profiles set is_admin = (id = $1)", [ID.joost]);
    expect((await ctx.as<Row>(ID.noor, "my_fees")).open.length).toBe(0);
    await ctx.as(ID.joost, "admin_set_fee", { p_fee: 0, p_bunq_me: "https://bunq.me/BaukeH" });
    expect((await ctx.as<Row>(ID.marieke, "my_fees")).open.length).toBe(0);
    expect((await ctx.as<Row>(ID.marieke, "my_fees")).bunq_me).toBe("BaukeH");
  });

  test("vrijwillige bijdrage pas na 3 geslaagde beurten, en maar één keer", async () => {
    expect((await ctx.as<Row>(ID.marieke, "my_fees")).donation_due).toBe(false);
    await ctx.db.query(`insert into request_occurrences(request_id, date, status)
      select r.id, current_date - g, 'ingevuld' from requests r, generate_series(20, 21) g
      where r.parent_id = $1 limit 2`, [ID.marieke]);
    await ctx.db.query(`insert into bookings(request_id, occurrence_id, parent_id, sitter_id, status, confirmed_at)
      select o.request_id, o.id, $1, $2, 'afgerond', now() - interval '25 days' from request_occurrences o
      where o.date < current_date - 19 and o.request_id in (select id from requests where parent_id = $1)`, [ID.marieke, ID.noor]);
    const f = await ctx.as<Row>(ID.marieke, "my_fees");
    expect(f.donation_due).toBe(true);
    expect(f.open.length).toBe(3);
    await ctx.as(ID.marieke, "donation_seen");
    expect((await ctx.as<Row>(ID.marieke, "my_fees")).donation_due).toBe(false);
  });
});
