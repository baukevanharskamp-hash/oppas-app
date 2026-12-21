import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as webpush from "web-push";
import { Engine, type Recipient, type OutMessage, type Senders, type SendResult } from "@/lib/engine/engine";
import { SUPABASE_URL, VAPID_PUBLIC_KEY } from "@/lib/config";

const env = (k: string) => process.env[k] ?? "";

export const appUrl = () => env("APP_URL") || (env("VERCEL_PROJECT_PRODUCTION_URL") ? `https://${env("VERCEL_PROJECT_PRODUCTION_URL")}` : "http://localhost:3000");

export function adminClient(): SupabaseClient {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!SUPABASE_URL || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY ontbreekt");
  return createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function escape(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function makeSenders(admin: SupabaseClient): Senders {
  const vapidPrivate = env("VAPID_PRIVATE_KEY");
  const pushReady = !!(VAPID_PUBLIC_KEY && vapidPrivate);
  if (pushReady) webpush.setVapidDetails(env("VAPID_SUBJECT") || "mailto:beheer@example.com", VAPID_PUBLIC_KEY, vapidPrivate);
  const resendKey = env("RESEND_API_KEY");
  const smsReady = env("SMS_PROVIDER") === "twilio" && env("SMS_ENABLED") === "true" && !!env("TWILIO_ACCOUNT_SID");

  return {
    emailAvailable: !!resendKey,

    async push(r: Recipient, m: OutMessage): Promise<SendResult> {
      if (!pushReady) return { status: "overgeslagen", reason: "push niet ingesteld (VAPID)" };
      if (!r.push.length) return { status: "overgeslagen", reason: "geen push-abonnement" };
      let ok = 0;
      for (const s of r.push) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: m.title, body: m.body, url: m.url, settingsUrl: "/profiel#meldingen", tag: m.notificationId }),
            { TTL: 6 * 3600, urgency: "high" });
          ok++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await admin.rpc("svc_delete_push", { p_endpoint: s.endpoint });
        }
      }
      return ok ? { status: "verzonden" } : { status: "mislukt", reason: "geen enkel apparaat bereikt" };
    },

    async email(r: Recipient, m: OutMessage): Promise<SendResult> {
      if (!resendKey) return { status: "overgeslagen", reason: "e-mail niet ingesteld" };
      if (!r.email) return { status: "overgeslagen", reason: "geen e-mailadres" };
      const html = `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1d2a44;max-width:520px">
        <h2 style="margin:0 0 8px">${escape(m.title)}</h2><p>${escape(m.body)}</p>
        <p><a href="${m.absUrl}" style="display:inline-block;background:#ff6b4a;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:600">Bekijken</a></p>
        <p style="font-size:13px;color:#4a5672">Je krijgt dit bericht van de oppas-app van je buurt. <a href="${m.settingsUrl}">Afmelden of meldingen aanpassen</a></p></div>`;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: env("EMAIL_FROM") || "Oppassen in de buurt <onboarding@resend.dev>",
          to: [r.email], subject: m.title, html,
          text: `${m.body}\n\nBekijken: ${m.absUrl}\nAfmelden of meldingen aanpassen: ${m.settingsUrl}`,
          headers: { "List-Unsubscribe": `<${m.settingsUrl}>` },
        }),
      });
      return res.ok ? { status: "verzonden" } : { status: "mislukt", reason: `Resend ${res.status}` };
    },

    async sms(r: Recipient, m: OutMessage, cost: number): Promise<SendResult> {
      if (!smsReady) return { status: "overgeslagen", reason: "sms-dienst niet ingesteld" };
      if (!r.phone) return { status: "overgeslagen", reason: "geen telefoonnummer" };
      const sid = env("TWILIO_ACCOUNT_SID"), token = env("TWILIO_AUTH_TOKEN");
      const body = new URLSearchParams({
        To: r.phone.replace(/^06/, "+316"), From: env("TWILIO_FROM") || "Oppassen",
        Body: `${m.body} ${m.absUrl} (Stop/instellingen: ${m.settingsUrl})`,
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: "POST", body,
        headers: { Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      });
      return res.ok ? { status: "verzonden", cost } : { status: "mislukt", reason: `Twilio ${res.status}` };
    },
  };
}

export function serverEngine() {
  const admin = adminClient();
  const svc = async <T,>(fn: string, args?: Record<string, unknown>) => {
    const { data, error } = await admin.rpc(fn, args ?? {});
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data as T;
  };
  return { engine: new Engine(svc, makeSenders(admin), appUrl()), admin };
}

/** Haalt de gebruiker uit de Authorization-header (Supabase-JWT). */
export async function userFromRequest(req: Request, admin: SupabaseClient) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await admin.auth.getUser(token);
  return data.user ?? null;
}
