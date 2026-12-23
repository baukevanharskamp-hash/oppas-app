"use client";
import { TAGS, type PublicSitter } from "@/lib/types";
import { Repeat2 } from "lucide-react";
import { Avatar } from "./ui";

export function SitterSummary({ s }: { s: PublicSitter }) {
  return (
    <div className="flex gap-3">
      <Avatar name={s.first_name} url={s.photo_url} size={56} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{s.first_name}, {s.age} <span className="font-normal text-ink-soft">· {s.street}</span></p>
        <p className="text-sm">€{Number(s.hourly_rate).toFixed(2).replace(".", ",")} per uur
          {s.is_minor && <span className="badge ml-2 bg-sky/12 text-sky">Tiener</span>}</p>
        {s.experience_tags.length > 0 && <p className="mt-1 flex flex-wrap gap-1">{s.experience_tags.map((t) => <span key={t} className="badge bg-surface">{TAGS[t] ?? t}</span>)}</p>}
        {!!s.repeat_families && <p className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold"><Repeat2 size={16} className="mt-0.5 shrink-0" aria-hidden />{s.repeat_families} gezinnen uit de wijk vroegen {s.first_name} opnieuw</p>}
        {s.experience_text && <p className="mt-1 line-clamp-3 text-sm text-ink-soft">{s.experience_text}</p>}
      </div>
    </div>
  );
}
