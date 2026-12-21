"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../config";
import type { Backend } from "./types";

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

  async startPayment(requestId: string) {
    const res = await fetch("/api/betalen", { method: "POST", headers: { ...(await this.authHeader()), "Content-Type": "application/json" }, body: JSON.stringify({ request_id: requestId }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.checkout) throw new Error(data.error || "Betalen lukt nu even niet.");
    return data.checkout as string;
  }

  async checkPayments() {
    try {
      const res = await fetch("/api/betalen/check", { method: "POST", headers: await this.authHeader() });
      return !!(await res.json()).paid;
    } catch { return false; }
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

  async signInWithGoogle(next: string) {
    const { error } = await this.client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}`, queryParams: { prompt: "select_account" } },
    });
    if (error) throw new Error(error.message);
  }
}
