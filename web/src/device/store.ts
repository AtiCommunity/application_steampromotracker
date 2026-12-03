/** Données gardées sur l'appareil pour la lecture hors connexion. Aucune fonction ne lève. */
import type { Game, ListCategory, Profile, WeekResponse, WeeksResponse } from "../../../server/src/api.ts";

export interface Saved<T> {
  data: T;
  savedAt: string;
}

/** Une page lue d'une catégorie, numérotée à partir de 1. */
export interface KeptPage {
  page: number;
  games: Game[];
}

/** Une catégorie telle que l'écran la montrait : ses pages déjà lues, avec la remise qui les filtrait. */
export interface KeptList {
  minDiscount: number;
  total: number;
  pages: KeptPage[];
}

/** La liste gardée augmentée d'une page lue ; une liste faite avec une autre remise est écartée. */
export function withPage(kept: KeptList | null, minDiscount: number, total: number, page: KeptPage): KeptList {
  const same = kept !== null && kept.minDiscount === minDiscount;
  return { minDiscount, total, pages: [...(same ? kept.pages.filter((p) => p.page !== page.page) : []), page] };
}

export interface DeviceStore {
  profile(): Profile | null;
  saveProfile(profile: Profile): void;
  weeks(): Saved<WeeksResponse> | null;
  saveWeeks(data: WeeksResponse, savedAt: string): void;
  week(weekStart: string): Saved<WeekResponse> | null;
  saveWeek(data: WeekResponse, savedAt: string): void;
  list(weekStart: string, category: ListCategory): Saved<KeptList> | null;
  /** Au plus 10 pages par liste, les plus récemment lues ; une liste ancienne cède la place quand l'appareil est plein. */
  saveList(weekStart: string, category: ListCategory, list: KeptList, savedAt: string): void;
  wipe(): void;
  logoutPending(): boolean;
  setLogoutPending(pending: boolean): void;
  /** Choix de cet appareil pour les notifications : « later » (plus tard) ou « off » (désactivées par la personne). */
  pushChoice(): PushChoice | null;
  setPushChoice(choice: PushChoice | null): void;
}

export type PushChoice = "later" | "off";

const PREFIX = "soldes:";
const PROFILE = `${PREFIX}profil`;
const WEEKS = `${PREFIX}semaines`;
const ORDER = `${PREFIX}ordre`;
const PENDING = `${PREFIX}deconnexion`;
const PUSH_CHOICE = `${PREFIX}notifications`;
const weekKey = (weekStart: string) => `${PREFIX}semaine:${weekStart}`;
const LISTS = `${PREFIX}listes`;
const listKey = (weekStart: string, category: ListCategory) => `${PREFIX}liste:${weekStart}:${category}`;
const KEPT_WEEKS = 12;
const KEPT_LISTS = 6;
const KEPT_PAGES = 10;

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
  const tryWrite = (key: string, value: unknown) => attempt((s) => { s.setItem(key, JSON.stringify(value)); return true; }) ?? false;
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
    // Une copie d'avant les listes par catégorie n'a pas `leads` : elle est écartée.
    week(weekStart) {
      const saved = read<Saved<WeekResponse>>(weekKey(weekStart));
      return saved?.data?.leads ? saved : null;
    },
    saveWeek(data, savedAt) {
      const kept = (read<string[]>(ORDER) ?? []).filter((day) => day !== data.weekStart);
      kept.push(data.weekStart);
      while (kept.length > KEPT_WEEKS) remove(weekKey(kept.shift()!));
      write(ORDER, kept);
      write(weekKey(data.weekStart), { data, savedAt });
    },
    list: (weekStart, category) => read<Saved<KeptList>>(listKey(weekStart, category)),
    saveList(weekStart, category, list, savedAt) {
      const key = listKey(weekStart, category);
      const kept = (read<string[]>(LISTS) ?? []).filter((k) => k !== key);
      while (kept.length >= KEPT_LISTS) remove(kept.shift()!);
      const value = { data: { ...list, pages: list.pages.slice(-KEPT_PAGES) }, savedAt };
      // Le stockage plein : la liste la plus ancienne part, jusqu'à ce que celle-ci tienne.
      let written = tryWrite(key, value);
      while (!written && kept.length > 0) {
        remove(kept.shift()!);
        written = tryWrite(key, value);
      }
      write(LISTS, written ? [...kept, key] : kept);
    },
    wipe,
    pushChoice() {
      const choice = read<string>(PUSH_CHOICE);
      return choice === "later" || choice === "off" ? choice : null;
    },
    setPushChoice(choice) {
      if (choice) write(PUSH_CHOICE, choice);
      else remove(PUSH_CHOICE);
    },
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
