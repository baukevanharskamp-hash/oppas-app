// Draait bij elke productie-build (Vercel) de database-updates die nog niet gedraaid zijn.
// Gebruikt de verbinding die de Vercel-Supabase-koppeling al klaarzet; er hoeft niets met de hand.
// Elke update gaat in één transactie: lukt iets niet, dan verandert er niets en stopt de build,
// zodat er nooit nieuwe code live gaat op een oude database.
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const urls = [process.env.DATABASE_URL, process.env.POSTGRES_URL_NON_POOLING, process.env.POSTGRES_URL].filter(Boolean);
const env = process.env.VERCEL_ENV;

if (!urls.length) { console.log("[database] geen databaseverbinding in de omgeving; updates overgeslagen."); process.exit(0); }
if (env && env !== "production") { console.log(`[database] ${env}-build: updates alleen bij productie.`); process.exit(0); }

// Probeer de verbindingen op volgorde. Lukt geen enkele, dan gaat de build door (met waarschuwing),
// zodat een netwerkstoring de website niet tegenhoudt.
let client = null;
for (const url of urls) {
  const c = new pg.Client({
    connectionString: url.replace(/[?&]sslmode=[^&]*/g, "").replace(/\?$/, ""),
    ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000,
  });
  try { await c.connect(); client = c; break; } catch (e) { console.warn("[database] verbinding mislukt, volgende proberen:", e.message); }
}
if (!client) { console.warn("[database] WAARSCHUWING: geen verbinding; database niet bijgewerkt."); process.exit(0); }
try {
  const done = new Set((await client.query(readFileSync(join(root, "scripts/migrate-bootstrap.sql"), "utf8")))
    .flatMap((r) => (r.rows ?? [])).map((r) => r.name));
  const files = readdirSync(join(root, "supabase/migrations")).filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f)).sort();
  let n = 0;
  for (const f of files) {
    const name = f.replace(/\.sql$/, "");
    if (done.has(name)) continue;
    console.log(`[database] bezig: ${name}`);
    await client.query("begin");
    try {
      await client.query(readFileSync(join(root, "supabase/migrations", f), "utf8"));
      await client.query("insert into public.schema_migrations(name) values ($1)", [name]);
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw new Error(`${name}: ${e.message}`);
    }
    n++;
  }
  console.log(n ? `[database] ${n} update(s) gedraaid; database is bij.` : "[database] database is al bij.");
} catch (e) {
  console.error("[database] update mislukt, er is niets veranderd:", e.message);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}
