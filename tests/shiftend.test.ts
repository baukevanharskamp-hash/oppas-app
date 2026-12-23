import { beforeEach, describe, expect, test } from "vitest";
import { asUser, ID } from "./pg";
import { setup } from "./helpers";
import { addDays, isoWeekday, todayLocal, zonedToUtc } from "@/lib/domain/time";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
let ctx: Awaited<ReturnType<typeof setup>>;
let req: string;

// Lotte (15) hoort bij Sanne. Gezinstijd doordeweeks 21:30, rooster doordeweeks tot 21:30.
beforeEach(async () => {
  ctx = await setup();
  let date = addDays(todayLocal(), 3);
  while (isoWeekday(date) > 4) date = addDays(date, 1);
  req = await ctx.as<string>(ID.fatima, "create_request", {
    p_kind: "eenmalig", p_start_date: date, p_series_end_date: null, p_start_time: "18:00", p_end_time: "23:00",
    p_budget: 15, p_allow_over_budget: false, p_children_count: 1, p_children_ages: [4], p_min_age: 13, p_note: "", p_is_urgent: false, p_escalate_after: 60, p_tasks: [],
  });
  await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
});
const ends = (uid: string) => ctx.as<Row[]>(uid, "my_shift_ends").then((x) => x.filter((e) => e.request_id === req).map((e) => e.end_time));
const set = (uid: string, p_end: string) => ctx.as(uid, "set_shift_end", { p_request: req, p_sitter: ID.lotte, p_end });
const yes = () => ctx.as(ID.lotte, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });

describe("eindtijd per oppasdienst", () => {
  test("zonder keuze geldt de gezinstijd en de vragende ouder ziet die", async () => {
    await yes();
    expect(await ends(ID.fatima)).toEqual(["21:30:00"]);
    expect(await ends(ID.joost)).toEqual([]);
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:10"));
    const log = await ctx.db.query<Row>("select body from notification_log where user_id = $1 and kind = 'nieuwe_reactie' and request_id = $2", [ID.fatima, req]);
    expect(log.rows[0].body).toContain("Lotte kan tot 21:30");
  });
  test("oppas mag vroeger kiezen, later alleen de ouder", async () => {
    await set(ID.lotte, "20:30");
    await expect(set(ID.lotte, "22:30")).rejects.toThrow(/alleen je ouder/);
    await set(ID.sanne, "22:30");
    await yes();
    expect(await ends(ID.fatima)).toEqual(["22:30:00"]);
    await expect(set(ID.sanne, "23:30")).rejects.toThrow(/tussen het begin en het einde/);
  });
  test("anderen kunnen niets instellen of rechtstreeks lezen", async () => {
    for (const u of [ID.fatima, ID.pieter, ID.noor]) await expect(set(u, "20:00")).rejects.toThrow(/niet instellen/);
    expect(await ctx.as(ID.fatima, "shift_end_info", { p_request: req, p_sitter: ID.lotte })).toBeNull();
    await expect(asUser(ctx.db, ID.fatima, "select * from shift_ends")).rejects.toThrow(/permission denied/);
  });
  test("na de keuze ligt de tijd vast; berichten noemen de gekozen tijd", async () => {
    await yes();
    await ctx.as(ID.fatima, "choose_sitter", { p_request: req, p_sitter: ID.lotte, p_occurrence_ids: null });
    await expect(set(ID.sanne, "22:00")).rejects.toThrow(/al gekozen/);
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:20"));
    const log = await ctx.db.query<Row>("select body from notification_log where request_id = $1 and kind in ('gekozen', 'kopie_gekozen')", [req]);
    expect(log.rows.length).toBeGreaterThan(1);
    expect(log.rows.every((x) => x.body.includes("21:30"))).toBe(true);
  });
  test("past de ouder de tijd aan, dan vervalt de keuze", async () => {
    await yes();
    await ctx.as(ID.fatima, "update_request", { p_request: req, p_start_time: "18:00", p_end_time: "22:00", p_note: "", p_tasks: [],
      p_children_count: 1, p_children_ages: [4], p_budget: 15, p_allow_over_budget: false, p_min_age: 13 });
    expect(await ends(ID.fatima)).toEqual([]);
  });
});
