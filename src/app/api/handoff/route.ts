import { NextResponse } from "next/server";
import { DEMO } from "@/lib/config";
import { serverEngine } from "@/lib/server/engine";

// Google-login op iPhone-beginscherm: Google opent daar in een apart venster met een eigen opslag.
// Dat venster zet de login hier neer onder een geheime code die alleen de app kent;
// de app haalt hem één keer op. Na 10 minuten vervalt hij.
const NONCE = /^[A-Za-z0-9_-]{32,128}$/;

export async function POST(req: Request) {
  if (DEMO) return NextResponse.json({ demo: true });
  let body: { action?: string; n?: string; rt?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "ongeldig" }, { status: 400 }); }
  const n = String(body.n ?? "");
  if (!NONCE.test(n)) return NextResponse.json({ error: "ongeldig" }, { status: 400 });
  const { admin } = serverEngine();
  const cutoff = new Date(Date.now() - 10 * 60_000).toISOString();
  await admin.from("login_handoffs").delete().lt("created_at", cutoff);
  if (body.action === "put") {
    const rt = String(body.rt ?? "");
    if (!rt || rt.length > 512) return NextResponse.json({ error: "ongeldig" }, { status: 400 });
    const { error } = await admin.from("login_handoffs").upsert({ nonce: n, refresh_token: rt });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "take") {
    const { data, error } = await admin.from("login_handoffs").delete().eq("nonce", n).gte("created_at", cutoff).select("refresh_token");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ rt: data?.[0]?.refresh_token ?? null }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ error: "ongeldig" }, { status: 400 });
}
