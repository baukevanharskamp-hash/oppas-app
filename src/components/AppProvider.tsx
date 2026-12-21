"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { DEMO } from "@/lib/config";
import type { Backend } from "@/lib/backend/types";
import { errorMessage } from "@/lib/backend/types";
import type { Me } from "@/lib/types";

export type Mode = "ouder" | "oppas";

interface Toast { id: number; text: string; tone: "info" | "ok" | "error" | "push"; url?: string }

interface Ctx {
  backend: Backend;
  ready: boolean;
  bootError: string | null;
  me: Me | null;
  uid: string | null;
  refresh: () => Promise<void>;
  toast: (text: string, tone?: Toast["tone"], url?: string) => void;
  /** Voert een actie uit, toont een fout als die er is, verwerkt meldingen en ververst. */
  act: <T>(fn: () => Promise<T>, okText?: string, opts?: { onError?: (message: string) => void }) => Promise<T | undefined>;
  version: number;
  /** Welke kant van de app je ziet. Wie ouder én oppas is, kan wisselen. */
  mode: Mode;
  setMode: (m: Mode) => void;
  dual: boolean;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp buiten AppProvider");
  return c;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const backendRef = useRef<Backend | null>(null);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [version, setVersion] = useState(0);
  const [modePref, setModePref] = useState<Mode | null>(null);
  useEffect(() => { try { const m = localStorage.getItem("oppas-mode"); if (m === "ouder" || m === "oppas") setModePref(m); } catch { /* */ } }, []);
  const setMode = useCallback((m: Mode) => { setModePref(m); try { localStorage.setItem("oppas-mode", m); } catch { /* */ } }, []);
  const dual = !!me?.is_parent && !!me?.is_sitter;
  const mode: Mode = !me ? "ouder" : dual ? (modePref ?? "ouder") : me.is_sitter ? "oppas" : "ouder";

  const toast = useCallback((text: string, tone: Toast["tone"] = "info", url?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone, url }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "push" ? 7000 : 4000);
  }, []);

  const refresh = useCallback(async () => {
    const b = backendRef.current!;
    setUid(b.userId());
    if (!b.userId()) { setMe(null); setVersion((v) => v + 1); return; }
    try { setMe(await b.call<Me | null>("get_me")); } catch { setMe(null); }
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (DEMO && typeof WebAssembly === "undefined") {
          setBootError("NO_WASM");
          return;
        }
        const b: Backend = DEMO
          ? new (await import("@/lib/backend/demo")).DemoBackend()
          : new (await import("@/lib/backend/supabase")).SupabaseBackend();
        b.onLocalNotification = (n) => {
          toast(`${n.title}: ${n.body}`, "push", n.url);
          try {
            if ("Notification" in window && Notification.permission === "granted") {
              navigator.serviceWorker?.ready.then((reg) => reg.showNotification(n.title, { body: n.body, data: { url: n.url }, icon: "/icon-192.png" }));
            }
          } catch { /* */ }
        };
        backendRef.current = b;
        await b.init();
        setBackend(b);
        if (cancelled) return;
        await refresh();
        setReady(true);
      } catch (e) {
        console.error(e);
        setBootError(errorMessage(e));
      }
    })();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    return () => { cancelled = true; };
  }, [refresh, toast]);

  const [pending, setPending] = useState(0);
  const act = useCallback(async <T,>(fn: () => Promise<T>, okText?: string, opts?: { onError?: (message: string) => void }) => {
    setPending((n) => n + 1);
    try {
      const r = await fn();
      await backendRef.current!.afterWrite();
      await refresh();
      if (okText) toast(okText, "ok");
      return r;
    } catch (e) {
      const m = errorMessage(e);
      toast(m, "error");
      opts?.onError?.(m);
      return undefined;
    } finally {
      setPending((n) => n - 1);
    }
  }, [refresh, toast]);

  const value = useMemo<Ctx>(() => ({
    backend: backend as Backend, ready, bootError, me, uid, refresh, toast, act, version, mode, setMode, dual,
  }), [backend, ready, bootError, me, uid, refresh, toast, act, version, mode, setMode, dual]);

  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="fixed inset-x-0 top-0 z-50 flex flex-col items-center gap-2 p-3 pointer-events-none" aria-live="polite">
        {pending > 0 && (
          <div role="status" className="pointer-events-none flex items-center gap-2 rounded-full border-2 border-ink bg-card px-4 py-2 text-sm font-bold text-ink shadow-card">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink border-t-transparent" aria-hidden />Bezig…
          </div>
        )}
        {toasts.map((t) => (
          <a key={t.id} href={t.url ?? undefined}
            className={`pointer-events-auto w-full max-w-md animate-sheet rounded-[22px] px-4 py-3 text-sm font-semibold shadow-float backdrop-blur-2xl ${
              t.tone === "error" ? "bg-red-600 text-white" : t.tone === "ok" ? "border-2 border-ink bg-mint text-white" : t.tone === "push" ? "bg-ink/90 text-bg" : "border border-line bg-[var(--glass)] text-ink"}`}>
            {t.tone === "push" && <span className="block text-xs opacity-70">Melding (demo)</span>}
            {t.tone === "ok" && <span aria-hidden>✓ </span>}{t.text}
          </a>
        ))}
      </div>
    </AppCtx.Provider>
  );
}

/** Laadt data via een databasefunctie en ververst na elke actie. */
export function useRpc<T>(fn: string | null, args?: Record<string, unknown>) {
  const { backend, ready, version, uid } = useApp();
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<string | null>(null);
  const key = JSON.stringify(args ?? {});
  useEffect(() => {
    if (!ready || !fn || !uid) return;
    let cancelled = false;
    backend.call<T>(fn, JSON.parse(key)).then((d) => { if (!cancelled) { setData(d); setError(null); } })
      .catch((e) => { if (!cancelled) setError(errorMessage(e)); });
    return () => { cancelled = true; };
  }, [backend, ready, fn, key, version, uid]);
  return { data, error, loading: data === undefined && !error };
}
