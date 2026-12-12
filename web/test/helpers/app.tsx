import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { HomeResponse } from "../../../server/src/api.ts";
import type { Api, ApiResult } from "../../src/api/client.ts";
import { App, type AppDeps } from "../../src/App.tsx";
import { forgetMemory } from "../../src/data/memory.ts";
import type { PushDevice } from "../../src/device/push.ts";
import { createStore } from "../../src/device/store.ts";
import { createVisitorPrefs } from "../../src/device/visitor.ts";
import { publicHome, weeks } from "./data.ts";
import { fakeApi, type Answer } from "./fake-api.ts";
import { fakePush } from "./fake-push.ts";
import { memoryStorage } from "./storage.ts";

export function appDeps(routes: Record<string, Answer>, over: { push?: PushDevice } = {}) {
  const storage = memoryStorage();
  const api = fakeApi({
    "GET /api/sessions": { ok: true, data: { devices: [] } },
    "PUT /api/session/device": { ok: true, data: { ok: true } },
    // Le pays déduit de l'IP : aucun par défaut, le visiteur garde alors le pays de sa langue.
    "GET /api/public/geo": { ok: true, data: { country: null } },
    "GET /api/public/home?country=FR&locale=fr": { ok: true, data: publicHome() },
    "GET /api/public/home?country=FR&locale=en": { ok: true, data: publicHome({ locale: "en" }) },
    // Une session expirée sur « Tout » laisse le visiteur sur cette liste.
    "GET /api/public/games?category=all&search=&sort=discount&dir=desc&offset=0&country=FR&locale=fr&week=2026-11-30": { ok: true, data: { total: 0, games: [] } },
    "GET /api/public/tags?country=FR&locale=fr&week=2026-11-30": { ok: true, data: { tags: [] } },
    // Le panneau de filtres lit les étiquettes dès qu'il s'affiche.
    "GET /api/weeks/2026-11-30/tags": { ok: true, data: { tags: [] } },
    "GET /api/weeks/2026-11-23/tags": { ok: true, data: { tags: [] } },
    ...routes,
  });
  const assigned: string[] = [];
  const deps: AppDeps = {
    api: arrival(api.api), store: createStore(storage), push: over.push ?? fakePush().push, installer: null,
    visitor: createVisitorPrefs(storage, () => new Date("2026-12-01T10:00:00.000Z")), language: "fr-FR",
    now: () => new Date("2026-12-01T10:00:00.000Z"), assign: (url) => { assigned.push(url); api.calls.push({ route: `assign ${url}`, body: null }); },
  };
  return { deps, api, storage, assigned };
}

/**
 * L'arrivée en un appel (`/api/home`) se compose ici des anciennes routes que les essais décrivent : profil, semaines,
 * semaine la plus récente. Un essai qui n'en décrit pas la liste ou la semaine arrive sans.
 */
function arrival(inner: Api): Api {
  return (async <T,>(method: Parameters<Api>[0], url: string, body?: unknown): Promise<ApiResult<T>> => {
    if (method !== "GET" || url !== "/api/home") return inner<T>(method, url, body);
    const me = await inner<HomeResponse["profile"]>("GET", "/api/me");
    if (!me.ok) return me;
    const tolerant = async <U,>(path: string) => { try { return await inner<U>("GET", path); } catch { return null; } };
    const list = await tolerant<HomeResponse["weeks"]>("/api/weeks");
    const first = list?.ok ? list.data.weeks[0]?.weekStart : undefined;
    const latest = first ? await tolerant<NonNullable<HomeResponse["week"]>>(`/api/weeks/${first}`) : null;
    return { ok: true, data: { profile: me.data, weeks: list?.ok ? list.data : weeks(), week: latest?.ok ? latest.data : null } satisfies HomeResponse } as ApiResult<T>;
  }) as Api;
}

export function renderApp(context: ReturnType<typeof appDeps>, url = "/") {
  // La mémoire du site vit autant que la page : chaque essai repart d'une page neuve.
  forgetMemory();
  history.replaceState(null, "", url);
  return { user: userEvent.setup(), ...render(<App deps={context.deps} />) };
}

/** Le premier lien « Se connecter avec Steam » : le visiteur en a un dans l'en-tête et un dans le bandeau. */
export const signInLink = async () => (await screen.findAllByRole("link", { name: "Se connecter avec Steam" }))[0]!;
