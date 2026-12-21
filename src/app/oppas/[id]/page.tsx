"use client";
import { useParams } from "next/navigation";
import { useRpc } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Empty, Page, ReportButton, Spinner } from "@/components/ui";
import { SitterSummary } from "@/components/SitterCard";
import type { PublicSitter } from "@/lib/types";

export default function SitterPage() {
  return <Gate><View /></Gate>;
}

function View() {
  const { id } = useParams<{ id: string }>();
  const { data } = useRpc<PublicSitter | null>("public_sitter", { p_user: id });
  if (data === undefined) return <Spinner />;
  if (!data || !data.first_name) return <Page title="Oppas" back="/"><Empty>Dit profiel is niet zichtbaar.</Empty></Page>;
  return (
    <Page title={data.first_name} back="/">
      <div className="card"><SitterSummary s={data} /></div>
      {data.experience_text && <div className="card whitespace-pre-line text-sm">{data.experience_text}</div>}
      <p className="px-1 text-sm text-ink-soft">Achternaam, telefoon en e-mail zie je pas na een bevestigde afspraak.{data.vog_self_declared ? " De VOG is door de oppas zelf opgegeven en niet gecontroleerd." : ""}</p>
      <div className="text-center"><ReportButton targetId={data.id} label="Profiel melden bij de beheerder" /></div>
    </Page>
  );
}
