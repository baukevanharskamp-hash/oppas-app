"use client";
import Link from "next/link";
import { BellRing, CalendarHeart, ChevronRight, Clock3, Eye, ShieldCheck, Zap } from "lucide-react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { ChildCard, GuardianDecline, watchStatus } from "@/components/Guardian";
import { Avatar, Empty, Page, Section } from "@/components/ui";
import { LEGAL_END_WEEKDAY, endsWithinLimit } from "@/lib/domain/matching";
import { formatSlot, relativeDay } from "@/lib/domain/time";

interface ChildReq {
  id: string; kind: string; start_date: string; start_time: string; end_time: string; status: string; is_urgent: boolean;
  children_count: number; parent_first_name: string; parent_photo_url?: string | null; street: string; fit_count: number; total_count: number;
  answer: string | null; proposed: boolean; confirmed: boolean;
}
interface ChildOverview {
  minor_id: string; first_name: string; photo_url?: string | null; status: string; approved: boolean; age: number;
  max_end_weekday: string; max_end_weekend: string; requests: ChildReq[]; upcoming_count: number;
}

export default function KinderenPage() {
  return <Gate><Kinderen /></Gate>;
}

function Kinderen() {
  const { me } = useApp();
  const { data } = useRpc<ChildOverview[]>("guardian_overview");
  if (!me) return null;
  return (
    <Page title="Meekijken" subtitle="Jouw oppassende kinderen" back="/">
      <div className="card flex gap-4 border-violet/25 bg-violet/8">
        <span className="icon-tile bg-violet text-white"><ShieldCheck size={22} /></span>
        <div className="space-y-1 text-sm">
          <p className="text-[15px] font-bold">Jij houdt het overzicht</p>
          <p className="text-ink-soft">Je krijgt een kopie van elk bericht aan je kind. Jij bepaalt de eindtijden, kunt per verzoek afzeggen, afspraken annuleren en het account pauzeren. Je ziet de contactgegevens van de andere ouder zodra een afspraak is bevestigd.</p>
        </div>
      </div>
      {!data ? <div className="skeleton h-40" /> : data.length === 0 ? (
        <Empty icon={<Eye size={22} />}>Je hebt nog geen kind gekoppeld. Maak bij Profiel een uitnodiging voor je kind (13 tot 18).</Empty>
      ) : data.map((c) => {
        const meChild = me.children.find((x) => x.minor_id === c.minor_id);
        const open = c.requests.filter((r) => !r.confirmed);
        return (
          <div key={c.minor_id} className="space-y-4">
            <div className="flex items-center gap-3 px-1">
              <Avatar name={c.first_name} url={c.photo_url} size={52} />
              <div className="flex-1">
                <p className="text-xl font-extrabold tracking-tight">{c.first_name} <span className="font-semibold text-ink-soft">· {c.age}</span></p>
                <p className="text-sm text-ink-soft">{c.approved ? (c.status === "paused" ? "Gepauzeerd door de beheerder" : "Actief als oppas") : "Wacht op jouw goedkeuring"}</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Stat Icon={BellRing} value={String(open.length)} label="verzoeken" tone="bg-coral/12 text-coral" />
              <Stat Icon={CalendarHeart} value={String(c.upcoming_count)} label="afspraken" tone="bg-mint/14 text-mint" />
              <Stat Icon={Clock3} value={c.age < 16 && endsWithinLimit("12:00", LEGAL_END_WEEKDAY, c.max_end_weekday) ? LEGAL_END_WEEKDAY : c.max_end_weekday.slice(0, 5)} label="uiterlijk thuis" tone="bg-violet/12 text-violet" />
            </div>

            <Section title={`Verzoeken aan ${c.first_name}`}>
              {c.requests.length === 0 ? <Empty>Er zijn nu geen verzoeken voor {c.first_name}.</Empty> : c.requests.map((r) => {
                const [label, cls] = watchStatus({ first_name: c.first_name, answer: r.answer, proposed: r.proposed, confirmed: r.confirmed });
                return (
                  <div key={r.id} className="card space-y-3">
                    <Link href={`/verzoek/${r.id}`} className="flex items-center gap-3">
                      <Avatar name={r.parent_first_name} url={r.parent_photo_url} />
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2 font-bold">{relativeDay(r.start_date)} · {formatSlot(r.start_time, r.end_time)}
                          {r.is_urgent && <span className="badge bg-coral text-white"><Zap size={12} />Spoed</span>}</span>
                        <span className="block text-sm text-ink-soft">{r.parent_first_name}, {r.street} · {r.children_count} {r.children_count === 1 ? "kind" : "kinderen"}{r.kind === "wekelijks" ? ` · elke week (${r.fit_count}/${r.total_count})` : ""}</span>
                      </span>
                      <ChevronRight size={20} className="text-ink-soft" />
                    </Link>
                    <span className={`badge ${cls}`}>{label}</span>
                    {r.confirmed ? <Link href="/afspraken" className="btn-ghost min-h-11 w-full text-sm">Afspraak en contactgegevens</Link>
                      : r.answer !== "afgewezen" && r.status === "open" && <GuardianDecline requestId={r.id} minorId={c.minor_id} name={c.first_name} />}
                  </div>
                );
              })}
            </Section>

            {meChild && <Section title="Instellingen"><ChildCard c={meChild} /></Section>}
          </div>
        );
      })}
    </Page>
  );
}

function Stat({ Icon, value, label, tone }: { Icon: React.ComponentType<{ size?: number }>; value: string; label: string; tone: string }) {
  return (
    <div className="card flex flex-col gap-2 p-3">
      <span className={`icon-tile h-9 w-9 rounded-xl ${tone}`}><Icon size={17} /></span>
      <span><span className="block text-lg font-extrabold leading-none">{value}</span><span className="text-xs text-ink-soft">{label}</span></span>
    </div>
  );
}
