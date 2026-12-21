import { PgliteRpc } from "@/lib/db/pglite-rpc";
import { Engine, type Senders, type SendResult } from "@/lib/engine/engine";
import { freshDb } from "./pg";

export async function setup() {
  const db = await freshDb();
  // Ontgrendelen staat in de meeste tests uit; tests/fees.test.ts zet het aan.
  await db.query("update app_settings set unlock_price_eur = 0");
  const rpc = new PgliteRpc(db);
  await rpc.loadSignatures();
  const sent: { channel: string; to: string; title: string }[] = [];
  const ok = (channel: string) => async (r: { id: string }, m: { title: string }): Promise<SendResult> => {
    sent.push({ channel, to: r.id, title: m.title });
    return { status: "gesimuleerd", cost: channel === "sms" ? 0.09 : 0 };
  };
  const senders: Senders = { emailAvailable: true, push: ok("push"), email: ok("email"), sms: ok("sms") };
  const engine = new Engine((fn, args) => rpc.asService(fn, args), senders, "https://oppas.test");
  return { db, rpc, engine, sent, as: <T>(uid: string | null, fn: string, args?: Record<string, unknown>) => rpc.asUser<T>(uid, fn, args) };
}
