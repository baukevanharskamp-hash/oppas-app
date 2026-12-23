// Geeft een .ics terug voor één afspraak. De gegevens komen in de body (POST) mee, niet in de url,
// zodat ze niet in logboeken belanden. De server slaat niets op.
import { toIcs, type CalEvent } from "@/lib/domain/calendar";

export async function POST(req: Request) {
  const form = await req.formData();
  const s = (k: string, max = 300) => String(form.get(k) ?? "").slice(0, max);
  const start = new Date(s("start")), end = new Date(s("end"));
  if (isNaN(+start) || isNaN(+end) || end <= start) return new Response("Ongeldige afspraak", { status: 400 });
  const uid = s("uid", 80).replace(/[^A-Za-z0-9-]/g, "");
  const e: CalEvent = { uid: uid || crypto.randomUUID(), title: s("title", 120) || "Oppassen", start, end,
    location: s("location") || undefined, description: s("description", 600) || undefined, url: "https://oppasmuiden.nl/afspraken" };
  return new Response(toIcs(e), { headers: {
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": `inline; filename="oppassen-${start.toISOString().slice(0, 10)}.ics"`,
    "Cache-Control": "no-store",
  } });
}
