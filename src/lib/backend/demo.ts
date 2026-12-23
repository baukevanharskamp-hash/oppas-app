"use client";
// Demo-modus: de echte database (zelfde SQL, zelfde RLS) draait met PGlite in je browser.
// Meldingen worden niet echt verstuurd maar wel gelogd, en voor wie je "bent" verschijnen
// ze als melding in de app (en als systeemmelding als je dat toestaat).
import type { PGlite } from "@electric-sql/pglite";
import { PgliteRpc } from "../db/pglite-rpc";
import { Engine, type Senders } from "../engine/engine";
import type { Backend, Persona } from "./types";

const DB_NAME = "oppas-demo-v3";
const PERSONA_KEY = "oppas-demo-persona";

export class DemoBackend implements Backend {
  mode = "demo" as const;
  private db!: PGlite;
  private rpc!: PgliteRpc;
  private engine!: Engine;
  private uid: string | null = null;
  onLocalNotification?: Backend["onLocalNotification"];

  async init() {
    const { PGlite } = await import("@electric-sql/pglite");
    try {
      this.db = await PGlite.create(`idb://${DB_NAME}`);
    } catch {
      this.db = await PGlite.create(); // bv. privévenster zonder IndexedDB
    }
    const exists = await this.db.query<{ t: string | null }>(`select to_regclass('public.profiles')::text as t`);
    if (!exists.rows[0]?.t) {
      const { SHIM_SQL, SCHEMA_SQL, SEED_SQL } = await import("../db/sql.generated");
      await this.db.exec(SHIM_SQL);
      await this.db.exec(SCHEMA_SQL);
      await this.db.exec(SEED_SQL);
    }
    this.rpc = new PgliteRpc(this.db);
    await this.rpc.loadSignatures();
    const senders: Senders = {
      emailAvailable: true,
      push: async (r, m) => {
        if (r.id === this.uid) this.onLocalNotification?.({ title: m.title, body: m.body, url: m.url });
        return { status: "gesimuleerd", reason: "demo: pushbericht" };
      },
      email: async () => ({ status: "gesimuleerd", reason: "demo: e-mail niet echt verstuurd" }),
      sms: async (_r, _m, cost) => ({ status: "gesimuleerd", reason: "demo: sms niet echt verstuurd", cost }),
    };
    this.engine = new Engine((fn, args) => this.rpc.asService(fn, args), senders, location.origin);
    try { this.uid = localStorage.getItem(PERSONA_KEY); } catch { /* geen opslag */ }
    if (this.uid) {
      const ok = await this.db.query(`select 1 from auth.users where id = $1`, [this.uid]);
      if (!ok.rows.length) this.setPersona(null);
    }
    await this.engine.tick();
    // In het echt draait er elke 5 minuten een ronde op de server; hier zolang de demo openstaat.
    setInterval(() => { this.engine.tick().catch(() => {}); }, 5 * 60000);
  }

  userId() { return this.uid; }

  async call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    return this.rpc.asUser<T>(this.uid, fn, args);
  }

  async callAnon<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    return this.rpc.asUser<T>(null, fn, args);
  }

  async afterWrite() {
    await this.engine.processEvents();
    await this.engine.sendDue();
  }

  async signOut() { this.setPersona(null); }

  async deleteAccount() {
    await this.call("delete_my_account");
    if (this.uid) await this.db.query(`delete from auth.users where id = $1`, [this.uid]);
    this.setPersona(null);
  }

  async personas(): Promise<Persona[]> {
    const r = await this.db.query<Persona>(`
      select p.id, p.first_name, p.status, public.member_age(p.id) as age,
        concat_ws(' · ', case when p.is_admin then 'beheerder' end, case when p.is_parent then 'ouder' end,
                  case when p.is_sitter then 'oppas' end) as roles
      from public.profiles p order by p.is_admin desc, p.is_parent desc, p.first_name`);
    return r.rows;
  }

  setPersona(id: string | null) {
    this.uid = id;
    try { if (id) localStorage.setItem(PERSONA_KEY, id); else localStorage.removeItem(PERSONA_KEY); } catch { /* */ }
  }

  async createDemoUser() {
    const r = await this.db.query<{ id: string }>(`insert into auth.users default values returning id`);
    this.setPersona(r.rows[0].id);
    return r.rows[0].id;
  }

  /** Spoel de tijd vooruit om spoedregel, herinneringen en feedbackvragen te zien. */
  async timeTravel(minutes: number) {
    await this.engine.tick(new Date(Date.now() + minutes * 60000));
  }

  async reset() {
    this.setPersona(null);
    await this.db.close();
    await new Promise<void>((res) => {
      const req = indexedDB.deleteDatabase(`/pglite/${DB_NAME}`);
      req.onsuccess = req.onerror = req.onblocked = () => res();
    });
  }
}
