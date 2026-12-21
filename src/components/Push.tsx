"use client";
import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { DEMO, VAPID_PUBLIC_KEY } from "@/lib/config";
import { useApp } from "./AppProvider";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export function pushSupport(): "ok" | "ios-browser" | "none" {
  if (typeof window === "undefined") return "none";
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "ios-browser";
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? "ok" : "none";
}

/** Pushberichten aanzetten op dit apparaat. */
export async function enablePush(call: (fn: string, args: Record<string, unknown>) => Promise<unknown>): Promise<string> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Je hebt meldingen niet toegestaan. Dat kun je later aanpassen in de instellingen van je telefoon.");
  const reg = await navigator.serviceWorker.ready;
  if (DEMO || !VAPID_PUBLIC_KEY) {
    // Demo: geen pushserver; we registreren een nep-abonnement zodat push als kanaal telt.
    await call("save_push_subscription", { p_endpoint: `demo:${crypto.randomUUID()}`, p_p256dh: "demo", p_auth: "demo" });
    return "Meldingen staan aan (demo: ze verschijnen als melding in de app en op dit apparaat).";
  }
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  await call("save_push_subscription", { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth });
  return "Pushberichten staan aan op dit apparaat.";
}

export function PushPrompt() {
  const { me, backend, act } = useApp();
  const [support, setSupport] = useState<ReturnType<typeof pushSupport>>("none");
  useEffect(() => setSupport(pushSupport()), []);
  if (!me || me.push_count > 0 || !me.contact_channels.includes("push")) return null;
  if (support === "ios-browser") return null; // de beginscherm-uitleg staat al op de startpagina
  if (support === "none") return null;
  return (
    <div className="card flex items-center gap-3">
      <span className="icon-tile bg-violet/12 text-violet"><BellRing size={22} /></span>
      <span className="flex-1 text-sm"><strong>Zet pushberichten aan</strong> zodat je een verzoek niet mist.</span>
      <button className="btn-ink min-h-11 px-4 text-sm" onClick={() => act(() => enablePush((fn, a) => backend.call(fn, a)).then((m) => m), "Meldingen staan aan.")}>Aanzetten</button>
    </div>
  );
}
