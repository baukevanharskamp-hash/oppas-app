// Uren doorgeven, laten bevestigen en het betaalverzoek. Geld loopt nooit via de app.
import { beforeEach, describe, expect, test } from "vitest";
import { asUser, ID } from "./pg";
import { setup } from "./helpers";
import { zonedToUtc, todayLocal } from "@/lib/domain/time";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => { ctx = await setup(); });
const noon = () => zonedToUtc(todayLocal(), "12:00");
const log = (uid: string) => asUser<Row>(ctx.db, ID.marieke, "select * from notification_log where user_id = $1 order by created_at", [uid]);
const pastBooking = async () => (await ctx.as<Row[]>(ID.marieke, "my_bookings")).find((b) => b.status === "afgerond")!;
const futureBooking = async () => (await ctx.as<Row[]>(ID.marieke, "my_bookings")).find((b) => b.status === "bevestigd")!;

describe("uren en betalen", () => {
  test("oppas dient uren in, ouder bevestigt; bedrag wordt berekend", async () => {
    const b = await pastBooking();
    const h = await ctx.as<Row>(ID.noor, "submit_hours", { p_booking: b.id, p_start: "19:00", p_end: "23:15", p_rate: 11, p_note: "" });
    expect(Number(h.hours)).toBe(4.25);
    expect(Number(h.amount)).toBe(46.75);
    await ctx.engine.processEvents(noon());
    expect((await log(ID.marieke)).some((n) => n.kind === "uren_ingediend")).toBe(true);

    await expect(ctx.as(ID.noor, "answer_hours", { p_booking: b.id, p_accept: true, p_note: "" })).rejects.toThrow(/andere partij/);
    await ctx.as(ID.marieke, "answer_hours", { p_booking: b.id, p_accept: true, p_note: "" });
    await ctx.engine.processEvents(noon());
    expect((await log(ID.noor)).some((n) => n.kind === "uren_bevestigd")).toBe(true);

    const view = await pastBooking();
    expect(view.hours.status).toBe("bevestigd");
    expect(view.sitter.iban).toBe("NL91ABNA0417164300"); // bevestigde boeking: betaalgegevens zichtbaar
    await ctx.as(ID.marieke, "mark_paid", { p_booking: b.id });
    expect((await pastBooking()).hours.paid_at).not.toBeNull();
    await expect(ctx.as(ID.noor, "submit_hours", { p_booking: b.id, p_start: "19:00", p_end: "23:30", p_rate: 11, p_note: "" }))
      .rejects.toThrow(/al bevestigd/);
  });

  test("ouder dient in, oppas wijst af met reden; daarna opnieuw indienen", async () => {
    const b = await pastBooking();
    await ctx.as(ID.marieke, "submit_hours", { p_booking: b.id, p_start: "19:00", p_end: "22:00", p_rate: 11, p_note: "" });
    await ctx.as(ID.noor, "answer_hours", { p_booking: b.id, p_accept: false, p_note: "Jullie waren pas om 23:00 thuis" });
    await ctx.engine.processEvents(noon());
    expect((await log(ID.marieke)).some((n) => n.kind === "uren_afgewezen")).toBe(true);
    const h = await ctx.as<Row>(ID.noor, "submit_hours", { p_booking: b.id, p_start: "19:00", p_end: "23:00", p_rate: 11, p_note: "" });
    expect(h.status).toBe("ingediend");
  });

  test("buitenstaanders kunnen niets indienen of zien, en niet vóór het oppassen", async () => {
    const b = await pastBooking();
    await expect(ctx.as(ID.joost, "submit_hours", { p_booking: b.id, p_start: "19:00", p_end: "23:00", p_rate: 11, p_note: "" }))
      .rejects.toThrow(/niet jouw afspraak/);
    await ctx.as(ID.noor, "submit_hours", { p_booking: b.id, p_start: "19:00", p_end: "23:00", p_rate: 11, p_note: "" });
    expect(await asUser<Row>(ctx.db, ID.joost, "select * from hours_claims")).toEqual([]);
    expect(await asUser<Row>(ctx.db, ID.joost, "select iban from user_private where user_id = $1", [ID.noor])).toEqual([]);
    const f = await futureBooking();
    await expect(ctx.as(ID.noor, "submit_hours", { p_booking: f.id, p_start: "18:30", p_end: "22:30", p_rate: 11, p_note: "" }))
      .rejects.toThrow(/begonnen/);
  });

  test("na afloop krijgt de oppas een seintje om uren door te geven", async () => {
    const f = await futureBooking();
    await ctx.engine.tick(new Date(zonedToUtc(todayLocal(), "12:00").getTime() + 3 * 86400000));
    expect((await log(ID.noor)).some((n) => n.kind === "uren_doorgeven" && n.booking_id === f.id)).toBe(true);
  });

  test("tiener-oppas: ouder van de tiener kan namens de tiener bevestigen en krijgt kopieën", async () => {
    const req = "00000000-0000-4000-8000-000000000e04";
    await ctx.engine.processEvents(noon());
    await ctx.as(ID.lotte, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.fatima, "choose_sitter", { p_request: req, p_sitter: ID.lotte, p_occurrence_ids: null });
    await ctx.as(ID.lotte, "confirm_bookings", { p_request: req });
    const b = (await ctx.as<Row[]>(ID.fatima, "my_bookings")).find((x) => x.status === "bevestigd")!;
    // Doe alsof de afspraak al voorbij is.
    await ctx.db.query("update request_occurrences set date = current_date - 1 where id = $1", [b.occurrence_id]);
    await ctx.as(ID.fatima, "submit_hours", { p_booking: b.id, p_start: "16:00", p_end: "19:00", p_rate: 9, p_note: "" });
    await ctx.engine.processEvents(noon());
    expect((await log(ID.lotte)).some((n) => n.kind === "uren_ingediend")).toBe(true);
    expect((await log(ID.sanne)).some((n) => n.kind === "kopie_uren_ingediend")).toBe(true);
    await ctx.as(ID.sanne, "answer_hours", { p_booking: b.id, p_accept: true, p_note: "" });
    expect((await ctx.as<Row[]>(ID.fatima, "my_bookings")).find((x) => x.id === b.id)!.hours.status).toBe("bevestigd");
  });
});
