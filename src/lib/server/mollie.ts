import "server-only";
// Mollie (iDEAL e.d.). Alleen op de server; de sleutel staat in MOLLIE_API_KEY.
const API = "https://api.mollie.com/v2";
const key = () => process.env.MOLLIE_API_KEY ?? "";
export const mollieReady = () => !!key();

export interface MolliePayment { id: string; status: string; _links?: { checkout?: { href: string } } }

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Mollie ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json() as Promise<T>;
}

export function createPayment(p: { amount: number; description: string; redirectUrl: string; webhookUrl: string; metadata: Record<string, string> }) {
  return call<MolliePayment>("/payments", {
    method: "POST",
    body: JSON.stringify({
      amount: { currency: "EUR", value: p.amount.toFixed(2) },
      description: p.description, redirectUrl: p.redirectUrl, webhookUrl: p.webhookUrl, metadata: p.metadata,
    }),
  });
}

export const getPayment = (id: string) => call<MolliePayment>(`/payments/${encodeURIComponent(id)}`);
