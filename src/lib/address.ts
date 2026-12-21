// Adres opzoeken met postcode + huisnummer via de PDOK Locatieserver (BAG, gratis, geen sleutel).
// Het verzoek gaat rechtstreeks van de browser naar PDOK; de app bewaart alleen wat je opslaat.

export interface Address { street: string; city: string; postcode: string; house: string; label: string }

export const normPostcode = (p: string) => p.toUpperCase().replace(/\s/g, "");
export const validPostcode = (p: string) => /^[0-9]{4}[A-Z]{2}$/.test(normPostcode(p));
export const showPostcode = (p: string) => { const n = normPostcode(p); return n.length === 6 ? `${n.slice(0, 4)} ${n.slice(4)}` : n; };

const URL_BASE = "https://api.pdok.nl/bzk/locatieserver/search/v3_1/free";

/** Alle adressen op postcode + huisnummer (met huisletters/toevoegingen). Leeg = niet gevonden. */
export async function lookupAddress(postcode: string, number: string, signal?: AbortSignal): Promise<Address[]> {
  const pc = normPostcode(postcode);
  const nr = parseInt(number, 10);
  if (!validPostcode(pc) || !nr) return [];
  const q = new URLSearchParams();
  q.set("q", `${pc} ${nr}`);
  q.append("fq", "type:adres");
  q.append("fq", `postcode:${pc}`);
  q.append("fq", `huisnummer:${nr}`);
  q.set("fl", "straatnaam woonplaatsnaam postcode huis_nlt weergavenaam");
  q.set("rows", "50");
  const res = await fetch(`${URL_BASE}?${q}`, { signal });
  if (!res.ok) throw new Error("Adreszoeker niet bereikbaar");
  const data = await res.json() as { response?: { docs?: Record<string, string>[] } };
  return (data.response?.docs ?? [])
    .map((d) => ({ street: d.straatnaam, city: d.woonplaatsnaam, postcode: d.postcode, house: d.huis_nlt, label: d.weergavenaam }))
    .sort((a, b) => a.house.localeCompare(b.house, "nl", { numeric: true }));
}
