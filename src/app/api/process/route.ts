import { NextResponse } from "next/server";
import { DEMO } from "@/lib/config";
import { serverEngine, userFromRequest } from "@/lib/server/engine";

// Na elke actie in de app: verwerk de outbox (matching + meldingen). Alleen voor ingelogde leden.
export async function POST(req: Request) {
  if (DEMO) return NextResponse.json({ demo: true });
  const { engine, admin } = serverEngine();
  if (!(await userFromRequest(req, admin))) return NextResponse.json({ error: "niet ingelogd" }, { status: 401 });
  await engine.processEvents();
  await engine.sendDue();
  return NextResponse.json({ ok: true });
}
