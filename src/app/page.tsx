"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Avatar, Empty, Page, Section, StatusBadge } from "@/components/ui";
import { PushPrompt } from "@/components/Push";
import { formatSlot, relativeDay, todayLocal } from "@/lib/domain/time";
import type { Booking, RequestRow, Occurrence } from "@/lib/types";
import { DEMO } from "@/lib/config";

export default function Home() {
  return <Gate><Dashboard /></Gate>;
}

interface InboxItem { request: RequestRow; fit_count: number; total_count: number; over_budget: boolean; my_answer: string | null; proposed: boolean }

function Dashboard() {
  const { me } = useApp();
  const today = todayLocal();
  const inbox = useRpc<InboxItem[]>(me?.is_sitter ? "sitter_inbox" : null);
  const mine = useRpc<(RequestRow & { occurrences: Occurrence[]; interest_count: number; matched_count: number })[]>(me?.is_parent ? "my_requests" : null);
  const bookings = useRpc<Booking[]>("my_bookings");
  const [standalone, setStandalone] = useState(true);
  useEffect(() => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
  }, []);
  if (!me) return null;

  const upcoming = (bookings.data ?? []).filter((b) => b.date >= today && (b.status === "bevestigd" || b.status === "voorgesteld")).slice(0, 3);
  const openReqs = (mine.data ?? []).filter((r) => r.status === "open" && r.occurrences?.some((o) => o.date >= today && o.status === "open"));
  const pendingKids = me.children.filter((c) => !c.approved);
  const todo = (inbox.data ?? []).filter((i) => i.proposed || !i.my_answer);

  return (
    <Page title={`Hoi ${me.first_name}`} subtitle={`${me.settings.wijk} · ${me.street}`} action={DEMO ? <Link href="/meldingen" className="chip text-xs">Meldingen</Link> : <Link href="/meldingen" className="chip text-xs">🔔</Link>}>

      {pendingKids.map((c) => (
        <Link key={c.minor_id} href="/profiel#kinderen" className="card block border-2 border-sun">
          <strong>{c.first_name} wil oppassen.</strong> Keur het account goed en stel de eindtijden in →
        </Link>
      ))}
      {me.is_admin && <Link href="/beheer" className="card flex items-center justify-between"><span><strong>Beheer</strong><span className="block text-sm text-ink-soft">Uitnodigingen, straten, meldingen, sms</span></span><span>›</span></Link>}
      {!standalone && <Link href="/installeren" className="card block bg-sky text-sm"><strong>Zet de app op je beginscherm</strong> zodat meldingen goed aankomen. Op iPhone werken pushberichten alleen zo. →</Link>}
      <PushPrompt />

      {me.is_parent && (
        <Link href="/verzoek/nieuw" className="flex items-center gap-4 rounded-3xl bg-coral p-5 text-white shadow-md active:scale-[.99]">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/20 text-3xl">+</span>
          <span><span className="block text-xl font-bold">Oppas vragen</span><span className="text-sm opacity-90">In drie tikken geregeld</span></span>
        </Link>
      )}

      {me.is_sitter && (
        <Section title="Verzoeken voor jou">
          {inbox.loading ? null : todo.length === 0 ? <Empty>Geen nieuwe verzoeken. Je krijgt een melding als iemand je nodig heeft die bij je beschikbaarheid past.</Empty> :
            todo.map((i) => (
              <Link key={i.request.id} href={`/verzoek/${i.request.id}`} className="card flex gap-3">
                <Avatar name={i.request.parent_first_name ?? "?"} />
                <span className="flex-1">
                  <span className="flex items-center gap-2 font-semibold">{relativeDay(i.request.start_date)} {formatSlot(i.request.start_time, i.request.end_time)}
                    {i.request.is_urgent && <span className="badge bg-coral text-white">Spoed</span>}</span>
                  <span className="block text-sm text-ink-soft">{i.request.parent_first_name}, {i.request.street} · {i.request.children_count} {i.request.children_count === 1 ? "kind" : "kinderen"}
                    {i.request.kind === "wekelijks" ? ` · elke week (jij kunt ${i.fit_count}/${i.total_count})` : ""}</span>
                  {i.proposed ? <span className="badge mt-1 bg-sun">Je bent gekozen, bevestig je?</span> : <span className="mt-1 block text-sm font-semibold text-coral">Kun jij? →</span>}
                </span>
              </Link>
            ))}
        </Section>
      )}

      {me.is_parent && openReqs.length > 0 && (
        <Section title="Jouw open verzoeken">
          {openReqs.map((r) => (
            <Link key={r.id} href={`/verzoek/${r.id}`} className="card flex items-center justify-between gap-3">
              <span>
                <span className="block font-semibold">{relativeDay(r.start_date)} {formatSlot(r.start_time, r.end_time)}{r.kind === "wekelijks" ? " · wekelijks" : ""}</span>
                <span className="text-sm text-ink-soft">{r.interest_count > 0 ? `${r.interest_count} ${r.interest_count === 1 ? "reactie" : "reacties"}, kies iemand` : r.matched_count > 0 ? `${r.matched_count} passende oppassers gevraagd` : "Nog niemand die past. Probeer een ander tijdstip of budget."}</span>
              </span>
              {r.interest_count > 0 ? <span className="badge bg-coral text-white">{r.interest_count}</span> : <span>›</span>}
            </Link>
          ))}
        </Section>
      )}

      <Section title="Komende afspraken">
        {bookings.loading ? null : upcoming.length === 0 ? <Empty>Nog geen afspraken.</Empty> : upcoming.map((b) => {
          const other = b.role === "ouder" ? b.sitter : b.parent;
          return (
            <Link key={b.id} href="/afspraken" className="card flex items-center gap-3">
              <Avatar name={other.first_name} />
              <span className="flex-1"><span className="block font-semibold">{relativeDay(b.date)} {formatSlot(b.start_time, b.end_time)}</span>
                <span className="text-sm text-ink-soft">{b.role === "ouder" ? `${b.sitter.first_name} past op` : b.role === "oppas" ? `Oppassen bij ${b.parent.first_name}` : `${b.sitter.first_name} past op bij ${b.parent.first_name}`}</span></span>
              <StatusBadge status={b.status} />
            </Link>
          );
        })}
      </Section>
    </Page>
  );
}
