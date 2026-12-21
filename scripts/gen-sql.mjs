// Zet de SQL-bestanden om naar een TypeScript-module, zodat de demo-modus
// precies hetzelfde schema in de browser (PGlite) kan draaien.
import { readFileSync, writeFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../supabase/${p}`, import.meta.url), "utf8");
const out = `// Automatisch gegenereerd door scripts/gen-sql.mjs. Niet met de hand aanpassen.
export const SHIM_SQL = ${JSON.stringify(read("test/shim.sql"))};
export const SCHEMA_SQL = ${JSON.stringify(read("migrations/0001_schema.sql"))};
export const SEED_SQL = ${JSON.stringify(read("seed.sql"))};
`;
writeFileSync(new URL("../src/lib/db/sql.generated.ts", import.meta.url), out);
console.log("sql.generated.ts bijgewerkt");
