import { NextResponse, connection } from "next/server";
import { DEMO } from "@/lib/config";
import { serverEngine } from "@/lib/server/engine";

// Elke 5 minuten aanroepen (Supabase pg_cron of een gratis externe cron, zie README):
// outbox, spoedregel (volgend kanaal), herinneringen en feedbackvragen.
export async function GET(req: Request) {
  await connection();
  if (DEMO) return NextResponse.json({ demo: true });
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const q = new URL(req.url).searchParams.get("secret");
  if (!secret || (auth !== `Bearer ${secret}` && q !== secret)) return NextResponse.json({ error: "geen toegang" }, { status: 401 });
  const { engine } = serverEngine();
  await engine.tick();
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}
