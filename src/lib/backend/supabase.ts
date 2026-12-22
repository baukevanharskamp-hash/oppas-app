"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../config";
import type { Backend } from "./types";
import { isIosHomeScreenApp } from "../ios";

const LOGIN_AT = "oppas-login-at";
const SESSION_DAYS = 60;

export class SupabaseBackend implements Backend {
  mode = "supabase" as const;
  client: SupabaseClient;
  private uid: string | null = null;
  private email: string | null = null;

  constructor() {
    this.client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }

  async init() {
    const { data } = await this.client.auth.getSession();
    this.uid = data.session?.user.id ?? null;
    this.email = data.session?.user.email ?? null;
    // Je blijft 60 dagen ingelogd op dit apparaat; daarna opnieuw inloggen.
    if (this.uid) {
      const at = Number(localStorage.getItem(LOGIN_AT) ?? 0);
      if (!at) localStorage.setItem(LOGIN_AT, String(Date.now()));
      else if (Date.now() - at > SESSION_DAYS * 86400000) { await this.signOut(); }
    }
    this.client.auth.onAuthStateChange((e, s) => {
      this.uid = s?.user.id ?? null;
      this.email = s?.user.email ?? null;
      if (e === "SIGNED_IN" && !localStorage.getItem(LOGIN_AT)) localStorage.setItem(LOGIN_AT, String(Date.now()));
    });
  }

  userId() { return this.uid; }
  userEmail() { return this.email; }

  async call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await this.client.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as T;
  }

  callAnon<T>(fn: string, args: Record<string, unknown> = {}) { return this.call<T>(fn, args); }

  private async authHeader(): Promise<Record<string, string>> {
    const { data } = await this.client.auth.getSession();
    return data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {};
  }

  async afterWrite() {
    // De server verwerkt de outbox met de service-sleutel. Mislukt dit, dan pakt de cron het op.
    try { await fetch("/api/process", { method: "POST", headers: await this.authHeader() }); } catch { /* */ }
  }

  async signOut() { await this.client.auth.signOut(); this.uid = null; localStorage.removeItem(LOGIN_AT); }

  async deleteAccount() {
    await this.call("delete_my_account");
    const res = await fetch("/api/account", { method: "DELETE", headers: await this.authHeader() });
    if (!res.ok) throw new Error("Je gegevens zijn verwijderd, maar het inlogaccount niet. Neem contact op met de beheerder.");
    await this.client.auth.signOut();
    this.uid = null;
  }

  async sendMagicLink(email: string, next: string, allowCreate: boolean) {
    const { error } = await this.client.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: allowCreate,
        emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    if (error) throw new Error(allowCreate ? error.message : "Dit e-mailadres is (nog) niet bekend. Heb je een uitnodiging?");
  }

  /** De mail bevat een link én een code van 6 cijfers; met de code hoef je niet van app te wisselen. */
  async verifyCode(email: string, code: string) {
    const { data, error } = await this.client.auth.verifyOtp({ email, token: code.replace(/\D/g, ""), type: "email" });
    if (error) throw new Error("Deze code klopt niet of is verlopen. Vraag een nieuwe aan.");
    this.uid = data.user?.id ?? null;
    localStorage.setItem(LOGIN_AT, String(Date.now()));
  }

  /**
   * Inloggen met Google. Geeft true terug als de login hier al rond is (app op iPhone-beginscherm),
   * false als de pagina doorstuurt naar Google.
   */
  async signInWithGoogle(next: string): Promise<boolean> {
    if (isIosHomeScreenApp()) return this.googleViaHandoff();
    const { error } = await this.client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`, queryParams: { prompt: "select_account" } },
    });
    if (error) throw new Error(error.message);
    return false;
  }

  /**
   * Op een iPhone opent Google vanuit de beginscherm-app in een apart venster met een eigen opslag;
   * een login daar komt nooit in de app terecht. Daarom: het venster geeft de login via de server
   * door onder een geheime code die alleen deze app kent, en de app haalt hem op.
   */
  private async googleViaHandoff(): Promise<boolean> {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const nonce = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const back = `${location.origin}/auth/overdracht?n=${nonce}`;
    // Zonder code_challenge geeft Supabase de sessie in het #-deel terug (zie /auth/overdracht).
    const url = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(back)}&prompt=select_account`;
    const w = window.open(url, "_blank");
    if (!w) window.location.href = url;
    const until = Date.now() + 10 * 60_000;
    return new Promise<boolean>((resolve, reject) => {
      let busy = false;
      const stop = () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); window.removeEventListener("focus", tick); };
      const tick = async () => {
        if (busy) return;
        if (Date.now() > until) { stop(); reject(new Error("Inloggen duurde te lang. Probeer het opnieuw.")); return; }
        busy = true;
        try {
          const r = await fetch("/api/handoff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "take", n: nonce }) });
          const { rt } = await r.json() as { rt?: string | null };
          if (rt) {
            stop();
            const { data, error } = await this.client.auth.refreshSession({ refresh_token: rt });
            if (error || !data.session) { reject(new Error("Inloggen is niet gelukt. Probeer het opnieuw.")); return; }
            this.uid = data.session.user.id;
            this.email = data.session.user.email ?? null;
            localStorage.setItem(LOGIN_AT, String(Date.now()));
            resolve(true);
          }
        } catch { /* volgende keer opnieuw */ } finally { busy = false; }
      };
      const timer = setInterval(tick, 2000);
      document.addEventListener("visibilitychange", tick);
      window.addEventListener("focus", tick);
    });
  }
}
