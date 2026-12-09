/** Qui est connecté sur cet appareil, et ce qu'il doit en rester quand ce n'est plus le cas. */
import type { HomeResponse, Profile, PublicHomeResponse } from "../../../server/src/api.ts";
import type { Api, ClientError } from "../api/client.ts";
import { publicHomePath } from "../data/usePublicHome.ts";
import { ownerOf, publicHomeKey, rememberArrivalHome, rememberWeek, rememberWeeks } from "../data/memory.ts";
import type { PushDevice } from "../device/push.ts";
import { sameOwner, type DeviceStore } from "../device/store.ts";
import type { VisitorSettings } from "../device/visitor.ts";

export type SignedOutNotice = "steam_failed" | "account_disabled" | "expired" | "logout_pending" | "account_deleted";

export type SessionState =
  | { kind: "signedOut"; notice: SignedOutNotice | null }
  | { kind: "signedIn"; profile: Profile; offline: boolean }
  | { kind: "unreachable" };

export interface SessionDeps {
  api: Api;
  store: DeviceStore;
  push: PushDevice;
  now?(): Date;
}

const signedOut = (notice: SignedOutNotice | null = null): SessionState => ({ kind: "signedOut", notice });

const ERRORS: Record<string, SignedOutNotice> = { connexion: "steam_failed", compte: "account_disabled" };

/** Ferme sur le serveur une session dont la déconnexion n'a pas pu y arriver. */
export async function flushPendingLogout(deps: SessionDeps): Promise<boolean> {
  if (!deps.store.logoutPending()) return true;
  const result = await deps.api("POST", "/api/logout");
  if (result.ok) deps.store.setLogoutPending(false);
  return result.ok;
}

/** Rend `null` si une déconnexion ou un autre compte est survenu entre-temps : il faut alors recommencer. */
export async function startSession(deps: SessionDeps, search: string, visitor?: VisitorSettings): Promise<SessionState | null> {
  // Pris avant toute attente : une déconnexion peut survenir dès la première.
  const unchanged = sameOwner(deps.store);
  if (!(await flushPendingLogout(deps))) return signedOut("logout_pending");
  // Un appareil qui n'a jamais gardé de compte est sans doute celui d'un visiteur : son accueil se lit en même temps.
  const guest = visitor && !deps.store.profile()
    ? deps.api<PublicHomeResponse>("GET", publicHomePath(visitor.country, visitor.locale)) : null;
  const result = await deps.api<HomeResponse>("GET", "/api/home");
  if (!unchanged()) return null;
  if (result.ok) {
    const { profile, weeks, week } = result.data;
    deps.store.saveProfile(profile);
    const stillThere = sameOwner(deps.store);
    // Ce que le site affiche d'abord : gardé sur l'appareil et en mémoire, sans autre appel.
    const now = deps.now?.() ?? new Date();
    deps.store.saveWeeks(weeks, now.toISOString());
    if (week) deps.store.saveWeek(week, now.toISOString());
    rememberWeeks(ownerOf(profile), weeks, now.getTime());
    if (week) rememberWeek(ownerOf(profile), week, now.getTime());
    await deps.push.sync(deps.api);
    if (!stillThere()) return null;
    return { kind: "signedIn", profile, offline: false };
  }
  if (result.error === "not_signed_in") {
    deps.store.wipe();
    const home = guest && visitor ? await guest : null;
    if (home?.ok) rememberArrivalHome(publicHomeKey(visitor!.country, visitor!.locale), home.data);
    return signedOut(ERRORS[new URLSearchParams(search).get("erreur") ?? ""] ?? null);
  }
  const saved = deps.store.profile();
  return saved ? { kind: "signedIn", profile: saved, offline: true } : { kind: "unreachable" };
}

/** `leave` change d'écran dès que l'appareil est vidé, sans attendre le réseau. */
export async function signOut(deps: SessionDeps, leave?: (state: SessionState) => void): Promise<SessionState> {
  // L'appareil d'abord : ses données et ses alertes s'arrêtent même sans réseau.
  deps.store.setLogoutPending(true);
  deps.store.wipe();
  leave?.(signedOut());
  await deps.push.forget();
  return signedOut((await flushPendingLogout(deps)) ? null : "logout_pending");
}

export async function deleteOwnAccount(deps: SessionDeps): Promise<SessionState | ClientError> {
  const result = await deps.api("DELETE", "/api/me");
  if (!result.ok) return result.error;
  deps.store.wipe();
  await deps.push.forget();
  return signedOut("account_deleted");
}

export function expireSession(deps: SessionDeps): SessionState {
  deps.store.wipe();
  return signedOut("expired");
}
