import { NextResponse } from "next/server";
import { DEMO } from "@/lib/config";
import { adminClient, userFromRequest } from "@/lib/server/engine";
import { getPayment, mollieReady } from "@/lib/server/mollie";

// Na terugkomst van Mollie: status van eigen openstaande betalingen zelf nakijken
// (voor het geval de webhook nog niet binnen is).
export async function POST(req: Request) {
  if (DEMO || !mollieReady()) return NextResponse.json({ ok: false });
  const admin = adminClient();
  const user = await userFromRequest(req, admin);
  if (!user) return NextResponse.json({ error: "niet ingelogd" }, { status: 401 });
  const { data: ids } = await admin.rpc("svc_open_payments", { p_user: user.id });
  let paid = false;
  for (const id of (ids ?? []) as string[]) {
    const p = await getPayment(id);
    if (p.status !== "open" && p.status !== "pending") {
      const { data } = await admin.rpc("svc_payment_status", { p_id: id, p_status: p.status });
      paid = paid || !!data;
    }
  }
  return NextResponse.json({ ok: true, paid });
}
