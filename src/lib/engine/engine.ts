// De meldingen-motor. Verwerkt de outbox (events), doet de matching, plant meldingen
// volgens voorkeur, stille uren en spoedregel, en verstuurt wat klaarstaat.
// Draait op de server (met de service_role-sleutel) en in de demo in de browser.
import { matchRequest, type Candidate, type MatchRequest, type Occurrence } from "../domain/matching";
import { msg, SETTINGS_PATH, type Message } from "../domain/messages";
import {
  holdUntil, planDeliveries, smsAllowed, usableChannels, isQuiet,
  type Channel, type RecipientInfo,
} from "../domain/notify";
import { dayNumber, slotInstants, todayLocal } from "../domain/time";

export type Svc = <T = unknown>(fn: string, args?: Record<string, unknown>) => Promise<T>;

export interface Recipient extends RecipientInfo {
  first_name: string;
  status: string;
  guardian_ids: string[];
  push: { endpoint: string; p256dh: string; auth: string }[];
}

export interface OutMessage extends Message { absUrl: string; settingsUrl: string; notificationId: string }

export interface SendResult {
  status: "verzonden" | "gesimuleerd" | "mislukt" | "overgeslagen";
  reason?: string;
  cost?: number;
}

export interface Senders {
  emailAvailable: boolean;
  push(r: Recipient, m: OutMessage): Promise<SendResult>;
  email(r: Recipient, m: OutMessage): Promise<SendResult>;
  sms(r: Recipient, m: OutMessage, costEur: number): Promise<SendResult>;
}

interface SmsBudget { enabled: boolean; limit: number; cost: number; spent: number; reminder_hour: number; wijk: string; admins: string[] }

interface NotifyOpts {
  urgent?: boolean;
  escalateAfterMinutes?: number | null;
  requestId?: string | null;
  bookingId?: string | null;
  dedupe: string;
  /** Eigen tekst voor de kopie aan de ouder van een tiener (anders een algemene kopie). */
  guardianCopy?: (child: string) => Message;
  /** Pas zoveel minuten later versturen. */
  delayMinutes?: number;
  /** Interne vlag: dit is zelf al een kopie. */
  isCopy?: boolean;
  /** Ook altijd per mail (naast het gewone kanaal), als de ontvanger een mailadres heeft. */
  alsoEmail?: boolean;
}

interface DueRow {
  id: string; user_id: string; kind: string; channel: Channel | "inapp"; title: string; body: string; url: string;
  escalation_step: number; request_id: string | null; booking_id: string | null; dedupe_key: string | null;
  responded: boolean; request_open: boolean; is_urgent: boolean;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export class Engine {
  constructor(private svc: Svc, private senders: Senders, private appUrl: string) {}

  private async budget(): Promise<SmsBudget> {
    const b = await this.svc<Json>("svc_sms_budget");
    return { enabled: !!b.enabled, limit: Number(b.limit), cost: Number(b.cost), spent: Number(b.spent),
      reminder_hour: b.reminder_hour, wijk: b.wijk, admins: b.admins ?? [] };
  }

  private async recipients(ids: string[]): Promise<Map<string, Recipient>> {
    if (!ids.length) return new Map();
    const rows = await this.svc<Recipient[]>("svc_recipients", { p_ids: [...new Set(ids)] });
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** Plant een melding voor een of meer mensen en verstuurt meteen wat nu mag. */
  async notify(userIds: string[], m: Message | ((r: Recipient) => Message), o: NotifyOpts, now = new Date()) {
    const recips = await this.recipients(userIds);
    const budget = await this.budget();
    const avail = { email: this.senders.emailAvailable, sms: smsAllowed(budget) };
    const rows: Json[] = [];
    for (const r of recips.values()) {
      const mm = typeof m === "function" ? m(r) : m;
      const from = o.delayMinutes ? new Date(now.getTime() + o.delayMinutes * 60000) : now;
      const plan = planDeliveries(r, avail, {
        now: from, urgent: !!o.urgent, escalateAfterMinutes: o.escalateAfterMinutes ?? null,
      });
      const base = { user_id: r.id, kind: mm.kind, title: mm.title, body: mm.body, url: mm.url,
        request_id: o.requestId ?? null, booking_id: o.bookingId ?? null };
      if (!plan.length) {
        rows.push({ ...base, channel: "inapp", status: "verzonden", reason: "geen kanaal beschikbaar, alleen in de app",
          dedupe_key: `${o.dedupe}:${r.id}:inapp` });
        if (o.alsoEmail && avail.email && r.email) rows.push({ ...base, channel: "email", reason: "",
          dedupe_key: `${o.dedupe}:${r.id}:email` });
        continue;
      }
      for (const p of plan) {
        rows.push({ ...base, channel: p.channel, scheduled_for: p.at.toISOString(), escalation_step: p.step,
          reason: p.at.getTime() > now.getTime() + 1000
            ? (p.step > 0 ? "spoedregel: volgend kanaal als er geen reactie komt" : o.delayMinutes ? "wordt iets later verstuurd" : "stille uren, wordt later verstuurd") : "",
          dedupe_key: `${o.dedupe}:${r.id}:${p.channel}` });
      }
      if (o.alsoEmail && avail.email && r.email && !plan.some((p) => p.channel === "email")) {
        rows.push({ ...base, channel: "email", scheduled_for: plan[0].at.toISOString(), escalation_step: 0, reason: "",
          dedupe_key: `${o.dedupe}:${r.id}:email` });
      }
    }
    if (rows.length) await this.svc("svc_insert_notifications", { p_rows: rows });
    // Alles wat naar een tiener gaat, gaat als kopie ook naar diens gekoppelde ouder(s).
    // Zonder spoed of escalatie: de ouder kijkt mee, maar hoeft niet te reageren.
    if (!o.isCopy) {
      for (const r of recips.values()) {
        if (!r.is_minor || !r.guardian_ids?.length) continue;
        const mm = typeof m === "function" ? m(r) : m;
        const copy = o.guardianCopy ? o.guardianCopy(r.first_name) : msg.kopie(mm, r.first_name);
        await this.notify(r.guardian_ids, copy, {
          requestId: o.requestId, bookingId: o.bookingId, dedupe: `${o.dedupe}:kopie:${r.id}`, isCopy: true, delayMinutes: o.delayMinutes,
        }, now);
      }
    }
    await this.sendDue(now);
  }

  /** Verstuurt alle geplande meldingen waarvan de tijd gekomen is. */
  async sendDue(now = new Date()) {
    const due = await this.svc<DueRow[]>("svc_due_notifications", { p_now: now.toISOString() });
    if (!due.length) return;
    const recips = await this.recipients(due.map((d) => d.user_id));
    let budget = await this.budget();
    for (const d of due) {
      const r = recips.get(d.user_id);
      const mark = (s: SendResult) =>
        this.svc("svc_mark_notification", { p_id: d.id, p_status: s.status, p_reason: s.reason ?? "", p_cost: s.cost ?? 0 });
      if (!r) { await mark({ status: "overgeslagen", reason: "ontvanger bestaat niet meer" }); continue; }
      if (d.request_id && d.kind === "nieuw_verzoek" && !d.request_open) {
        await mark({ status: "overgeslagen", reason: "verzoek is al ingevuld" }); continue;
      }
      if (d.escalation_step > 0 && d.responded) { await mark({ status: "overgeslagen", reason: "al gereageerd" }); continue; }
      if (isQuiet(now) && r.is_minor && d.channel !== "inapp") {
        await mark({ status: "overgeslagen", reason: "stille uren (minderjarig)" }); continue;
      }
      const out: OutMessage = {
        kind: d.kind, title: d.title, body: d.body, url: d.url, notificationId: d.id,
        absUrl: this.appUrl + d.url, settingsUrl: this.appUrl + SETTINGS_PATH,
      };
      let res: SendResult;
      try {
        if (d.channel === "push") res = await this.senders.push(r, out);
        else if (d.channel === "email") res = await this.senders.email(r, out);
        else if (d.channel === "sms") {
          if (!smsAllowed(budget)) res = { status: "overgeslagen", reason: budget.enabled ? "sms-maandlimiet bereikt" : "sms staat uit" };
          else {
            res = await this.senders.sms(r, out, budget.cost);
            if (res.status === "verzonden" || res.status === "gesimuleerd") budget = { ...budget, spent: budget.spent + budget.cost };
          }
        } else res = { status: "verzonden" };
      } catch (e) {
        res = { status: "mislukt", reason: String((e as Error)?.message ?? e).slice(0, 200) };
      }
      await mark(res);
      // Lukte het niet? Probeer meteen het volgende kanaal uit de voorkeur.
      if ((res.status === "mislukt" || res.status === "overgeslagen") && d.channel !== "inapp" && d.dedupe_key) {
        const avail = { email: this.senders.emailAvailable, sms: smsAllowed(budget) };
        const chans = usableChannels(r, avail);
        const next = chans[chans.indexOf(d.channel as Channel) + 1] ?? (chans.indexOf(d.channel as Channel) < 0 ? chans[0] : undefined);
        if (next && next !== d.channel) {
          const base = d.dedupe_key.slice(0, d.dedupe_key.lastIndexOf(":"));
          await this.svc("svc_insert_notifications", { p_rows: [{
            user_id: r.id, kind: d.kind, title: d.title, body: d.body, url: d.url, channel: next,
            request_id: d.request_id, booking_id: d.booking_id, escalation_step: d.escalation_step,
            reason: `terugval na ${d.channel}`, dedupe_key: `${base}:${next}`,
          }] });
          await this.sendDue(now);
          return;
        }
      }
    }
  }

  async processEvents(now = new Date()) {
    for (let round = 0; round < 10; round++) {
      const events = await this.svc<{ id: number; type: string; payload: Json }[]>("svc_claim_events", { p_limit: 50 });
      if (!events.length) break;
      for (const e of events) {
        try { await this.handle(e.type, e.payload, now); }
        catch (err) { console.error("event mislukt", e.type, err); }
      }
    }
    // Lagen verzoeken alleen bij de vaste oppassers en kan daar niemand (of is de wachttijd om)? Dan nu naar de rest.
    for (const id of await this.svc<string[]>("svc_release_requests", { p_now: now.toISOString() })) {
      await this.matchAndNotify(id, now, "rest");
    }
  }

  /** Periodiek werk: outbox, herinneringen, feedbackvragen en spoedmeldingen. */
  async tick(now = new Date()) {
    await this.processEvents(now);
    const w = await this.svc<Json>("svc_cron_work", { p_now: now.toISOString() });
    const names: Record<string, string> = w.names ?? {};
    for (const b of w.reminders ?? []) {
      const end = await this.svc<string | null>("svc_booking_end", { p_booking: b.id }) ?? b.end_time;
      await this.notify([b.parent_id], msg.herinnering(b.date, b.start_time, end, names[b.sitter_id]),
        { bookingId: b.id, dedupe: `herinnering:${b.id}` }, now);
      await this.notify([b.sitter_id], msg.herinnering(b.date, b.start_time, end, names[b.parent_id]),
        { bookingId: b.id, dedupe: `herinnering:${b.id}` }, now);
    }
    for (const b of w.feedback ?? []) {
      await this.notify([b.parent_id], msg.feedback(names[b.sitter_id]), { bookingId: b.id, dedupe: `feedback:${b.id}` }, now);
      await this.notify([b.sitter_id], msg.urenDoorgeven(names[b.parent_id]), { bookingId: b.id, dedupe: `uren_doorgeven:${b.id}` }, now);
    }
    await this.sendDue(now);
  }

  /** Matching draaien en de passende oppassers een seintje geven.
   *  Kiest de ouder voor "eerst mijn vaste oppassers", dan gaat het verzoek eerst alleen naar hen; "rest" is de ronde daarna.
   *  Spoedoproep (anyTime): ook buiten het rooster, alleen wie nog geen bericht had, één keer, zonder spoedregel. */
  private async matchAndNotify(requestId: string, now: Date, kind: string, anyTime = false) {
    const ctx = await this.svc<Json>("svc_matching_context", { p_request: requestId });
    if (!ctx?.request) return;
    const r = ctx.request;
    const req: MatchRequest = {
      id: r.id, household_id: r.household_id, start_time: r.start_time, end_time: r.end_time,
      budget_per_hour: r.budget_per_hour == null ? null : Number(r.budget_per_hour),
      allow_over_budget: r.allow_over_budget, min_sitter_age: r.min_sitter_age,
    };
    const occ: Occurrence[] = (ctx.occurrences ?? []).map((o: Json) => ({ id: o.id, date: o.date }));
    const cands: Candidate[] = (ctx.candidates ?? []).map((c: Json) => ({ ...c, hourly_rate: Number(c.hourly_rate) }));
    const already = new Set<string>(ctx.matched ?? []);
    const onlyNew = anyTime || kind === "rest";
    let matches = matchRequest(req, occ, cands, { anyTime }).filter((m) => !onlyNew || !already.has(m.sitter_id));
    if (!onlyNew && r.regulars_minutes) {
      // Zonder passende vaste oppas, of als de automatische ronde niet draait, wachten we niet: dan meteen naar iedereen.
      const first = new Set<string>(ctx.first_sitters ?? []);
      const mine = matches.filter((m) => first.has(m.sitter_id));
      const hold = mine.length > 0 && !!ctx.cron_ok;
      const until = hold ? holdUntil(now, r.regulars_minutes, slotInstants(occ[0].date, r.start_time, r.end_time).start, r.is_urgent) : null;
      await this.svc("svc_hold_request", { p_request: r.id, p_until: until?.toISOString() ?? null });
      if (hold) matches = mine;
    }
    await this.svc("svc_save_matches", { p_request: r.id, p_matches: matches });
    const parent = (await this.recipients([r.parent_id])).get(r.parent_id);
    const rr = { ...r, parent_first_name: parent?.first_name };
    if (anyTime) {
      await this.svc("svc_boost_reached", { p_request: r.id, p_n: matches.length });
      await this.notify(matches.map((m) => m.sitter_id), msg.spoedoproep(rr), { requestId: r.id, dedupe: `spoedoproep:${r.id}` }, now);
      return;
    }
    const held = new Set<string>(ctx.held_sitters ?? []);
    const hold = Number(ctx.priority_minutes ?? 0);
    for (const m of matches) {
      const message = kind === "nieuw" || kind === "rest" ? msg.nieuwVerzoek(rr, m.fit_occurrence_ids.length, m.total_count)
        : msg.verzoekGewijzigd(rr, m.fit_occurrence_ids.length, m.total_count);
      await this.notify([m.sitter_id], message, {
        urgent: r.is_urgent, escalateAfterMinutes: r.escalate_after_minutes, requestId: r.id,
        dedupe: `${kind}:${r.id}`, delayMinutes: held.has(m.sitter_id) && hold > 0 ? hold : 0,
      }, now);
    }
  }

  /** Het verzoek met de eindtijd die deze oppas heeft gekozen. */
  private async withShiftEnd<T extends { end_time: string }>(r: T, requestId: string, sitterId: string): Promise<T> {
    const end = await this.svc<string | null>("svc_shift_end", { p_request: requestId, p_sitter: sitterId });
    return end ? { ...r, end_time: end } : r;
  }

  private async handle(type: string, p: Json, now: Date) {
    switch (type) {
      case "request_created": {
        await this.matchAndNotify(p.request_id, now, "nieuw");
        return;
      }
      case "request_changed": {
        if (p.retimed) { await this.matchAndNotify(p.request_id, now, `gewijzigd:${p.at}`); return; }
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: p.request_id, p_booking: null });
        const r = ctx.request;
        const declined = new Set<string>(ctx.declined ?? []);
        const ids = (p.previous as string[]).filter((id) => !declined.has(id));
        await this.notify(ids, msg.verzoekAangepast(r), { requestId: r.id, dedupe: `aangepast:${r.id}:${p.at}` }, now);
        return;
      }
      case "request_open_all": {
        await this.matchAndNotify(p.request_id, now, "rest");
        return;
      }
      case "offer_added": {
        const sitter = (await this.recipients([p.sitter_id])).get(p.sitter_id);
        if (sitter?.guardian_ids.length) await this.notify(sitter.guardian_ids, msg.vrijMoment(sitter.first_name, p.date, p.start_time, p.end_time), {
          dedupe: `vrij_moment:${p.sitter_id}:${p.date}`, isCopy: true,
        }, now);
        return;
      }
      case "request_boost": {
        // Lag het verzoek nog alleen bij de vaste oppassers, dan gaat het nu eerst gewoon naar iedereen die past.
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: p.request_id, p_booking: null });
        if (ctx.request?.regulars_until) {
          await this.svc("svc_hold_request", { p_request: p.request_id, p_until: null });
          await this.matchAndNotify(p.request_id, now, "rest");
        }
        await this.matchAndNotify(p.request_id, now, "spoedoproep", true);
        return;
      }
      case "contact_open": {
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: p.request_id, p_booking: null });
        const r = ctx.request;
        const sitters = [...new Set((ctx.bookings as Json[]).filter((b) => b.status === "bevestigd" || b.status === "afgerond").map((b) => b.sitter_id as string))];
        await this.notify(sitters, msg.contactOpen(r), { requestId: r.id, dedupe: `contact_open:${r.id}` }, now);
        return;
      }
      case "chat_message": {
        const names = (await this.recipients([p.from])).get(p.from);
        const bucket = Math.floor(now.getTime() / 600000); // hooguit één seintje per 10 minuten per gesprek
        await this.notify([p.to], msg.chatBericht(names?.first_name ?? "De ander", p.booking_id), {
          bookingId: p.booking_id, dedupe: `chat:${p.request_id}:${p.to}:${bucket}`,
        }, now);
        return;
      }
      case "response_given": {
        if (p.answer !== "interesse") return;
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: p.request_id, p_booking: null });
        const r = ctx.request;
        await this.notify([r.parent_id], msg.nieuweReactie(r, ctx.names[p.sitter_id], (await this.withShiftEnd(r, r.id, p.sitter_id)).end_time), {
          urgent: r.is_urgent, requestId: r.id, dedupe: `reactie:${r.id}:${p.sitter_id}`,
        }, now);
        return;
      }
      case "booking_proposed": {
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: p.request_id, p_booking: null });
        const r = ctx.request;
        const own = await this.withShiftEnd(r, r.id, p.sitter_id);
        const mine = (ctx.bookings as Json[]).filter((b) => b.sitter_id === p.sitter_id && b.status === "voorgesteld");
        const stamp = mine.map((b) => b.id).sort().join(",").slice(0, 80);
        await this.notify([p.sitter_id], msg.gekozen(own, mine.length), {
          urgent: r.is_urgent, escalateAfterMinutes: r.escalate_after_minutes, requestId: r.id,
          dedupe: `gekozen:${stamp}`, guardianCopy: (child) => msg.gekozenKopie(own, child),
        }, now);
        return;
      }
      case "booking_confirmed": {
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: p.request_id, p_booking: null });
        const r = ctx.request;
        const own = await this.withShiftEnd(r, r.id, p.sitter_id);
        const sitter = (await this.recipients([p.sitter_id])).get(p.sitter_id);
        const stamp = (ctx.bookings as Json[]).filter((b) => b.sitter_id === p.sitter_id && b.status === "bevestigd")
          .map((b) => b.id).sort().join(",").slice(0, 80);
        await this.notify([r.parent_id], msg.bevestigd(own, ctx.names[p.sitter_id]), {
          urgent: r.is_urgent, requestId: r.id, dedupe: `bevestigd:${stamp}`,
        }, now);
        if (sitter?.guardian_ids.length) {
          // De oppas zelf krijgt hier geen bericht (die bevestigde net), de ouder van een tiener wel.
          await this.notify(sitter.guardian_ids, msg.bevestigdKopie(own, sitter.first_name), {
            requestId: r.id, dedupe: `kopie_bevestigd:${stamp}`, isCopy: true,
          }, now);
        }
        if (r.status === "ingevuld") {
          const others = (ctx.interested as string[]).filter((id) => id !== p.sitter_id);
          await this.notify(others, msg.alIngevuld(r), { requestId: r.id, dedupe: `ingevuld:${r.id}` }, now);
        }
        return;
      }
      case "proposal_declined": {
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: p.request_id, p_booking: null });
        const r = ctx.request;
        await this.notify([r.parent_id], msg.voorstelAfgewezen(r, ctx.names[p.sitter_id]), {
          urgent: r.is_urgent, requestId: r.id, dedupe: `afgewezen:${r.id}:${p.sitter_id}:${Date.now()}`,
        }, now);
        return;
      }
      case "booking_cancelled": {
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: null, p_booking: p.booking_id });
        const r = ctx.request, b = ctx.booking;
        if (!b) return;
        const sitter = (await this.recipients([b.sitter_id])).get(b.sitter_id);
        const parties = [b.parent_id, b.sitter_id].filter((id) => id !== p.by);
        // Annuleerde de ouder van de tiener niet zelf? Dan krijgt die een kopie via de tiener.
        // Annuleerde de tiener zelf, dan moet de ouder het ook weten.
        const guardians = (sitter?.guardian_ids ?? []).filter((id) => id !== p.by);
        if (p.by === b.sitter_id && guardians.length) {
          await this.notify(guardians, msg.kopie(msg.geannuleerd(r, b.date, ctx.names[p.by] ?? "Je kind", b.cancel_reason ?? ""), sitter!.first_name), {
            bookingId: b.id, dedupe: `geannuleerd:${b.id}:kopie`, isCopy: true,
          }, now);
        }
        const soon = dayNumber(b.date) - dayNumber(todayLocal(now)) <= 1;
        await this.notify(parties, msg.geannuleerd(r, b.date, ctx.names[p.by] ?? "Iemand", b.cancel_reason ?? ""), {
          urgent: soon, bookingId: b.id, dedupe: `geannuleerd:${b.id}`,
        }, now);
        return;
      }
      case "guardian_declined": {
        const ctx = await this.svc<Json>("svc_booking_context", { p_request: p.request_id, p_booking: null });
        const r = ctx.request;
        await this.notify([p.minor_id], msg.ouderAfgezegd(r, ctx.names[p.by] ?? "Je ouder"), {
          requestId: r.id, dedupe: `ouder_afgezegd:${r.id}:${p.minor_id}`, isCopy: true,
        }, now);
        return;
      }
      case "hours_submitted": {
        const c = await this.svc<Json>("svc_hours_context", { p_booking: p.booking_id });
        const b = c.booking, h = c.hours;
        // De andere kant krijgt bericht (een tiener-oppas krijgt het; diens ouder een kopie).
        const to = p.side === "ouder" ? b.sitter_id : b.parent_id;
        await this.notify([to], msg.urenIngediend(c.names[p.by] ?? "De ander", c.date, h.start_time, h.end_time, Number(h.hours), Number(h.amount)), {
          bookingId: b.id, dedupe: `uren:${b.id}:${h.created_at}`,
        }, now);
        return;
      }
      case "hours_answered": {
        const c = await this.svc<Json>("svc_hours_context", { p_booking: p.booking_id });
        const b = c.booking, h = c.hours;
        const by = c.names[p.by] ?? "De ander";
        const key = `uren_antwoord:${b.id}:${h.answered_at}`;
        if (p.accepted) {
          if (p.by !== b.sitter_id) await this.notify([b.sitter_id], msg.urenBevestigd(by, Number(h.amount), true), { bookingId: b.id, dedupe: key }, now);
          if (p.by !== b.parent_id) await this.notify([b.parent_id], msg.urenBevestigd(by, Number(h.amount), false), { bookingId: b.id, dedupe: key }, now);
        } else {
          await this.notify([h.submitted_by], msg.urenAfgewezen(by, h.answer_note), { bookingId: b.id, dedupe: key }, now);
        }
        return;
      }
      case "minor_registered": {
        const kids = await this.recipients([p.minor_id]);
        await this.notify([p.guardian_id], msg.goedkeuringNodig(kids.get(p.minor_id)?.first_name ?? "Je kind"), {
          dedupe: `goedkeuring:${p.minor_id}`,
        }, now);
        return;
      }
      case "member_joined": {
        const b = await this.budget();
        const admins = b.admins.filter((id) => id !== p.user_id);
        if (admins.length) await this.notify(admins, msg.nieuweAanmelding(p), { dedupe: `aanmelding:${p.user_id}`, alsoEmail: true }, now);
        return;
      }
      case "report_created": {
        const b = await this.budget();
        await this.notify(b.admins, msg.meldingBeheer(), { dedupe: `melding:${now.getTime()}` }, now);
        return;
      }
    }
  }
}
