import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "supabase");
export const SQL = {
  shim: readFileSync(join(root, "test", "shim.sql"), "utf8"),
  schema: readFileSync(join(root, "migrations", "0001_schema.sql"), "utf8"),
  seed: readFileSync(join(root, "seed.sql"), "utf8"),
};

export async function freshDb(withSeed = true) {
  const db = await PGlite.create();
  await db.exec(SQL.shim);
  await db.exec(SQL.schema);
  if (withSeed) await db.exec(SQL.seed);
  return db;
}

/** Voert sql uit alsof een ingelogde gebruiker (of anon) het via de API doet. */
export async function asUser<T = Record<string, unknown>>(
  db: PGlite, uid: string | null, sql: string, params: unknown[] = [],
): Promise<T[]> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`, [
      uid ? "authenticated" : "anon",
      JSON.stringify(uid ? { sub: uid, role: "authenticated" } : { role: "anon" }),
    ]);
    const r = await tx.query<T>(sql, params);
    return r.rows;
  });
}

export const ID = {
  marieke: "00000000-0000-4000-8000-000000000c01",
  joost: "00000000-0000-4000-8000-000000000c02",
  fatima: "00000000-0000-4000-8000-000000000c03",
  sanne: "00000000-0000-4000-8000-000000000c04",
  pieter: "00000000-0000-4000-8000-000000000c05",
  lotte: "00000000-0000-4000-8000-000000000d01",
  daan: "00000000-0000-4000-8000-000000000d02",
  noor: "00000000-0000-4000-8000-000000000d03",
  ahmed: "00000000-0000-4000-8000-000000000d04",
  ingrid: "00000000-0000-4000-8000-000000000d05",
  ruben: "00000000-0000-4000-8000-000000000d06",
};
