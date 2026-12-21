"use client";
// Taken bij een oppasverzoek: meerdere te kiezen, niet verplicht.
import { TASKS } from "@/lib/types";

export function TaskPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {Object.entries(TASKS).map(([k, label]) => {
        const on = value.includes(k);
        return <button key={k} type="button" aria-pressed={on} className={on ? "chip-on" : "chip"}
          onClick={() => onChange(on ? value.filter((x) => x !== k) : [...value, k])}>{label}</button>;
      })}
    </div>
  );
}

export function TaskList({ tasks }: { tasks?: string[] }) {
  if (!tasks?.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {tasks.map((t) => <span key={t} className="badge bg-mint/14 text-ink">{TASKS[t] ?? t}</span>)}
    </div>
  );
}
