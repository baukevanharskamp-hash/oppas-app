// Beheerder: inzicht per oppas en voorrang bij gelijktijdige verzoeken.
import { beforeEach, describe, expect, test } from "vitest";
import { asUser, ID } from "./pg";
import { setup } from "./helpers";
import { addDays, zonedToUtc, todayLocal } from "@/lib/domain/time";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => { ctx = await setup(); });
const noon = () => zonedToUtc(todayLocal(), "12:00");
const req = (parent: string, over: Row = {}) => ctx.as<string>(parent, "create_request", {
  p_kind: "eenmalig", p_start_date: addDays(todayLocal(), 5), p_series_end_date: null, p_start_time: "19:00", p_end_time: "22:00",
  p_budget: 15, p_allow_over_budget: false, p_children_count: 1, p_children_ages: [4], p_min_age: 12,
  p_note: "", p_is_urgent: false, p_escalate_after: 60, ...over,
});
const rubenFor = async (id: string) => asUser<Row>(ctx.db, ID.marieke,
  "select * from notification_log where user_id = $1 and request_id = $2 and kind = 'nieuw_verzoek' order by escalation_step", [ID.ruben, id]);

describe("beheerder", () => {
  test("statistieken per oppas alleen voor de beheerder", async () => {
    const stats = await ctx.as<Row[]>(ID.marieke, "admin_sitter_stats");
    const noor = stats.find((s) => s.id === ID.noor)!;
    expect(noor.confirmed).toBe(2);
    expect(noor.done).toBe(1);
    expect(noor.said_yes).toBe(2);
    await expect(ctx.as(ID.joost, "admin_sitter_stats")).rejects.toThrow();
  });

  test("voorrang: gelijktijdig verzoek van een ander gaat later naar wie het beheerdersverzoek nog open heeft", async () => {
    await ctx.engine.processEvents(noon());
    const mine = await req(ID.marieke);
    await ctx.engine.processEvents(noon());
    expect((await rubenFor(mine))[0].status).not.toBe("gepland");

    const other = await req(ID.joost);
    await ctx.engine.processEvents(noon());
    const r = await rubenFor(other);
    expect(r[0].status).toBe("gepland");
    expect(new Date(r[0].scheduled_for).getTime() - noon().getTime()).toBe(30 * 60000);

    // Ander tijdstip: geen vertraging.
    const later = await req(ID.joost, { p_start_date: addDays(todayLocal(), 9) });
    await ctx.engine.processEvents(noon());
    expect((await rubenFor(later))[0].status).not.toBe("gepland");

    // Heeft Ruben al gereageerd op het verzoek van de beheerder, dan geen vertraging meer.
    await ctx.as(ID.ruben, "respond", { p_request: mine, p_answer: "afgewezen", p_occurrence_ids: null });
    const third = await req(ID.joost, { p_start_time: "19:30" });
    await ctx.engine.processEvents(noon());
    expect((await rubenFor(third))[0].status).not.toBe("gepland");

    // Uitzetten kan.
    await ctx.as(ID.marieke, "admin_set_priority", { p_minutes: 0 });
  });
});
