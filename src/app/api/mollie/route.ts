import { NextResponse } from "next/server";
import { adminClient } from "@/lib/server/engine";
import { getPayment, mollieReady } from "@/lib/server/mollie";

// Webhook van Mollie. Mollie stuurt alleen een id; de echte status halen we zelf op bij Mollie,
// dus een nagemaakt verzoek kan niets ontgrendelen.
export async function POST(req: Request) {
  if (!mollieReady()) return new NextResponse("niet ingesteld", { status: 503 });
  const form = await req.formData().catch(() => null);
  const id = String(form?.get("id") ?? "");
  if (!/^tr_[A-Za-z0-9]+$/.test(id)) return new NextResponse("ok");
  const p = await getPayment(id);
  await adminClient().rpc("svc_payment_status", { p_id: p.id, p_status: p.status });
  return new NextResponse("ok");
}
