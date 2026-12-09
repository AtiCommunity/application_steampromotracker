/**
 * Le lien ouvert avec le serveur : de petits signaux (« une collecte vient de finir », « un autre appareil a changé… »).
 * Rien ne bouge d'office : le signal ne fait qu'afficher un bandeau, sauf au retour sur l'onglet ou à la reconnexion.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { setServerOffset } from "./clock.ts";

/** Identifiant de cette page : le serveur ne lui renvoie pas ses propres changements. Jamais gardé ni lié au compte. */
export const LIVE_ID: string = (() => {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) crypto.getRandomValues(bytes);
  else bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256); });
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
})();

export interface LiveSource {
  /** Comme `EventSource.readyState` : 2 = fermé pour de bon (réponse 502 ou 429, par exemple), le navigateur ne réessaie plus. */
  readyState?: number;
  addEventListener(type: string, listener: (event: { data?: string }) => void): void;
  close(): void;
}
/** Ouvre le flux ; `null` si le navigateur ne sait pas (le site retombe sur la relecture au retour sur l'onglet). */
export type OpenLive = (url: string) => LiveSource | null;

export const browserLive: OpenLive = (url) => (typeof EventSource === "undefined" ? null : new EventSource(url));

/** Délai avant de rouvrir un flux fermé : 2 s, doublé à chaque échec, jusqu'à 30 s. */
const RETRY_FIRST = 2000;
const RETRY_MAX = 30000;

export type AccountScope = "marks" | "profile" | "interests" | "foryou";

export interface Live {
  /** Il y a du nouveau et rien n'a encore été relu. */
  stale: boolean;
  /** Ce nouveau vient d'un autre appareil (et non d'une collecte). */
  fromOtherDevice: boolean;
  dismissed: boolean;
  /** Compte les signaux « collecte terminée » (et les reconnexions) : de quoi relancer une vérification. */
  signal: number;
  dismiss(): void;
  clear(): void;
}

export function useLive({ open, enabled, onStale, onAccount }: {
  open: OpenLive | undefined;
  enabled: boolean;
  /** Relecture silencieuse (retour sur l'onglet, reconnexion) : sans clignotement. */
  onStale(): void;
  /** Un autre appareil du compte a changé ceci. */
  onAccount?(scope: AccountScope): void;
}): Live {
  const [stale, setStale] = useState(false);
  const [fromOtherDevice, setFromOther] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [signal, setSignal] = useState(0);
  const staleRef = useRef(false);
  const dropped = useRef(false);
  const callbacks = useRef({ onStale, onAccount });
  callbacks.current = { onStale, onAccount };

  const raise = useCallback((other: boolean) => {
    staleRef.current = true;
    if (!other) setSignal((n) => n + 1);
    setStale(true);
    setDismissed(false);
    setFromOther((previous) => (staleRef.current && previous && !other ? previous : other));
  }, []);
  const clear = useCallback(() => {
    staleRef.current = false;
    dropped.current = false;
    setStale(false);
    setFromOther(false);
  }, []);

  useEffect(() => {
    if (!enabled || !open) return;
    let source: LiveSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retry = RETRY_FIRST;
    let gone = false;
    let first = true;
    const read = (event: { data?: string }): Record<string, unknown> => {
      try { return JSON.parse(event.data ?? "{}") as Record<string, unknown>; } catch { return {}; }
    };
    const connect = () => {
      const next = open(`/api/events?id=${LIVE_ID}`);
      if (!next) return;
      source = next;
      listen(next);
    };
    const listen = (source: LiveSource) => {
    source.addEventListener("hello", (event) => {
      retry = RETRY_FIRST;
      const time = Date.parse(String(read(event)["serverTime"] ?? ""));
      if (!Number.isNaN(time)) setServerOffset(time - Date.now());
      // Reconnexion après une coupure (réseau, redémarrage du serveur) : des signaux ont pu être manqués.
      // Relecture silencieuse, sans bandeau : tout de suite si la page est visible, sinon à son retour.
      if (!first && dropped.current) {
        dropped.current = false;
        if (document.visibilityState === "hidden") staleRef.current = true;
        else callbacks.current.onStale();
      }
      first = false;
    });
    source.addEventListener("collected", () => raise(false));
    source.addEventListener("account", (event) => {
      const scope = read(event)["scope"];
      if (scope !== "marks" && scope !== "profile" && scope !== "interests" && scope !== "foryou") return;
      // « Pour vous » vient d'être recalculé : relecture silencieuse, sans bandeau ni clignotement.
      if (scope === "foryou") { callbacks.current.onStale(); return; }
      callbacks.current.onAccount?.(scope);
      if (scope !== "marks") raise(true);
    });
    source.addEventListener("error", () => {
      dropped.current = true;
      // Fermé pour de bon : le navigateur n'essaie plus seul, on rouvre avec un délai croissant.
      if (source.readyState !== 2 || gone || timer) return;
      source.close();
      timer = setTimeout(() => { timer = undefined; connect(); }, retry);
      retry = Math.min(retry * 2, RETRY_MAX);
    });
    };
    connect();
    return () => { gone = true; clearTimeout(timer); source?.close(); };
  }, [enabled, open, raise]);

  useEffect(() => {
    if (!enabled) return;
    const back = () => {
      if (document.visibilityState === "hidden") return;
      if (!staleRef.current && !dropped.current) return;
      clear();
      callbacks.current.onStale();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, [enabled, clear]);

  return { stale, fromOtherDevice, dismissed, signal, dismiss: () => setDismissed(true), clear };
}
