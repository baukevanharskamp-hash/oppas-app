import { NextResponse } from "next/server";
import { DEMO } from "@/lib/config";
import { adminClient, appUrl, userFromRequest } from "@/lib/server/engine";
import { createPayment, mollieReady } from "@/lib/server/mollie";

// Start een betaling om reacties op een oppasvraag te ontgrendelen (eerst per stuk, daarna per bundel).
export async function POST(req: Request) {
  if (DEMO) return NextResponse.json({ error: "demo" }, { status: 400 });
  if (!mollieReady()) return NextResponse.json({ error: "Betalen is nog niet ingesteld." }, { status: 503 });
  const admin = adminClient();
  const user = await userFromRequest(req, admin);
  if (!user) return NextResponse.json({ error: "niet ingelogd" }, { status: 401 });
  const { request_id } = (await req.json().catch(() => ({}))) as { request_id?: string };
  if (!request_id || !/^[0-9a-f-]{36}$/.test(request_id)) return NextResponse.json({ error: "onbekend verzoek" }, { status: 400 });

  const { data: r } = await admin.from("requests").select("parent_id").eq("id", request_id).maybeSingle();
  if (!r || r.parent_id !== user.id) return NextResponse.json({ error: "Niet jouw verzoek." }, { status: 403 });
  const { data: offer, error } = await admin.rpc("unlock_offer", { p_user: user.id });
  if (error || !offer) return NextResponse.json({ error: "Kon de prijs niet bepalen." }, { status: 500 });
  const amount = Number(offer.amount), credits = Number(offer.credits);
  if (!(amount > 0)) return NextResponse.json({ error: "Ontgrendelen is gratis." }, { status: 400 });

  const base = appUrl();
  const p = await createPayment({
    amount,
    description: credits > 1 ? `Oppas-app: ${credits} keer zien wie kan oppassen` : "Oppas-app: zien wie kan oppassen",
    redirectUrl: `${base}/afspraken?betaald=1`,
    webhookUrl: `${base}/api/mollie`,
    metadata: { user_id: user.id, request_id },
  });
  const { error: e2 } = await admin.rpc("svc_create_payment",
    { p_id: p.id, p_user: user.id, p_request: request_id, p_amount: amount, p_credits: credits });
  if (e2) return NextResponse.json({ error: "Kon de betaling niet opslaan." }, { status: 500 });
  return NextResponse.json({ checkout: p._links?.checkout?.href });
}
