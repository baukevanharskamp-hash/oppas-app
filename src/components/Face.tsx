"use client";
// Profielfoto of een herkenbare avatar. Een avatar wordt bewaard als "avatar:<sleutel>".
import { Camera, Check } from "lucide-react";

const INK = "#2a2118";
const SKIN = ["#f6d3b3", "#e7b48c", "#c68a5e", "#8d5a3b"];
const HAIR = ["#2a2118", "#6b3f22", "#c9873a", "#e8c46a", "#9a9a9a", "#b5462a"];
const BG = ["#f2b134", "#e4572e", "#6f9b6a", "#6a7fd0", "#7fb3d5", "#f8efdd"];

type Hair = "kort" | "lang" | "knot" | "krul" | "kaal" | "pony" | "staart";
interface Look { bg: number; skin: number; hair: Hair; hc: number; glasses?: boolean; beard?: boolean; cap?: boolean }

export const AVATARS: Record<string, Look> = {
  a1: { bg: 0, skin: 0, hair: "kort", hc: 1 },
  a2: { bg: 1, skin: 1, hair: "lang", hc: 0 },
  a3: { bg: 2, skin: 2, hair: "krul", hc: 0, glasses: true },
  a4: { bg: 3, skin: 0, hair: "knot", hc: 3 },
  a5: { bg: 4, skin: 3, hair: "kaal", hc: 0, beard: true },
  a6: { bg: 5, skin: 1, hair: "pony", hc: 5 },
  a7: { bg: 0, skin: 2, hair: "staart", hc: 1, glasses: true },
  a8: { bg: 2, skin: 0, hair: "kort", hc: 4, glasses: true, beard: true },
  a9: { bg: 1, skin: 3, hair: "krul", hc: 0 },
  a10: { bg: 3, skin: 1, hair: "kort", hc: 2, cap: true },
  a11: { bg: 4, skin: 0, hair: "lang", hc: 3, glasses: true },
  a12: { bg: 5, skin: 2, hair: "kort", hc: 0, beard: true },
};
export const AVATAR_KEYS = Object.keys(AVATARS);
export const avatarKey = (url?: string | null) => (url?.startsWith("avatar:") ? url.slice(7) : null);

export function AvatarArt({ k, size }: { k: string; size: number }) {
  const l = AVATARS[k] ?? AVATARS.a1;
  const skin = SKIN[l.skin], hc = HAIR[l.hc];
  const sw = 2.5;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0 rounded-full border-[2px] border-[#2a2118]" style={{ background: BG[l.bg] }}>
      <clipPath id={`c-${k}`}><circle cx="32" cy="32" r="32" /></clipPath>
      <g clipPath={`url(#c-${k})`} stroke={INK} strokeWidth={sw} strokeLinejoin="round" strokeLinecap="round">
        {/* achterhaar */}
        {l.hair === "lang" && <path d="M14 34c0-14 7-22 18-22s18 8 18 22v22H14z" fill={hc} />}
        {l.hair === "staart" && <path d="M44 24c8 2 10 12 6 20" fill="none" stroke={hc} strokeWidth="7" />}
        {/* romp */}
        <path d="M10 66c2-12 11-18 22-18s20 6 22 18" fill="#fff" />
        <path d="M27 48v4a5 5 0 0 0 10 0v-4" fill={skin} />
        {/* hoofd */}
        <ellipse cx="32" cy="31" rx="13" ry="15" fill={skin} />
        {/* haar voor */}
        {l.hair === "kort" && <path d="M19 28c0-9 6-14 13-14s13 5 13 14c-4-4-9-5-13-5s-9 1-13 5z" fill={hc} />}
        {l.hair === "lang" && <path d="M19 30c0-10 6-16 13-16s13 6 13 16c-5-6-21-6-26 0z" fill={hc} />}
        {l.hair === "pony" && <path d="M19 30c0-10 6-16 13-16s13 6 13 16l-3 4V25H22v9z" fill={hc} />}
        {l.hair === "staart" && <path d="M19 28c0-9 6-14 13-14s13 5 13 14c-5-3-21-3-26 0z" fill={hc} />}
        {l.hair === "knot" && <><circle cx="32" cy="11" r="6" fill={hc} /><path d="M19 28c0-9 6-13 13-13s13 4 13 13c-5-3-21-3-26 0z" fill={hc} /></>}
        {l.hair === "krul" && <path d="M18 30c-3-6 1-12 5-13 1-4 6-6 9-5 3-2 8 0 9 4 5 1 7 7 5 14-2-3-4-5-6-5-2 2-5 2-8 1-3 1-6 1-8-1-2 0-4 2-6 5z" fill={hc} />}
        {l.cap && <><path d="M18 26c1-8 7-12 14-12s13 4 14 12z" fill="#e4572e" /><path d="M40 25h12" /></>}
        {/* gezicht */}
        <circle cx="27" cy="32" r="1.4" fill={INK} stroke="none" />
        <circle cx="37" cy="32" r="1.4" fill={INK} stroke="none" />
        <path d="M28 39c2 2 6 2 8 0" fill="none" />
        {l.glasses && <><circle cx="27" cy="32" r="4.5" fill="none" /><circle cx="37" cy="32" r="4.5" fill="none" /><path d="M31.5 32h1" /></>}
        {l.beard && <path d="M19 33c0 10 6 14 13 14s13-4 13-14c-3 4-5 5-7 5-2-2-10-2-12 0-2 0-4-1-7-5z" fill={hc} />}
      </g>
    </svg>
  );
}

/** Verkleint een foto tot een vierkantje van 320 px (ca. 20–30 kB). */
export async function resizePhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const size = 320, c = document.createElement("canvas");
  c.width = c.height = size;
  const s = Math.min(img.width, img.height);
  c.getContext("2d")!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL("image/jpeg", 0.8);
}

/** Kies een foto of een avatar. `value` is een data-URL, "avatar:<sleutel>" of leeg. */
export function FacePicker({ value, onChange, minor }: { value: string; onChange: (v: string) => void; minor?: boolean }) {
  const isPhoto = value.startsWith("data:") || value.startsWith("http");
  const key = avatarKey(value);
  return (
    <div className="space-y-3">
      <label className="pressable flex cursor-pointer items-center gap-4 rounded-[18px] border-[2.5px] border-ink bg-card p-3 shadow-[var(--shadow)]">
        {isPhoto
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={value} alt="" className="h-16 w-16 shrink-0 rounded-full border-[2px] border-ink object-cover" />
          : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-[2px] border-dashed border-ink bg-card-2"><Camera size={26} /></span>}
        <span className="flex-1"><span className="block font-display font-extrabold">{isPhoto ? "Andere foto kiezen" : "Foto uploaden"}</span>
          <span className="text-sm text-ink-soft">{minor ? "Andere buren zien je foto pas na een bevestigde afspraak." : "Dan herkennen jullie elkaar bij de deur."}</span></span>
        {isPhoto && <Check className="text-mint" />}
        <input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) onChange(await resizePhoto(f)); }} />
      </label>
      <p className="px-1 text-sm font-semibold text-ink-soft">Liever geen foto? Kies een avatar die op jou lijkt.</p>
      <div className="grid grid-cols-6 gap-2">
        {AVATAR_KEYS.map((k) => (
          <button key={k} type="button" aria-label={`Avatar ${k.slice(1)}`} onClick={() => onChange(`avatar:${k}`)}
            className={`rounded-full transition ${key === k ? "ring-[3px] ring-coral ring-offset-2 ring-offset-bg" : "opacity-90 hover:opacity-100"}`}>
            <AvatarArt k={k} size={48} />
          </button>
        ))}
      </div>
    </div>
  );
}
