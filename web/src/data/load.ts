/** Lecture d'une donnée : le serveur d'abord, à défaut ce que l'appareil a gardé. */
import type { WeekResponse, WeeksResponse } from "../../../server/src/api.ts";
import type { Api, ApiResult, ClientError } from "../api/client.ts";
import type { DeviceStore, Saved } from "../device/store.ts";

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

function settle<T>(deps: LoadDeps, result: ApiResult<T>, save: (data: T, at: string) => void,
  saved: () => Saved<T> | null): Loaded<T> {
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

export async function loadWeeks(deps: LoadDeps): Promise<Loaded<WeeksResponse>> {
  return settle(deps, await deps.api<WeeksResponse>("GET", "/api/weeks"), deps.store.saveWeeks, deps.store.weeks);
}

export async function loadWeek(deps: LoadDeps, weekStart: string): Promise<Loaded<WeekResponse>> {
  return settle(deps, await deps.api<WeekResponse>("GET", `/api/weeks/${weekStart}`), deps.store.saveWeek,
    () => deps.store.week(weekStart));
}
