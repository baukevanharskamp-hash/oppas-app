"use client";
import { FeeCards } from "@/components/Fees";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Eye, Bell, CalendarHeart, NotebookPen, ChevronRight, Clock3, Inbox, PauseCircle, Plus, Settings2, Smartphone, Sparkles, UserCheck, Users, Zap } from "lucide-react";
import { useApp, useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { WelcomeInfo } from "@/components/WelcomeInfo";
import { Avatar, Empty, IconButton, Page, Section, StatusBadge } from "@/components/ui";
import { MyOffers, OpenOffers } from "@/components/Offers";
import { useBookingsWithEnd } from "@/components/ShiftEnd";
import { PushPrompt } from "@/components/Push";
import { formatSlot, relativeDay, slotInstants, todayLocal } from "@/lib/domain/time";
import type { Booking, RequestRow, Occurrence } from "@/lib/types";

export default function Home() {
  return <Gate><Dashboard /></Gate>;
}

interface InboxItem { request: RequestRow; fit_count: number; total_count: number; over_budget: boolean; my_answer: string | null; proposed: boolean }

function countdown(b: Booking): string {
  const ms = slotInstants(b.date, b.start_time, b.end_time).start.getTime() - Date.now();
  if (ms <= 0) return "nu bezig";
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return `over ${Math.max(1, Math.round(ms / 60_000))} min`;
  if (h < 48) return `over ${h} uur`;
  return `over ${Math.round(h / 24)} dagen`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 6 ? "Goedenacht" : h < 12 ? "Goedemorgen" : h < 18 ? "Goedemiddag" : "Goedenavond";
}

function Dashboard() {
  const { me, mode } = useApp();
  const today = todayLocal();
  const inbox = useRpc<InboxItem[]>(me?.is_sitter && mode === "oppas" ? "sitter_inbox" : null);
  const mine = useRpc<(RequestRow & { occurrences: Occurrence[]; interest_count: number; matched_count: number })[]>(me?.is_parent && mode === "ouder" ? "my_requests" : null);
  const rawBookings = useRpc<Booking[]>("my_bookings");
  const bookings = { ...rawBookings, data: useBookingsWithEnd(rawBookings.data) };
  const [standalone, setStandalone] = useState(true);
  useEffect(() => {
    setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);
  }, []);
  if (!me) return null;

  const upcoming = (bookings.data ?? []).filter((b) => b.date >= today && (b.status === "bevestigd" || b.status === "voorgesteld")
    && (mode === "oppas" ? b.role === "oppas" : b.role !== "oppas")).slice(0, 4);
  const isParent = mode === "ouder" && me.is_parent, isSitter = mode === "oppas" && me.is_sitter;
  const watcher = !me.is_parent && !me.is_sitter;
  const openReqs = (mine.data ?? []).filter((r) => r.status === "open" && r.occurrences?.some((o) => o.date >= today && o.status === "open"));
  const pendingKids = me.children.filter((c) => !c.approved);
  const todo = (inbox.data ?? []).filter((i) => i.proposed || !i.my_answer);
  const [next, ...later] = upcoming;
  const nextOther = next ? (next.role === "ouder" ? next.sitter : next.parent) : null;

  return (
    <Page wide title={me.first_name} subtitle={`${greeting()} · ${me.street}`}
      action={<div className="flex items-center gap-2">
        <IconButton href="/meldingen" label="Meldingen" dot={todo.length > 0 || pendingKids.length > 0}><Bell size={20} /></IconButton>
        <Link href="/profiel" aria-label="Profiel" className="pressable"><Avatar name={me.first_name} url={me.photo_url} size={44} /></Link>
      </div>}>

      {me.away_until && (
        <Link href="/profiel#pauze" className="card pressable mb-5 flex items-center gap-3 text-sm">
          <PauseCircle size={22} className="shrink-0" aria-hidden />
          <span className="flex-1">Je account staat op pauze tot <strong>{new Date(me.away_until).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long" })}</strong>. Je krijgt geen nieuwe oppasverzoeken.</span>
          <ChevronRight size={18} aria-hidden />
        </Link>
      )}
      <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
      <div className="space-y-5 lg:space-y-3">
      {/* Op de computer staan twee kolommen naast elkaar: geef de linker dezelfde kop, dan lijnen ze uit. */}
      <h2 className="hidden px-1 text-[17px] font-extrabold tracking-tight lg:block">{isParent || watcher ? "Regelen" : "Snel naar"}</h2>
      <div className="space-y-5">
      {/* Volgende afspraak als hero */}
      {next && nextOther && (
        <Link href="/afspraken" className="pressable grad-night relative block overflow-hidden rounded-[22px] border-[2.5px] border-ink p-6 text-white shadow-[var(--shadow)]">
          <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full border-[3px] border-ink bg-sun" aria-hidden />
          <div className="relative">
            <div className="flex items-center justify-between">
              <span className="badge bg-white/15 text-white backdrop-blur"><Clock3 size={13} /> {countdown(next)}</span>
              {next.status === "voorgesteld" && <span className="badge bg-sun text-ink">Wacht op bevestiging</span>}
            </div>
            <p className="mt-5 text-[15px] font-semibold text-white/65">Volgende afspraak</p>
            <p className="text-[34px] font-extrabold leading-none tracking-[-0.04em]">{relativeDay(next.date)}</p>
            <p className="mt-1 text-xl font-bold text-white/90">{formatSlot(next.start_time, next.end_time)}</p>
            <div className="mt-5 flex items-center gap-3 rounded-[20px] bg-white/10 p-3 backdrop-blur">
              <Avatar name={nextOther.first_name} url={nextOther.photo_url} size={40} />
              <span className="flex-1 text-[15px] font-semibold">{next.role === "ouder" ? `${next.sitter.first_name} past op` : next.role === "oppas" ? `Oppassen bij ${next.parent.first_name}` : `${next.sitter.first_name} past op bij ${next.parent.first_name}`}</span>
              <ChevronRight size={20} className="text-white/60" />
            </div>
          </div>
        </Link>
      )}

      {pendingKids.map((c) => (
        <Link key={c.minor_id} href="/kinderen" className="pressable card flex items-center gap-4 border-sun/50 bg-sun/10">
          <span className="icon-tile bg-sun text-ink"><UserCheck size={22} /></span>
          <span className="flex-1"><span className="block font-bold">{c.first_name} wil oppassen</span><span className="text-sm text-ink-soft">Keur het account goed en stel eindtijden in</span></span>
          <ChevronRight size={20} className="text-ink-soft" />
        </Link>
      ))}

      {isParent && !next && (
        <Link href="/verzoek/nieuw" className="pressable grad relative flex items-center gap-4 overflow-hidden rounded-[22px] p-6 text-white border-[2.5px] border-ink shadow-[var(--shadow)]">
          <div className="absolute -right-6 -top-8 h-24 w-24 rounded-full border-[3px] border-ink bg-sun" aria-hidden />
          <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-white/25 backdrop-blur"><Plus size={30} strokeWidth={2.6} /></span>
          <span className="relative"><span className="block text-[22px] font-extrabold tracking-tight">Oppas vragen</span><span className="text-[15px] text-white/85">In drie tikken geregeld</span></span>
        </Link>
      )}

      {watcher && me.children.length === 0 && (
        <Link href="/profiel#kinderen" className="pressable grad relative flex items-center gap-4 overflow-hidden rounded-[22px] p-6 text-white border-[2.5px] border-ink shadow-[var(--shadow)]">
          <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-white/25 backdrop-blur"><Users size={30} strokeWidth={2.4} /></span>
          <span className="relative"><span className="block text-[22px] font-extrabold tracking-tight">Nodig je kind uit</span><span className="text-[15px] text-white/85">Daarna keur je het account goed en kijk je mee</span></span>
        </Link>
      )}

      {isParent && <FeeCards />}

      {/* Snelle tegels */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {isParent && next && <Tile href="/verzoek/nieuw" Icon={Plus} tone="bg-coral text-white" title="Oppas vragen" sub="In 3 tikken" />}
        {isSitter && <Tile href="/beschikbaarheid" Icon={Clock3} tone="bg-violet text-white" title="Mijn rooster" sub="Wanneer kun je?" />}
        <Tile href="/afspraken" Icon={CalendarHeart} tone="bg-mint text-white" title="Afspraken" sub={`${upcoming.length} gepland`} />
        {me.is_admin && <Tile href="/beheer" Icon={Settings2} tone="bg-ink text-bg" title="Beheer" sub="Leden & invites" />}
        {isParent && <Tile href="/oppasbriefje" Icon={NotebookPen} tone="bg-sun text-ink" title="Oppasbriefje" sub="Eén keer invullen" />}
        {me.children.length > 0 && <Tile href="/kinderen" Icon={Eye} tone="bg-violet text-white" title="Meekijken" sub={me.children.map((c) => c.first_name).join(" & ")} />}
        {isParent && !me.is_admin && me.children.length === 0 && <Tile href="/profiel#kinderen" Icon={Users} tone="bg-sky text-white" title="Huishouden" sub="Uitnodigen" />}
      </div>

      {!standalone && (
        <Link href="/installeren" className="pressable card flex items-center gap-4">
          <span className="icon-tile bg-sky/12 text-sky"><Smartphone size={22} /></span>
          <span className="flex-1 text-sm"><strong className="block text-[15px]">Zet de app op je beginscherm</strong><span className="text-ink-soft">Dan komen meldingen goed aan, ook op iPhone.</span></span>
          <ChevronRight size={20} className="text-ink-soft" />
        </Link>
      )}
      <PushPrompt />
      </div>
      </div>
      <div className="space-y-5">

      {isSitter && (
        <Section title="Verzoeken voor jou" action={todo.length > 0 ? <span className="badge bg-coral text-white">{todo.length} nieuw</span> : undefined}>
          {inbox.loading ? <div className="skeleton h-24" /> : todo.length === 0 ? <Empty icon={<Inbox size={22} />}>Geen nieuwe verzoeken. Je krijgt een melding als iemand je nodig heeft die bij je beschikbaarheid past.</Empty> :
            todo.map((i) => (
              <Link key={i.request.id} href={`/verzoek/${i.request.id}`} className="pressable card flex gap-4">
                <Avatar name={i.request.parent_first_name ?? "?"} url={i.request.parent_photo_url} size={50} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 font-bold">{relativeDay(i.request.start_date)} · {formatSlot(i.request.start_time, i.request.end_time)}
                    {i.request.is_urgent && <span className="badge bg-coral text-white"><Zap size={12} />Spoed</span>}</span>
                  <span className="block text-sm text-ink-soft">{i.request.parent_first_name}, {i.request.street} · {i.request.children_count} {i.request.children_count === 1 ? "kind" : "kinderen"}
                    {i.request.kind === "wekelijks" ? ` · elke week (jij kunt ${i.fit_count}/${i.total_count})` : ""}</span>
                  {i.proposed ? <span className="badge mt-2 bg-sun/25 text-amber-700"><Sparkles size={12} />Je bent gekozen, bevestig je?</span>
                    : <span className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-coral">Kun jij? <ChevronRight size={16} /></span>}
                </span>
              </Link>
            ))}
        </Section>
      )}

      {isSitter && <MyOffers />}
      {isParent && <OpenOffers />}

      {isParent && openReqs.length > 0 && (
        <Section title="Jouw open verzoeken">
          {openReqs.map((r) => (
            <Link key={r.id} href={`/verzoek/${r.id}`} className="pressable card flex items-center gap-4">
              <span className={`icon-tile ${r.interest_count > 0 ? "bg-coral/12 text-coral" : "bg-card-2 text-ink-soft"}`}><Users size={22} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{relativeDay(r.start_date)} · {formatSlot(r.start_time, r.end_time)}{r.kind === "wekelijks" ? " · wekelijks" : ""}</span>
                <span className="text-sm text-ink-soft">{r.interest_count > 0 ? `${r.interest_count} ${r.interest_count === 1 ? "reactie" : "reacties"}, kies iemand` : r.regulars_until ? "Eerst gevraagd bij je vaste oppas" : r.matched_count > 0 ? `${r.matched_count} passende oppassers gevraagd` : "Nog niemand die past. Probeer een ander tijdstip of budget."}</span>
              </span>
              {r.interest_count > 0 ? <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-coral px-2 text-sm font-extrabold text-white">{r.interest_count}</span> : <ChevronRight size={20} className="text-ink-soft" />}
            </Link>
          ))}
        </Section>
      )}

      <Section title={next ? "Daarna" : "Komende afspraken"} action={<Link href="/afspraken" className="text-sm font-bold text-coral">Alles</Link>}>
        {bookings.loading ? <div className="skeleton h-20" /> : (next ? later : upcoming).length === 0 ? <Empty icon={<CalendarHeart size={22} />}>{next ? "Verder niets gepland." : "Nog geen afspraken."}</Empty> : (next ? later : upcoming).map((b) => {
          const other = b.role === "ouder" ? b.sitter : b.parent;
          return (
            <Link key={b.id} href="/afspraken" className="pressable card flex items-center gap-4 py-4">
              <Avatar name={other.first_name} url={other.photo_url} />
              <span className="min-w-0 flex-1"><span className="block font-bold">{relativeDay(b.date)} · {formatSlot(b.start_time, b.end_time)}</span>
                <span className="text-sm text-ink-soft">{b.role === "ouder" ? `${b.sitter.first_name} past op` : b.role === "oppas" ? `Oppassen bij ${b.parent.first_name}` : `${b.sitter.first_name} past op bij ${b.parent.first_name}`}</span></span>
              <StatusBadge status={b.status} />
            </Link>
          );
        })}
      </Section>
      </div>
      </div>
      <div className="mt-6 border-t-2 border-dashed border-ink/15 pt-2"><WelcomeInfo wide role={watcher ? "meekijker" : isSitter ? "oppas" : "ouder"} /></div>
    </Page>
  );
}

function Tile({ href, Icon, tone, title, sub }: { href: string; Icon: React.ComponentType<{ size?: number }>; tone: string; title: string; sub: string }) {
  return (
    <Link href={href} className="pressable card flex flex-col gap-3 p-4">
      <span className={`icon-tile ${tone}`}><Icon size={21} /></span>
      <span><span className="block font-bold leading-tight">{title}</span><span className="text-[13px] text-ink-soft">{sub}</span></span>
    </Link>
  );
}
