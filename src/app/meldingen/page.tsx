"use client";
import Link from "next/link";
import { useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Empty, Page, Spinner } from "@/components/ui";
import type { NotificationRow } from "@/lib/types";
import { DEMO } from "@/lib/config";

const CH: Record<string, string> = { push: "Push", email: "E-mail", sms: "Sms", inapp: "In de app" };
const ST: Record<string, string> = { gepland: "Gepland", verzonden: "Verstuurd", gesimuleerd: DEMO ? "Verstuurd (demo)" : "Gesimuleerd", overgeslagen: "Niet nodig", mislukt: "Mislukt" };

export default function Meldingen() {
  return <Gate allowPending><List /></Gate>;
}

function List() {
  const { data } = useRpc<NotificationRow[]>("my_notifications");
  if (!data) return <Spinner />;
  const fmt = (s: string) => new Date(s).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <Page title="Meldingen" back="/">
      <p className="px-1 text-sm text-ink-soft">Wat de app je stuurde, via welk kanaal, en wat nog gepland staat. <Link href="/profiel#meldingen" className="underline">Instellingen aanpassen</Link></p>
      {data.length === 0 ? <Empty>Nog geen meldingen.</Empty> : data.map((n) => (
        <Link key={n.id} href={n.url} className="card block">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-soft"><span>{CH[n.channel] ?? n.channel} · {ST[n.status] ?? n.status}</span><span>{fmt(n.status === "gepland" ? n.scheduled_for : n.sent_at ?? n.created_at)}</span></div>
          <p className="font-semibold">{n.title}</p>
          <p className="text-sm">{n.body}</p>
          {n.reason && <p className="mt-1 text-xs text-ink-soft">{n.reason}</p>}
        </Link>
      ))}
    </Page>
  );
}
