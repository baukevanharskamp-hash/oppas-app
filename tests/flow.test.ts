// De hele flow met meldingen: verzoek → melding aan passende oppassers → reactie →
// kiezen → bevestigen → "al ingevuld" voor de rest → herinnering → feedbackvraag.
import { beforeEach, describe, expect, test } from "vitest";
import { asUser, ID } from "./pg";
import { setup } from "./helpers";
import { zonedToUtc, addDays, todayLocal } from "@/lib/domain/time";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => { ctx = await setup(); });

const log = (uid?: string) => asUser<Row>(ctx.db, ID.marieke /* beheerder ziet alles */, `
  select n.*, p.first_name from notification_log n join profiles p on p.id = n.user_id
  ${uid ? "where n.user_id = '" + uid + "'" : ""} order by n.created_at, n.escalation_step, n.scheduled_for`);

async function newRequest(parent: string, over: Row = {}) {
  const date = addDays(todayLocal(), 5);
  return ctx.as<string>(parent, "create_request", {
    p_kind: "eenmalig", p_start_date: date, p_series_end_date: null, p_start_time: "19:00", p_end_time: "22:00",
    p_budget: 10, p_allow_over_budget: false, p_children_count: 1, p_children_ages: [4], p_min_age: 12,
    p_note: "", p_is_urgent: false, p_escalate_after: 60, ...over,
  });
}

describe("verzoek en matching", () => {
  test("alleen passende oppassers krijgen een melding", async () => {
    const id = await newRequest(ID.joost, { p_budget: 9.5 });
    const noon = zonedToUtc(todayLocal(), "12:00");
    await ctx.engine.processEvents(noon);
    const matches = await asUser<Row>(ctx.db, ID.joost, "select sitter_id from request_matches where request_id = $1", [id]);
    const ids = matches.map((m) => m.sitter_id).sort();
    // Noor (11 euro) en Ahmed (10, alleen vr/za) vallen af op budget; Ingrid tot 20:00; Daan wacht op goedkeuring.
    expect(ids).not.toContain(ID.noor);
    expect(ids).not.toContain(ID.ingrid);
    expect(ids).not.toContain(ID.daan);
    expect(ids).toContain(ID.ruben);
    const notified = (await log()).filter((n) => n.kind === "nieuw_verzoek" && n.request_id === id);
    expect(new Set(notified.map((n) => n.user_id))).toEqual(new Set(ids));
  });

  test("spoedregel: volgende kanaal gepland, vervalt na een reactie", async () => {
    const id = await newRequest(ID.joost, { p_escalate_after: 30 });
    const noon = zonedToUtc(todayLocal(), "12:00");
    await ctx.engine.processEvents(noon);
    const ruben = (await log(ID.ruben)).filter((n) => n.request_id === id);
    // Ruben: voorkeur push, email. Push heeft hij niet (geen abonnement) → e-mail direct.
    expect(ruben.map((n) => [n.channel, n.status])).toEqual([["email", "gesimuleerd"]]);

    // Fatima (oppas én ouder) heeft push en sms als voorkeur; zonder push-abonnement en sms uit: geen kanaal.
    await ctx.db.exec(`update app_settings set sms_enabled = true`);
    await ctx.db.query(`insert into push_subscriptions(user_id, endpoint, p256dh, auth) values ($1, 'https://push/x', 'k', 'a')`, [ID.ruben]);
    const id2 = await newRequest(ID.joost, { p_escalate_after: 30, p_start_time: "19:30" });
    await ctx.engine.processEvents(noon);
    const r2 = (await log(ID.ruben)).filter((n) => n.request_id === id2);
    expect(r2.map((n) => [n.channel, n.status])).toEqual([["push", "gesimuleerd"], ["email", "gepland"]]);

    // 31 minuten later zonder reactie: e-mail gaat eruit.
    await ctx.engine.tick(new Date(noon.getTime() + 31 * 60000));
    expect((await log(ID.ruben)).filter((n) => n.request_id === id2).map((n) => n.status)).toEqual(["gesimuleerd", "gesimuleerd"]);

    // Bij een derde verzoek reageert Ruben meteen: de geplande e-mail vervalt.
    const id3 = await newRequest(ID.joost, { p_escalate_after: 30, p_start_time: "20:00" });
    await ctx.engine.processEvents(noon);
    await ctx.as(ID.ruben, "respond", { p_request: id3, p_answer: "afgewezen", p_occurrence_ids: null });
    await ctx.engine.tick(new Date(noon.getTime() + 31 * 60000));
    const r3 = (await log(ID.ruben)).filter((n) => n.request_id === id3);
    expect(r3.map((n) => [n.channel, n.status])).toEqual([["push", "gesimuleerd"], ["email", "overgeslagen"]]);
  });

  test("stille uren: niet-spoed wacht tot 07:30; tieners nooit 's nachts", async () => {
    const night = zonedToUtc(todayLocal(), "23:15");
    await ctx.engine.processEvents(night); // seed-events eerst
    const afternoon = await newRequest(ID.fatima, { p_start_time: "16:00", p_end_time: "18:00", p_is_urgent: true });
    await ctx.engine.processEvents(night);
    const lotte = (await log(ID.lotte)).filter((n) => n.request_id === afternoon);
    expect(lotte.length).toBeGreaterThan(0);
    expect(lotte.every((n) => n.status === "gepland")).toBe(true); // minderjarig: wacht, ook bij spoed
    const ruben = (await log(ID.ruben)).filter((n) => n.request_id === afternoon);
    expect(ruben.length).toBe(0); // Ruben kan pas vanaf 18:00
    const fatimaReq = await newRequest(ID.joost, { p_is_urgent: true, p_start_time: "19:00" });
    await ctx.engine.processEvents(night);
    const r = (await log(ID.ruben)).filter((n) => n.request_id === fatimaReq);
    expect(r[0].status).toBe("gesimuleerd"); // volwassene, spoed: mag door stille uren
  });
});

describe("kiezen, bevestigen en daarna", () => {
  test("bevestigen: ouder + gekoppelde ouder krijgen bericht, andere geïnteresseerden 'al ingevuld'", async () => {
    const req = "00000000-0000-4000-8000-000000000e03"; // Joost, vr-avond 19–23, budget 10 (boven budget mag)
    const noon = zonedToUtc(todayLocal(), "12:00");
    await ctx.engine.processEvents(noon);
    const matched = await asUser<Row>(ctx.db, ID.joost, "select sitter_id, over_budget from request_matches where request_id = $1", [req]);
    expect(matched.find((m) => m.sitter_id === ID.noor)?.over_budget).toBe(true); // 11 euro, mag want toegestaan

    await ctx.as(ID.ruben, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.noor, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.engine.processEvents(noon);
    expect((await log(ID.joost)).filter((n) => n.kind === "nieuwe_reactie")).toHaveLength(2);

    await ctx.as(ID.joost, "choose_sitter", { p_request: req, p_sitter: ID.ruben, p_occurrence_ids: null });
    await ctx.engine.processEvents(noon);
    expect((await log(ID.ruben)).some((n) => n.kind === "gekozen")).toBe(true);

    await ctx.as(ID.ruben, "confirm_bookings", { p_request: req });
    await ctx.engine.processEvents(noon);
    expect((await log(ID.joost)).some((n) => n.kind === "bevestigd")).toBe(true);
    expect((await log(ID.noor)).some((n) => n.kind === "al_ingevuld")).toBe(true);
    expect((await log(ID.ruben)).some((n) => n.kind === "al_ingevuld")).toBe(false);
    const r = await ctx.as<Row>(ID.joost, "get_request", { p_request: req });
    expect(r.request.status).toBe("ingevuld");
  });

  test("tiener: ouder krijgt kopie van voorstel en bevestiging, en kan annuleren", async () => {
    const req = "00000000-0000-4000-8000-000000000e04"; // Fatima, wekelijks
    const noon = zonedToUtc(todayLocal(), "12:00");
    await ctx.engine.processEvents(noon);
    const inbox = await ctx.as<Row[]>(ID.lotte, "sitter_inbox");
    const item = inbox.find((x) => x.request.id === req)!;
    expect(item.total_count).toBe(6);
    await ctx.as(ID.lotte, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.fatima, "choose_sitter", { p_request: req, p_sitter: ID.lotte, p_occurrence_ids: null });
    await ctx.engine.processEvents(noon);
    expect((await log(ID.sanne)).some((n) => n.kind === "kopie_gekozen")).toBe(true);
    await ctx.as(ID.lotte, "confirm_bookings", { p_request: req });
    await ctx.engine.processEvents(noon);
    expect((await log(ID.sanne)).some((n) => n.kind === "kopie_bevestigd")).toBe(true);

    const sanneView = await ctx.as<Row[]>(ID.sanne, "my_bookings");
    expect(sanneView.length).toBe(item.fit_count);
    expect(sanneView[0].role).toBe("meekijker");
    expect(sanneView[0].parent.phone).toBe("+31600000003");
    await ctx.as(ID.sanne, "cancel_booking", { p_booking: sanneView[0].id, p_reason: "Toets de volgende dag" });
    await ctx.engine.processEvents(noon);
    expect((await log(ID.fatima)).some((n) => n.kind === "geannuleerd")).toBe(true);
    const after = await ctx.as<Row>(ID.fatima, "get_request", { p_request: req });
    expect(after.request.status).toBe("open"); // die datum staat weer open
  });

  test("een oppas kan geen twee overlappende afspraken bevestigen", async () => {
    const a = await newRequest(ID.joost, { p_start_time: "19:00", p_end_time: "22:00" });
    const b = await newRequest(ID.sanne, { p_start_time: "20:00", p_end_time: "23:00" });
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    for (const [req, parent] of [[a, ID.joost], [b, ID.sanne]]) {
      await ctx.as(ID.ruben, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
      await ctx.as(parent, "choose_sitter", { p_request: req, p_sitter: ID.ruben, p_occurrence_ids: null });
    }
    expect(await ctx.as(ID.ruben, "confirm_bookings", { p_request: a })).toBe(1);
    expect(await ctx.as(ID.ruben, "confirm_bookings", { p_request: b })).toBe(0);
  });

  test("herinnering de avond van tevoren en feedbackvraag na afloop", async () => {
    // Seed: Marieke ↔ Noor overmorgen 18:30–22:30.
    const tomorrowEvening = zonedToUtc(addDays(todayLocal(), 1), "19:05");
    await ctx.engine.tick(tomorrowEvening);
    expect((await log(ID.noor)).some((n) => n.kind === "herinnering")).toBe(true);
    expect((await log(ID.marieke)).some((n) => n.kind === "herinnering")).toBe(true);
    const afterwards = zonedToUtc(addDays(todayLocal(), 2), "23:00");
    await ctx.engine.tick(afterwards);
    const fb = (await log(ID.marieke)).filter((n) => n.kind === "feedback");
    expect(fb).toHaveLength(1);
    expect(fb[0].status).toBe("gepland"); // 23:00 = stille uren, gaat om 07:30
  });

  test("sms stopt bij de maandlimiet", async () => {
    await ctx.db.exec(`update app_settings set sms_enabled = true, sms_monthly_limit_eur = 0.10, sms_cost_eur = 0.09`);
    // Ingrid wil sms. Twee meldingen: de eerste per sms, de tweede valt terug op e-mail.
    // Midden op de dag van vandaag, zodat de stille uren de test niet beïnvloeden.
    const noon = new Date(`${todayLocal()}T11:00:00Z`);
    await ctx.engine.notify([ID.ingrid], { kind: "test", title: "Een", body: "x", url: "/" }, { dedupe: "t1" }, noon);
    await ctx.engine.notify([ID.ingrid], { kind: "test", title: "Twee", body: "x", url: "/" }, { dedupe: "t2" }, noon);
    const rows = (await log(ID.ingrid)).filter((n) => n.kind === "test");
    expect(rows.map((n) => [n.title, n.channel, n.status])).toEqual([
      ["Een", "sms", "gesimuleerd"], ["Twee", "email", "gesimuleerd"],
    ]);
    const o = await ctx.as<Row>(ID.marieke, "admin_overview");
    expect(Number(o.sms.spent_this_month)).toBeCloseTo(0.09);
  });
});

describe("onboarding en account", () => {
  test("foto's: avatar ziet iedereen, tienerfoto pas na bevestigde afspraak", async () => {
    const photo = "data:image/jpeg;base64,AAAA";
    await ctx.as(ID.lotte, "set_photo", { p_photo: photo });
    await ctx.as(ID.noor, "set_photo", { p_photo: photo });
    await ctx.as(ID.joost, "set_photo", { p_photo: "avatar:a8" });
    const seen = async (viewer: string, who: string) => (await ctx.as<Row>(viewer, "public_sitter", { p_user: who }))?.photo_url;
    expect(await seen(ID.pieter, ID.noor)).toBe(photo);        // volwassen oppas: zichtbaar
    expect(await seen(ID.pieter, ID.lotte)).toBeNull();         // tiener zonder afspraak: niet
    expect(await seen(ID.sanne, ID.lotte)).toBe(photo);         // eigen ouder wel
    await expect(ctx.as(ID.joost, "set_photo", { p_photo: "https://evil.example/x.png" })).rejects.toThrow(/foto/);
  });

  test("postcodes: alleen ouders binnen de toegestane postcodes", async () => {
    await ctx.db.query("insert into allowed_postcodes(code) values ('1398AA'), ('1399')");
    try {
      const inv = await ctx.as<Row>(null, "check_invite", { p_token: "demo-uitnodiging" });
      const u = "00000000-0000-4000-8000-0000000000bb";
      await ctx.db.query("insert into auth.users(id) values ($1)", [u]);
      expect(await ctx.as(u, "check_postcode", { p_postcode: "1398 aa" })).toBe(true);
      expect(await ctx.as(u, "check_postcode", { p_postcode: "1399XY" })).toBe(true);
      expect(await ctx.as(u, "check_postcode", { p_postcode: "1011AB" })).toBe(false);
      const base = { p_token: "demo-uitnodiging", p_first_name: "Pim", p_last_name: "P", p_birthdate: "1990-01-01",
        p_phone: "", p_email: "", p_street_id: null, p_street_name: "Herengracht", p_house_number: "1A", p_is_sitter: false, p_is_parent: true };
      await expect(ctx.as(u, "accept_invite", { ...base, p_postcode: "1011AB" })).rejects.toThrow(/in de wijk/);
      await expect(ctx.as(u, "accept_invite", { ...base, p_postcode: "" })).rejects.toThrow(/postcode/);
      await ctx.as(u, "accept_invite", { ...base, p_postcode: "1398 aa" });
      const me = await ctx.as<Row>(u, "get_me");
      expect(me.street).toBe("Herengracht");
      expect(me.postcode).toBe("1398AA");
      const other = "00000000-0000-4000-8000-000000000001";
      const priv = await ctx.as<Row[]>(other, "list_sitters").catch(() => []);
      expect(JSON.stringify(priv)).not.toContain("1398AA");
    } finally {
      await ctx.db.query("delete from allowed_postcodes");
    }
  });

  test("buiten de wijk: wel oppassen, geen oppas vragen", async () => {
    const inv = await ctx.as<Row>(null, "check_invite", { p_token: "demo-uitnodiging" });
    const out = inv.streets.find((s: Row) => s.outside);
    expect(out?.name).toBe("Buiten de wijk");
    const u = "00000000-0000-4000-8000-0000000000ba";
    await ctx.db.query("insert into auth.users(id) values ($1)", [u]);
    const base = { p_token: "demo-uitnodiging", p_first_name: "Kim", p_last_name: "B", p_birthdate: "1995-01-01",
      p_phone: "", p_email: "", p_street_id: out.id, p_house_number: "", p_is_sitter: true };
    await expect(ctx.as(u, "accept_invite", { ...base, p_is_parent: true })).rejects.toThrow(/in de wijk/);
    await ctx.as(u, "accept_invite", { ...base, p_is_parent: false });
    await expect(ctx.as(u, "update_profile", { p_first_name: "Kim", p_last_name: "B", p_phone: "", p_email: "",
      p_street_id: out.id, p_house_number: "", p_is_parent: true, p_is_sitter: true, p_photo_url: "" })).rejects.toThrow(/in de wijk/);
  });

  test("uitnodiging gebruiken, tiener aanmelden via ouder, goedkeuren", async () => {
    const inv = await ctx.as<Row>(null, "check_invite", { p_token: "demo-uitnodiging" });
    expect(inv.valid).toBe(true);
    const street = inv.streets[0].id;
    const newUser = "00000000-0000-4000-8000-0000000000aa";
    await ctx.db.query("insert into auth.users(id, email) values ($1, 'nieuw@example.com')", [newUser]);
    await ctx.as(newUser, "accept_invite", {
      p_token: "demo-uitnodiging", p_first_name: "Eva", p_last_name: "Nieuw", p_birthdate: "1990-03-03",
      p_phone: "+31611111111", p_email: "nieuw@example.com", p_street_id: street, p_house_number: "1",
      p_is_parent: true, p_is_sitter: false,
    });
    expect((await ctx.as<Row>(null, "check_invite", { p_token: "demo-uitnodiging" })).valid).toBe(false);

    const kidInv = await ctx.as<Row>(newUser, "create_household_invite", { p_label: "Tim", p_for_minor: true });
    const kid = "00000000-0000-4000-8000-0000000000ab";
    await ctx.db.query("insert into auth.users(id) values ($1)", [kid]);
    // Een 12-jarige kan zich ook met uitnodiging niet aanmelden; de uitnodiging blijft dan geldig.
    await expect(ctx.as(kid, "accept_invite", {
      p_token: kidInv.token, p_first_name: "Tim", p_last_name: "Nieuw", p_birthdate: addDays(todayLocal(), -4600),
      p_phone: "", p_email: "", p_street_id: street, p_house_number: "1", p_is_parent: false, p_is_sitter: true,
    })).rejects.toThrow(/minstens 13 jaar/);
    const res = await ctx.as<Row>(kid, "accept_invite", {
      p_token: kidInv.token, p_first_name: "Tim", p_last_name: "Nieuw", p_birthdate: addDays(todayLocal(), -14 * 366),
      p_phone: "", p_email: "", p_street_id: street, p_house_number: "1", p_is_parent: false, p_is_sitter: true,
    });
    expect(res.status).toBe("pending");
    await ctx.engine.processEvents();
    expect((await log(newUser)).some((n) => n.kind === "goedkeuring_nodig")).toBe(true);
    await ctx.as(newUser, "guardian_set", { p_minor: kid, p_approve: true, p_max_weekday: "20:30", p_max_weekend: "22:30" });
    expect((await ctx.as<Row>(kid, "get_me")).status).toBe("active");
  });

  test("tiener kan zich niet zonder ouder aanmelden", async () => {
    const u = "00000000-0000-4000-8000-0000000000ac";
    await ctx.db.query("insert into auth.users(id) values ($1)", [u]);
    const inv = await ctx.as<Row>(null, "check_invite", { p_token: "demo-uitnodiging" });
    await expect(ctx.as(u, "accept_invite", {
      p_token: "demo-uitnodiging", p_first_name: "X", p_last_name: "", p_birthdate: addDays(todayLocal(), -15 * 366),
      p_phone: "", p_email: "", p_street_id: inv.streets[0].id, p_house_number: "", p_is_parent: false, p_is_sitter: true,
    })).rejects.toThrow(/ouder\/verzorger/);
  });

  test("vanaf 16 zelf aanmelden en beheren; via een uitnodiging van een ouder meekijken zonder goedkeuring", async () => {
    const inv = await ctx.as<Row>(null, "check_invite", { p_token: "demo-uitnodiging" });
    const u = "00000000-0000-4000-8000-0000000000ad";
    await ctx.db.query("insert into auth.users(id) values ($1)", [u]);
    const res = await ctx.as<Row>(u, "accept_invite", {
      p_token: "demo-uitnodiging", p_first_name: "Mila", p_last_name: "Zestien", p_birthdate: addDays(todayLocal(), -16 * 366),
      p_phone: "", p_email: "", p_street_id: inv.streets[0].id, p_house_number: "", p_is_parent: true, p_is_sitter: true,
    });
    expect(res.status).toBe("active");
    const me = await ctx.as<Row>(u, "get_me");
    expect([me.is_parent, me.is_sitter, me.guardians.length]).toEqual([false, true, 0]); // oppas vragen pas vanaf 18

    const kidInv = await ctx.as<Row>(ID.joost, "create_household_invite", { p_label: "Sem", p_for_minor: true });
    const kid = "00000000-0000-4000-8000-0000000000ae";
    await ctx.db.query("insert into auth.users(id) values ($1)", [kid]);
    const r2 = await ctx.as<Row>(kid, "accept_invite", {
      p_token: kidInv.token, p_first_name: "Sem", p_last_name: "", p_birthdate: addDays(todayLocal(), -17 * 366),
      p_phone: "", p_email: "", p_street_id: inv.streets[0].id, p_house_number: "", p_is_parent: false, p_is_sitter: true,
    });
    expect(r2.status).toBe("active");
    const sem = await ctx.as<Row>(kid, "get_me");
    expect(sem.guardians.map((g: Row) => [g.first_name, g.approved])).toEqual([["Joost", true]]);
  });

  test("zelf aanmelden zonder uitnodiging: eigen huishouden, wijkregel en 16+ blijven", async () => {
    const open = await ctx.as<Row>(null, "check_invite", { p_token: "" });
    expect([open.valid, open.open, open.for_minor]).toEqual([true, true, false]);
    const out = open.streets.find((s: Row) => s.outside);
    const base = { p_token: "", p_last_name: "Open", p_phone: "", p_email: "", p_house_number: "" };
    // Volwassen oppas van buiten de wijk: mag, maar geen oppas vragen.
    const a = "00000000-0000-4000-8000-0000000000c1";
    await ctx.db.query("insert into auth.users(id) values ($1)", [a]);
    await expect(ctx.as(a, "accept_invite", { ...base, p_first_name: "Ada", p_birthdate: "1990-01-01", p_street_id: out.id, p_is_parent: true, p_is_sitter: true })).rejects.toThrow(/in de wijk/);
    const r = await ctx.as<Row>(a, "accept_invite", { ...base, p_first_name: "Ada", p_birthdate: "1990-01-01", p_street_id: out.id, p_is_parent: false, p_is_sitter: true });
    expect(r.status).toBe("active");
    // Elk eigen huishouden, niet dat van een ander.
    const hh = await ctx.db.query<Row>("select p.household_id, h.label from profiles p join households h on h.id = p.household_id where p.id = $1", [a]);
    const joost = await ctx.db.query<Row>("select household_id from profiles where id = $1", [ID.joost]);
    expect(hh.rows[0].household_id).not.toBe(joost.rows[0].household_id);
    expect(hh.rows[0].label).toBe("Open");
    // 16 of 17: zelf, actief. Jonger dan 16: niet zonder uitnodiging van een ouder.
    const b = "00000000-0000-4000-8000-0000000000c2";
    await ctx.db.query("insert into auth.users(id) values ($1)", [b]);
    const inStreet = open.streets.find((s: Row) => !s.outside);
    await expect(ctx.as(b, "accept_invite", { ...base, p_first_name: "Bo", p_birthdate: addDays(todayLocal(), -14 * 366), p_street_id: inStreet.id, p_is_parent: false, p_is_sitter: true })).rejects.toThrow(/jonger dan 16/);
    const r2 = await ctx.as<Row>(b, "accept_invite", { ...base, p_first_name: "Bo", p_birthdate: addDays(todayLocal(), -16 * 366 - 2), p_street_id: inStreet.id, p_is_parent: false, p_is_sitter: true });
    expect(r2.status).toBe("active");
  });

  test("ouder van een oppasser: account zonder rol, nodigt kind uit en kijkt mee", async () => {
    const open = await ctx.as<Row>(null, "check_invite", { p_token: "" });
    const u = "00000000-0000-4000-8000-0000000000c5";
    await ctx.db.query("insert into auth.users(id) values ($1)", [u]);
    const res = await ctx.as<Row>(u, "accept_invite", { p_token: "", p_first_name: "Mam", p_last_name: "Kijk", p_birthdate: "1980-01-01",
      p_phone: "", p_email: "", p_street_id: open.streets.find((s: Row) => s.outside).id, p_house_number: "", p_is_parent: false, p_is_sitter: false });
    expect(res.status).toBe("active");
    const me = await ctx.as<Row>(u, "get_me");
    expect([me.is_parent, me.is_sitter]).toEqual([false, false]);
    await expect(ctx.as(u, "create_request", { p_kind: "eenmalig", p_date: addDays(todayLocal(), 3), p_until: null, p_start_time: "19:00", p_end_time: "22:00",
      p_budget: 10, p_allow_over_budget: false, p_children_count: 1, p_children_ages: [4], p_min_age: 16, p_note: "", p_urgent: false, p_escalate_minutes: 60 })).rejects.toThrow();
    const inv = await ctx.as<Row>(u, "create_household_invite", { p_label: "Tim", p_for_minor: true });
    const kid = "00000000-0000-4000-8000-0000000000c6";
    await ctx.db.query("insert into auth.users(id) values ($1)", [kid]);
    const r = await ctx.as<Row>(kid, "accept_invite", { p_token: inv.token, p_first_name: "Tim", p_last_name: "", p_birthdate: addDays(todayLocal(), -14 * 366),
      p_phone: "", p_email: "", p_street_id: open.streets[0].id, p_house_number: "", p_is_parent: false, p_is_sitter: true });
    expect(r.status).toBe("pending");
    const me2 = await ctx.as<Row>(u, "get_me");
    expect(me2.children.map((c: Row) => c.first_name)).toEqual(["Tim"]);
  });

  test("de beheerder krijgt een melding en een mail bij elke nieuwe aanmelding", async () => {
    const open = await ctx.as<Row>(null, "check_invite", { p_token: "" });
    const u = "00000000-0000-4000-8000-0000000000c7";
    await ctx.db.query("insert into auth.users(id) values ($1)", [u]);
    await ctx.as(u, "accept_invite", { p_token: "", p_first_name: "Benny", p_last_name: "Buur", p_birthdate: "1990-01-01",
      p_phone: "", p_email: "benny@example.com", p_street_id: open.streets.find((s: Row) => s.outside).id, p_house_number: "",
      p_is_parent: false, p_is_sitter: true });
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    const rows = (await log(ID.marieke)).filter((n) => n.kind === "nieuwe_aanmelding");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((n) => n.channel === "email")).toBe(true);
    expect(rows[0].title).toContain("Benny");
    expect(rows[0].body).toContain("wil oppassen");
    // Alleen de beheerder, niet de nieuwe zelf of andere leden.
    expect((await log()).filter((n) => n.kind === "nieuwe_aanmelding").every((n) => n.user_id === ID.marieke)).toBe(true);
  });

  test("account op pauze: geen verzoeken en niet in de lijst, daarna vanzelf weer mee", async () => {
    const until = await ctx.as<Row>(ID.ruben, "set_away", { p_period: "week" });
    expect(new Date(until.away_until).getTime()).toBeGreaterThan(Date.now() + 6 * 86400000);
    expect((await ctx.as<Row>(ID.ruben, "get_me")).away_until).toBeTruthy();
    expect((await ctx.as<Row[]>(ID.joost, "list_sitters")).map((s) => s.id)).not.toContain(ID.ruben);
    const id = await newRequest(ID.joost, { p_budget: 9.5 });
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    const m1 = await asUser<Row>(ctx.db, ID.joost, "select sitter_id from request_matches where request_id = $1", [id]);
    expect(m1.map((m) => m.sitter_id)).not.toContain(ID.ruben);
    await expect(ctx.as(ID.ruben, "set_away", { p_period: "jaar" })).rejects.toThrow();
    // Pauze voorbij (tijd verstreken): telt vanzelf weer mee, zonder dat iemand iets terugzet.
    await ctx.db.query("update profiles set away_until = now() - interval '1 minute' where id = $1", [ID.ruben]);
    expect((await ctx.as<Row>(ID.ruben, "get_me")).away_until).toBeNull();
    expect((await ctx.as<Row[]>(ID.joost, "list_sitters")).map((s) => s.id)).toContain(ID.ruben);
    const id2 = await newRequest(ID.joost, { p_budget: 9.5, p_start_date: addDays(todayLocal(), 6) });
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    const m2 = await asUser<Row>(ctx.db, ID.joost, "select sitter_id from request_matches where request_id = $1", [id2]);
    expect(m2.map((m) => m.sitter_id)).toContain(ID.ruben);
    // Meteen weer meedoen kan ook.
    await ctx.as(ID.ruben, "set_away", { p_period: "maand" });
    await ctx.as(ID.ruben, "set_away", { p_period: "" });
    expect((await ctx.as<Row>(ID.ruben, "get_me")).away_until).toBeNull();
  });

  test("gegevens exporteren en account verwijderen", async () => {
    const exp = await ctx.as<Row>(ID.noor, "export_my_data");
    expect(exp.profiel.first_name).toBe("Noor");
    expect(exp.afspraken.length).toBe(2);
    await ctx.as(ID.noor, "delete_my_account");
    const left = await ctx.db.query("select count(*)::int as n from user_private where user_id = $1", [ID.noor]);
    expect(left.rows[0]).toEqual({ n: 0 });
    // De bevestigde afspraak met Marieke is geannuleerd en die datum staat weer open.
    const r = await ctx.as<Row>(ID.marieke, "get_request", { p_request: "00000000-0000-4000-8000-000000000e02" });
    expect(r.occurrences[0].status).toBe("open");
  });
});

describe("ouder van een tiener kijkt mee", () => {
  const req = "00000000-0000-4000-8000-000000000e04"; // Fatima, wekelijks; past bij Lotte (15)

  test("elk bericht aan de tiener gaat als kopie naar de gekoppelde ouder, niet naar anderen", async () => {
    const noon = zonedToUtc(todayLocal(), "12:00");
    await ctx.engine.processEvents(noon);
    expect((await log(ID.lotte)).some((n) => n.kind === "nieuw_verzoek" && n.request_id === req)).toBe(true);
    const copies = (await log(ID.sanne)).filter((n) => n.kind === "kopie_nieuw_verzoek" && n.request_id === req);
    expect(copies.length).toBeGreaterThan(0);
    expect(copies[0].title).toContain("Lotte");
    expect(copies.every((n) => n.escalation_step === 0)).toBe(true); // geen spoedladder voor kopieën
    expect((await log(ID.pieter)).some((n) => n.request_id === req)).toBe(false);
    // Volwassen oppassers hebben geen meekijker: Ruben's berichten leveren geen kopieën op.
    expect((await log()).filter((n) => n.kind.startsWith("kopie_") && n.user_id !== ID.sanne)).toEqual([]);
  });

  test("overzicht voor de ouder en meekijken bij het verzoek", async () => {
    await ctx.engine.processEvents(zonedToUtc(todayLocal(), "12:00"));
    const ov = await ctx.as<Row[]>(ID.sanne, "guardian_overview");
    const lotte = ov.find((c) => c.minor_id === ID.lotte)!;
    expect(lotte.approved).toBe(true);
    expect(lotte.requests.map((r: Row) => r.id)).toContain(req);
    expect(lotte.requests[0].parent_first_name).toBe("Fatima");
    expect(await ctx.as<Row[]>(ID.joost, "guardian_overview")).toEqual([]);
    const r = await ctx.as<Row>(ID.sanne, "get_request", { p_request: req });
    expect(r.watching.map((w: Row) => w.first_name)).toEqual(["Lotte"]);
    // Meekijken geeft geen contactgegevens: die komen pas na een bevestigde afspraak.
    const priv = await asUser<Row>(ctx.db, ID.sanne, "select * from user_private where user_id = $1", [ID.fatima]);
    expect(priv).toEqual([]);
  });

  test("ouder zegt namens de tiener af: voorstel vervalt, vragende ouder en tiener horen het", async () => {
    const noon = zonedToUtc(todayLocal(), "12:00");
    await ctx.engine.processEvents(noon);
    await ctx.as(ID.lotte, "respond", { p_request: req, p_answer: "interesse", p_occurrence_ids: null });
    await ctx.as(ID.fatima, "choose_sitter", { p_request: req, p_sitter: ID.lotte, p_occurrence_ids: null });
    await ctx.engine.processEvents(noon);
    await expect(ctx.as(ID.pieter, "guardian_decline", { p_request: req, p_minor: ID.lotte })).rejects.toThrow(/niet gekoppeld/);
    await ctx.as(ID.sanne, "guardian_decline", { p_request: req, p_minor: ID.lotte });
    await ctx.engine.processEvents(noon);
    expect((await log(ID.fatima)).some((n) => n.kind === "voorstel_afgewezen")).toBe(true);
    expect((await log(ID.lotte)).some((n) => n.kind === "ouder_afgezegd")).toBe(true);
    const inbox = await ctx.as<Row[]>(ID.lotte, "sitter_inbox");
    const item = inbox.find((x) => x.request.id === req)!;
    expect(item.my_answer).toBe("afgewezen");
    expect(item.proposed).toBe(false);
  });
});
