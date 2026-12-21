// RPC-laag voor PGlite (demo-modus en tests). Bootst supabase.rpc() na:
// named arguments, als ingelogde gebruiker (RLS aan) of als service (RLS uit).
import type { PGlite, Transaction } from "@electric-sql/pglite";

interface Sig { names: string[]; types: string[] }

export class PgliteRpc {
  private sigs = new Map<string, Sig>();
  constructor(public db: PGlite) {}

  async loadSignatures() {
    const r = await this.db.query<{ proname: string; names: string[] | null; types: string }>(`
      select p.proname, p.proargnames as names,
             array_to_string(array(select format_type(t, null) from unnest(p.proargtypes) t), '|') as types
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`);
    this.sigs.clear();
    for (const row of r.rows) {
      this.sigs.set(row.proname, { names: row.names ?? [], types: row.types ? row.types.split("|") : [] });
    }
  }

  private build(fn: string, args: Record<string, unknown>) {
    const sig = this.sigs.get(fn);
    if (!sig) throw new Error(`Onbekende functie ${fn}`);
    const parts: string[] = [];
    const params: unknown[] = [];
    for (const [k, v] of Object.entries(args)) {
      const i = sig.names.indexOf(k);
      if (i < 0) throw new Error(`Onbekend argument ${k} voor ${fn}`);
      const type = sig.types[i];
      params.push(toParam(v, type));
      parts.push(`${k} => $${params.length}::${type}`);
    }
    return { sql: `select public.${fn}(${parts.join(", ")}) as r`, params };
  }

  /** Als ingelogde gebruiker (of anon bij null): RLS en rechten gelden. */
  async asUser<T>(uid: string | null, fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { sql, params } = this.build(fn, args);
    return this.db.transaction(async (tx: Transaction) => {
      await tx.query(`select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`, [
        uid ? "authenticated" : "anon",
        JSON.stringify(uid ? { sub: uid, role: "authenticated" } : { role: "anon" }),
      ]);
      const r = await tx.query<{ r: T }>(sql, params);
      return r.rows[0]?.r as T;
    });
  }

  /** Als de server (service_role): voor de svc_-functies. */
  async asService<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { sql, params } = this.build(fn, args);
    return this.db.transaction(async (tx: Transaction) => {
      await tx.query(`select set_config('role', 'service_role', true), set_config('request.jwt.claims', '{"role":"service_role"}', true)`);
      const r = await tx.query<{ r: T }>(sql, params);
      return r.rows[0]?.r as T;
    });
  }
}

function toParam(v: unknown, type: string): unknown {
  if (v === null || v === undefined) return null;
  if (type.endsWith("[]")) {
    const arr = v as unknown[];
    return "{" + arr.map((x) => (x === null ? "NULL" : `"${String(x).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)).join(",") + "}";
  }
  if (type === "jsonb" || type === "json") return JSON.stringify(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}
