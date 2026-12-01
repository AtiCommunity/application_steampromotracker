/** Données gardées sur l'appareil pour la lecture hors connexion. Aucune fonction ne lève. */
import type { Profile, WeekResponse, WeeksResponse } from "../../../server/src/api.ts";

export interface Saved<T> {
  data: T;
  savedAt: string;
}

export interface DeviceStore {
  profile(): Profile | null;
  saveProfile(profile: Profile): void;
  weeks(): Saved<WeeksResponse> | null;
  saveWeeks(data: WeeksResponse, savedAt: string): void;
  week(weekStart: string): Saved<WeekResponse> | null;
  saveWeek(data: WeekResponse, savedAt: string): void;
  wipe(): void;
  logoutPending(): boolean;
  setLogoutPending(pending: boolean): void;
}

const PREFIX = "soldes:";
const PROFILE = `${PREFIX}profil`;
const WEEKS = `${PREFIX}semaines`;
const ORDER = `${PREFIX}ordre`;
const PENDING = `${PREFIX}deconnexion`;
const weekKey = (weekStart: string) => `${PREFIX}semaine:${weekStart}`;
const KEPT_WEEKS = 12;

export function createStore(storage: Storage | null): DeviceStore {
  // Si l'écriture échoue, l'attente reste connue tant que la page est ouverte.
  let pendingInMemory = false;

  function attempt<T>(work: (s: Storage) => T): T | null {
    if (!storage) return null;
    try {
      return work(storage);
    } catch {
      return null;
    }
  }
  const read = <T>(key: string): T | null => attempt((s) => JSON.parse(s.getItem(key) ?? "null") as T | null);
  const write = (key: string, value: unknown) => { attempt((s) => s.setItem(key, JSON.stringify(value))); };
  const remove = (key: string) => { attempt((s) => s.removeItem(key)); };

  function wipe() {
    const keys = attempt((s) => Array.from({ length: s.length }, (_, i) => s.key(i))) ?? [];
    for (const key of keys) if (key?.startsWith(PREFIX) && key !== PENDING) remove(key);
  }

  return {
    profile: () => read<Profile>(PROFILE),
    saveProfile(profile) {
      // Des données sans le même propriétaire connu sont effacées d'abord.
      if (read<Profile>(PROFILE)?.steamid !== profile.steamid) wipe();
      write(PROFILE, profile);
    },
    weeks: () => read<Saved<WeeksResponse>>(WEEKS),
    saveWeeks: (data, savedAt) => write(WEEKS, { data, savedAt }),
    week: (weekStart) => read<Saved<WeekResponse>>(weekKey(weekStart)),
    saveWeek(data, savedAt) {
      const kept = (read<string[]>(ORDER) ?? []).filter((day) => day !== data.weekStart);
      kept.push(data.weekStart);
      while (kept.length > KEPT_WEEKS) remove(weekKey(kept.shift()!));
      write(ORDER, kept);
      write(weekKey(data.weekStart), { data, savedAt });
    },
    wipe,
    logoutPending: () => pendingInMemory || read<boolean>(PENDING) === true,
    setLogoutPending(pending) {
      pendingInMemory = pending;
      if (pending) write(PENDING, true);
      else remove(PENDING);
    },
  };
}

/**
 * À prendre avant une attente : indique ensuite si l'appareil appartient toujours à la même personne.
 * Faux, la réponse attendue ne doit plus rien écrire ni effacer.
 */
export function sameOwner(store: DeviceStore): () => boolean {
  const owner = store.profile()?.steamid;
  return () => !store.logoutPending() && store.profile()?.steamid === owner;
}

/** Le seul accès au stockage du navigateur ; le lire peut lever (navigation privée, réglages). */
export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
