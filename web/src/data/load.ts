/** Lecture d'une donnée : le serveur d'abord, à défaut ce que l'appareil a gardé. */
import type { WeekResponse, WeeksResponse } from "../../../server/src/api.ts";
import type { Api, ApiResult, ClientError } from "../api/client.ts";
import { sameOwner, type DeviceStore, type Saved } from "../device/store.ts";

export type Loaded<T> =
  | { kind: "fresh"; data: T }
  | { kind: "saved"; data: T; savedAt: string }
  | { kind: "expired" }
  | { kind: "missing"; error: ClientError };

export interface LoadDeps {
  api: Api;
  store: DeviceStore;
  now(): Date;
}

async function settle<T>(deps: LoadDeps, request: () => Promise<ApiResult<T>>, save: (data: T, at: string) => void,
  saved: () => Saved<T> | null): Promise<Loaded<T>> {
  const unchanged = sameOwner(deps.store);
  const result = await request();
  // Déconnexion ou autre compte pendant l'attente : la réponse n'est plus à personne ici.
  if (!unchanged()) return { kind: "missing", error: "offline" };
  if (result.ok) {
    save(result.data, deps.now().toISOString());
    return { kind: "fresh", data: result.data };
  }
  if (result.error === "not_signed_in") {
    deps.store.wipe();
    return { kind: "expired" };
  }
  const kept = result.error === "offline" || result.error === "unreachable" ? saved() : null;
  return kept ? { kind: "saved", ...kept } : { kind: "missing", error: result.error };
}

export function loadWeeks(deps: LoadDeps): Promise<Loaded<WeeksResponse>> {
  return settle(deps, () => deps.api<WeeksResponse>("GET", "/api/weeks"), deps.store.saveWeeks, deps.store.weeks);
}

export function loadWeek(deps: LoadDeps, weekStart: string): Promise<Loaded<WeekResponse>> {
  return settle(deps, () => deps.api<WeekResponse>("GET", `/api/weeks/${weekStart}`), deps.store.saveWeek,
    () => deps.store.week(weekStart));
}
