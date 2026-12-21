// RLS: contactgegevens zijn pas leesbaar na een bevestigde boeking, en dat wordt
// in de database afgedwongen, niet alleen in de app. We bevragen hier de tabellen
// rechtstreeks, precies zoals iemand met de publieke API-sleutel dat zou kunnen.
import { beforeEach, describe, expect, test } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, ID } from "./pg";
import { setup } from "./helpers";

let db: PGlite;
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  ctx = await setup();
  db = ctx.db;
  await ctx.engine.processEvents();
});

const contactOf = async (viewer: string | null, target: string) =>
  asUser<{ phone: string; email: string; last_name: string }>(db, viewer,
    "select phone, email, last_name from user_private where user_id = $1", [target]);
const addressOf = async (viewer: string | null, target: string) =>
  asUser(db, viewer, "select house_number from user_address where user_id = $1", [target]);

describe("contactgegevens", () => {
  test("je ziet je eigen gegevens", async () => {
    expect(await contactOf(ID.joost, ID.joost)).toHaveLength(1);
  });

  test("zonder boeking zie je andermans telefoon, e-mail en achternaam niet", async () => {
    expect(await contactOf(ID.joost, ID.noor)).toEqual([]);
    expect(await contactOf(ID.noor, ID.joost)).toEqual([]);
    expect(await addressOf(ID.noor, ID.joost)).toEqual([]);
    const all = await asUser(db, ID.joost, "select user_id from user_private");
    expect(all).toEqual([{ user_id: ID.joost }]);
  });

  test("anoniem (zonder inloggen) zie je niets", async () => {
    await expect(asUser(db, null, "select * from user_private")).rejects.toThrow(/permission denied/);
    await expect(asUser(db, null, "select * from profiles")).rejects.toThrow(/permission denied/);
  });

  test("de beheerder ziet ook geen telefoon of e-mail van anderen", async () => {
    expect(await contactOf(ID.marieke, ID.ahmed)).toEqual([]);
  });

  test("bevestigde boeking (seed: Marieke ↔ Noor) geeft beide kanten contact, en de oppas het adres", async () => {
    expect(await contactOf(ID.marieke, ID.noor)).toHaveLength(1);
    expect(await contactOf(ID.noor, ID.marieke)).toHaveLength(1);
    expect(await addressOf(ID.noor, ID.marieke)).toEqual([{ house_number: "12" }]);
    // De ouder krijgt het huisnummer van de oppas niet: het adres gaat één kant op.
    expect(await addressOf(ID.marieke, ID.noor)).toEqual([]);
    // Een derde ziet niets.
    expect(await contactOf(ID.ahmed, ID.marieke)).toEqual([]);
  });

  test("hele flow: pas zichtbaar na bevestiging door de oppas, niet na voorstel", async () => {
    const req = "00000000-0000-4000-8000-000000000e03"; // Joost, eenmalig
    await ctx.as(ID.ruben, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.joost, "choose_sitter", { p_request: req, p_sitter: ID.ruben, p_occurrence_ids: null });
    // Voorgesteld, nog niet bevestigd: nog steeds niets.
    expect(await contactOf(ID.joost, ID.ruben)).toEqual([]);
    expect(await contactOf(ID.ruben, ID.joost)).toEqual([]);
    expect(await addressOf(ID.ruben, ID.joost)).toEqual([]);

    await ctx.as(ID.ruben, "confirm_bookings", { p_request: req });
    expect(await contactOf(ID.joost, ID.ruben)).toEqual([{ phone: "+31600000016", email: "ruben@example.com", last_name: "Mulder" }]);
    expect(await addressOf(ID.ruben, ID.joost)).toEqual([{ house_number: "3a" }]);
    // Andere geïnteresseerden en buren zien nog steeds niets.
    expect(await contactOf(ID.ahmed, ID.joost)).toEqual([]);

    // my_bookings (wat de app toont) volgt dezelfde regels.
    const bookings = await ctx.as<any[]>(ID.joost, "my_bookings"); // eslint-disable-line @typescript-eslint/no-explicit-any
    const b = bookings.find((x) => x.request_id === req);
    expect(b.sitter.phone).toBe("+31600000016");
  });

  test("gekoppelde ouder van een tiener ziet het contact van de ouder na bevestiging", async () => {
    const req = "00000000-0000-4000-8000-000000000e04"; // Fatima, wekelijks 16–19, min. 15 jaar
    const inbox = await ctx.as<any[]>(ID.lotte, "sitter_inbox"); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(inbox.map((x) => x.request.id)).toContain(req);
    expect(await contactOf(ID.sanne, ID.fatima)).toEqual([]);
    await ctx.as(ID.lotte, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.fatima, "choose_sitter", { p_request: req, p_sitter: ID.lotte, p_occurrence_ids: null });
    expect(await contactOf(ID.sanne, ID.fatima)).toEqual([]);
    await ctx.as(ID.lotte, "confirm_bookings", { p_request: req });
    expect(await contactOf(ID.sanne, ID.fatima)).toHaveLength(1); // Sanne = ouder van Lotte
    expect(await contactOf(ID.fatima, ID.sanne)).toHaveLength(1); // Fatima kan de ouder bereiken
    expect(await addressOf(ID.sanne, ID.fatima)).toHaveLength(1);
    expect(await contactOf(ID.pieter, ID.fatima)).toEqual([]); // ouder van een andere tiener niet
  });

  test("geannuleerd vóór bevestiging geeft geen toegang", async () => {
    const req = "00000000-0000-4000-8000-000000000e03";
    await ctx.as(ID.ruben, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.joost, "choose_sitter", { p_request: req, p_sitter: ID.ruben, p_occurrence_ids: null });
    await ctx.as(ID.ruben, "decline_proposal", { p_request: req });
    expect(await contactOf(ID.joost, ID.ruben)).toEqual([]);
  });
});

describe("overige RLS", () => {
  test("geboortedatum is privé, leeftijd niet", async () => {
    expect(await asUser(db, ID.joost, "select * from user_birthdate where user_id = $1", [ID.lotte])).toEqual([]);
    expect(await asUser(db, ID.sanne, "select * from user_birthdate where user_id = $1", [ID.lotte])).toHaveLength(1);
    const s = await ctx.as<{ age: number; last_name?: string }>(ID.joost, "public_sitter", { p_user: ID.lotte });
    expect(s.age).toBe(15);
    expect(s.last_name).toBeUndefined();
  });

  test("een tiener zonder goedkeuring is onzichtbaar voor andere ouders", async () => {
    const rows = await asUser(db, ID.joost, "select id from profiles where id = $1", [ID.daan]);
    expect(rows).toEqual([]);
    expect(await asUser(db, ID.pieter, "select id from profiles where id = $1", [ID.daan])).toHaveLength(1);
  });

  test("rechtstreeks schrijven in tabellen kan niet", async () => {
    await expect(asUser(db, ID.joost, "update user_private set phone = 'x' where user_id = $1", [ID.joost]))
      .rejects.toThrow(/permission denied/);
    await expect(asUser(db, ID.joost, `insert into bookings(request_id, occurrence_id, parent_id, sitter_id, status)
      select request_id, id, $1, $1, 'bevestigd' from request_occurrences limit 1`, [ID.joost])).rejects.toThrow(/permission denied/);
  });

  test("server-functies (svc_) zijn niet aan te roepen door gebruikers", async () => {
    await expect(ctx.as(ID.joost, "svc_recipients", { p_ids: [ID.noor] })).rejects.toThrow(/permission denied/);
    await expect(ctx.as(ID.joost, "svc_claim_events")).rejects.toThrow(/permission denied/);
  });

  test("privé feedback is alleen zichtbaar voor de beheerder", async () => {
    const b = await asUser<{ id: string }>(db, ID.marieke, "select id from bookings where status = 'afgerond'");
    await ctx.as(ID.marieke, "give_feedback", { p_booking: b[0].id, p_again: true, p_comment: "Top" });
    expect(await asUser(db, ID.noor, "select * from private_feedback")).toEqual([]);
    expect(await asUser(db, ID.joost, "select * from private_feedback")).toEqual([]);
    expect(await asUser(db, ID.marieke, "select * from private_feedback")).toHaveLength(1); // Marieke is ook beheerder
  });

  test("events (outbox) en meldingen van anderen zijn onzichtbaar", async () => {
    await expect(asUser(db, ID.joost, "select * from events")).rejects.toThrow(/permission denied/);
    const rows = await asUser<{ user_id: string }>(db, ID.joost, "select user_id from notification_log");
    expect(rows.every((r) => r.user_id === ID.joost)).toBe(true);
  });

  test("een gepauzeerd account kan niets meer doen", async () => {
    await ctx.as(ID.marieke, "admin_set_status", { p_user: ID.ruben, p_status: "paused" });
    await expect(ctx.as(ID.ruben, "respond", {
      p_request: "00000000-0000-4000-8000-000000000e03", p_answer: "interesse", p_occurrence_ids: null,
    })).rejects.toThrow(/niet actief/);
    expect(await asUser(db, ID.joost, "select id from profiles where id = $1", [ID.ruben])).toEqual([]);
  });

  test("alleen de beheerder kan beheerfuncties gebruiken", async () => {
    await expect(ctx.as(ID.joost, "admin_overview")).rejects.toThrow(/beheerder/);
    const o = await ctx.as<{ members: unknown[] }>(ID.marieke, "admin_overview");
    expect(o.members.length).toBe(11);
    expect(JSON.stringify(o)).not.toContain("+3160000");
  });
});
