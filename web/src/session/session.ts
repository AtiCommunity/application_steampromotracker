/** Qui est connecté sur cet appareil, et ce qu'il doit en rester quand ce n'est plus le cas. */
import type { Profile } from "../../../server/src/api.ts";
import type { Api, ClientError } from "../api/client.ts";
import type { PushDevice } from "../device/push.ts";
import { sameOwner, type DeviceStore } from "../device/store.ts";

export type SignedOutNotice = "steam_failed" | "account_disabled" | "expired" | "logout_pending" | "account_deleted";

export type SessionState =
  | { kind: "signedOut"; signup: boolean; notice: SignedOutNotice | null }
  | { kind: "signedIn"; profile: Profile; offline: boolean }
  | { kind: "unreachable" };

export interface SessionDeps {
  api: Api;
  store: DeviceStore;
  push: PushDevice;
}

const signedOut = (notice: SignedOutNotice | null = null, signup = false): SessionState =>
  ({ kind: "signedOut", signup, notice });

const ERRORS: Record<string, SignedOutNotice> = { connexion: "steam_failed", compte: "account_disabled" };

/** Ferme sur le serveur une session dont la déconnexion n'a pas pu y arriver. */
export async function flushPendingLogout(deps: SessionDeps): Promise<boolean> {
  if (!deps.store.logoutPending()) return true;
  const result = await deps.api("POST", "/api/logout");
  if (result.ok) deps.store.setLogoutPending(false);
  return result.ok;
}

/** Rend `null` si une déconnexion ou un autre compte est survenu entre-temps : il faut alors recommencer. */
export async function startSession(deps: SessionDeps, search: string): Promise<SessionState | null> {
  // Pris avant toute attente : une déconnexion peut survenir dès la première.
  const unchanged = sameOwner(deps.store);
  if (!(await flushPendingLogout(deps))) return signedOut("logout_pending");
  const result = await deps.api<Profile>("GET", "/api/me");
  if (!unchanged()) return null;
  if (result.ok) {
    deps.store.saveProfile(result.data);
    const stillThere = sameOwner(deps.store);
    await deps.push.sync(deps.api);
    if (!stillThere()) return null;
    return { kind: "signedIn", profile: result.data, offline: false };
  }
  if (result.error === "not_signed_in") {
    deps.store.wipe();
    const params = new URLSearchParams(search);
    return signedOut(ERRORS[params.get("erreur") ?? ""] ?? null, params.has("inscription"));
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
