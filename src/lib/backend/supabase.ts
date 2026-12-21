"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "../config";
import type { Backend } from "./types";

export class SupabaseBackend implements Backend {
  mode = "supabase" as const;
  client: SupabaseClient;
  private uid: string | null = null;

  constructor() {
    this.client = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }

  async init() {
    const { data } = await this.client.auth.getSession();
    this.uid = data.session?.user.id ?? null;
    this.client.auth.onAuthStateChange((_e, s) => { this.uid = s?.user.id ?? null; });
  }

  userId() { return this.uid; }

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

  async signOut() { await this.client.auth.signOut(); this.uid = null; }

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
}
