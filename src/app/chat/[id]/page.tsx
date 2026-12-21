"use client";
// Chat tussen ouder en oppas van één afspraak. Opent als de afspraak is afgerond en verdwijnt 12 uur na het oppassen.
// Voor een volgende keer doe je gewoon een nieuw verzoek, zodat iedereen die kan, kan reageren.
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { Gate } from "@/components/Gate";
import { Empty, Page, Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/backend/types";

interface Thread {
  role: "ouder" | "oppas" | "meekijker"; open: boolean; until: string | null;
  parent_first_name: string; sitter_first_name: string;
  messages: { id: string; body: string; created_at: string; mine: boolean; from: "ouder" | "oppas" }[];
}

export default function ChatPage() {
  return <Gate><Chat /></Gate>;
}

const time = (iso: string) => new Date(iso).toLocaleString("nl-NL", { weekday: "short", hour: "2-digit", minute: "2-digit" });

function Chat() {
  const { id } = useParams<{ id: string }>();
  const { backend, toast } = useApp();
  const [t, setT] = useState<Thread | null | undefined>();
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    try { setT(await backend.call<Thread>("chat_thread", { p_booking: id })); setErr(null); }
    catch (e) { setErr(errorMessage(e)); setT(null); }
  }, [backend, id]);
  useEffect(() => {
    load();
    const h = setInterval(() => { if (document.visibilityState === "visible") load(); }, 5000);
    return () => clearInterval(h);
  }, [load]);
  const count = t?.messages.length ?? 0;
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [count]);

  if (t === undefined) return <Spinner />;
  if (!t) return <Page title="Chat" back="/afspraken"><Empty>{err ?? "Deze chat bestaat niet (meer)."}</Empty></Page>;
  const other = t.role === "oppas" ? t.parent_first_name : t.sitter_first_name;
  const nameOf = (from: string) => (from === "oppas" ? t.sitter_first_name : t.parent_first_name);

  async function send() {
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    try { await backend.call("chat_send", { p_booking: id, p_body: body }); setText(""); await load(); }
    catch (e) { toast(errorMessage(e), "error"); }
    finally { setBusy(false); }
  }

  return (
    <Page title={t.role === "meekijker" ? `${t.sitter_first_name} en ${t.parent_first_name}` : `Chat met ${other}`} back="/afspraken">
      <p className="px-1 text-sm text-ink-soft">
        {t.open && t.until ? `Deze chat verdwijnt ${time(t.until)}, 12 uur na het oppassen. Voor een volgende keer doe je een nieuw verzoek.` : "Deze chat is gesloten."}
        {t.role === "meekijker" ? " Je leest mee als ouder." : ""}
      </p>
      <div className="card space-y-2">
        {t.messages.length === 0 && <p className="py-6 text-center text-sm text-ink-soft">Nog geen berichten.</p>}
        {t.messages.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-[16px] border-2 border-ink px-3 py-2 text-[15px] ${m.mine ? "bg-sun/30" : "bg-card"}`}>
              {!m.mine && <p className="text-xs font-bold text-ink-soft">{nameOf(m.from)}</p>}
              <p className="whitespace-pre-line break-words">{m.body}</p>
              <p className="mt-0.5 text-right text-[11px] text-ink-soft">{time(m.created_at)}</p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {t.open && t.role !== "meekijker" && (
        <form className="sticky bottom-28 z-20 flex items-end gap-2 lg:bottom-6" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea className="input min-h-12 flex-1 py-2" rows={1} maxLength={1000} placeholder={`Bericht aan ${other}`} value={text}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <button className="btn-primary min-h-12 px-4" disabled={busy || !text.trim()} aria-label="Versturen"><Send size={18} /></button>
        </form>
      )}
    </Page>
  );
}
