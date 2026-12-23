// Meldingen plannen: welk kanaal, wanneer, en wanneer het volgende kanaal (spoedregel).
import { localParts, zonedToUtc, addDays } from "./time";

export type Channel = "push" | "email" | "sms";
export const QUIET_START = 22 * 60 + 30; // 22:30
export const QUIET_END = 7 * 60 + 30; // 07:30

export function isQuiet(at: Date): boolean {
  const { minutes } = localParts(at);
  return minutes >= QUIET_START || minutes < QUIET_END;
}

/** Eerstvolgende 07:30 Nederlandse tijd na (of op) dit moment. */
export function quietEnd(at: Date): Date {
  const { date, minutes } = localParts(at);
  const day = minutes >= QUIET_START ? addDays(date, 1) : date;
  return zonedToUtc(day, "07:30");
}

export interface RecipientInfo {
  id: string;
  channels: Channel[];
  email: string;
  phone: string;
  is_minor: boolean;
  push: unknown[];
}

export interface ChannelAvailability {
  email: boolean; // e-mail is ingesteld (of demo)
  sms: boolean; // sms aan door beheerder en binnen de limiet
}

export interface PlanOptions {
  now: Date;
  urgent: boolean;
  /** Spoedregel: na zoveel minuten zonder reactie het volgende kanaal. null = geen escalatie. */
  escalateAfterMinutes: number | null;
}

export interface PlannedDelivery { channel: Channel; at: Date; step: number }

export function usableChannels(r: RecipientInfo, avail: ChannelAvailability): Channel[] {
  return r.channels.filter((c) =>
    c === "push" ? r.push.length > 0 :
    c === "email" ? avail.email && !!r.email :
    c === "sms" ? avail.sms && !!r.phone : false);
}

/** Schuift een moment op tot na de stille uren als dat moet. */
export function respectQuiet(at: Date, urgent: boolean, isMinor: boolean): Date {
  if (!isQuiet(at)) return at;
  if (urgent && !isMinor) return at; // spoed mag door stille uren, maar nooit naar minderjarigen
  return quietEnd(at);
}

/**
 * Het plan voor één ontvanger. Zonder escalatie alleen het eerste kanaal;
 * met escalatie elk volgend kanaal N minuten later (vervalt als er al gereageerd is).
 */
export function planDeliveries(r: RecipientInfo, avail: ChannelAvailability, o: PlanOptions): PlannedDelivery[] {
  const chans = usableChannels(r, avail);
  if (!chans.length) return [];
  const first = respectQuiet(o.now, o.urgent, r.is_minor);
  if (o.escalateAfterMinutes == null) return [{ channel: chans[0], at: first, step: 0 }];
  const out: PlannedDelivery[] = [];
  let at = first;
  chans.forEach((channel, step) => {
    if (step > 0) at = respectQuiet(new Date(at.getTime() + o.escalateAfterMinutes! * 60000), o.urgent, r.is_minor);
    out.push({ channel, at, step });
  });
  return out;
}

/**
 * Tot wanneer een verzoek alleen bij de vaste oppassers ligt. De stille uren tellen niet als wachttijd,
 * en we wachten hooguit de helft van de tijd die er nog is tot het oppassen begint.
 */
export function holdUntil(now: Date, minutes: number, startsAt: Date, urgent: boolean): Date {
  const from = respectQuiet(now, urgent, false);
  let until = new Date(from.getTime() + minutes * 60000);
  if (!urgent && isQuiet(until)) until = new Date(quietEnd(until).getTime() + 30 * 60000);
  const half = new Date(now.getTime() + Math.max(0, startsAt.getTime() - now.getTime()) / 2);
  return until < half ? until : half;
}

/** Of er nog sms verstuurd mag worden deze maand. */
export function smsAllowed(b: { enabled: boolean; limit: number; cost: number; spent: number }): boolean {
  return b.enabled && b.spent + b.cost <= b.limit + 1e-9;
}
