"use client";
import { ChevronDown, Sparkles } from "lucide-react";
import { RELEASES, type NewsRole } from "@/lib/whatsnew";

const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" });

/** Release notes zoals in de App Store, alleen met wat voor jouw rol telt. */
export function WhatsNew({ roles }: { roles: NewsRole[] }) {
  const releases = RELEASES.map((r) => ({ ...r, items: r.items.filter((i) => !i.roles || i.roles.some((x) => roles.includes(x))) }))
    .filter((r) => r.items.length > 0);
  return (
    <div className="card divide-y-2 divide-dashed divide-ink/15 py-1">
      {releases.map((r, n) => (
        <details key={r.version} open={n === 0} className="group py-3">
          <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
            {n === 0 && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] border-2 border-ink bg-sun text-ink" aria-hidden><Sparkles size={18} /></span>}
            <span className="min-w-0 flex-1">
              <span className="block font-display font-extrabold">Versie {r.version}</span>
              <span className="block text-xs text-ink-soft">{fmt(r.date)}{n === 0 ? " · nieuwste" : ""}</span>
            </span>
            <ChevronDown size={18} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">
            {r.items.map((i) => <li key={i.text}>{i.text}</li>)}
          </ul>
        </details>
      ))}
    </div>
  );
}
