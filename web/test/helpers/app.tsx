import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App, type AppDeps } from "../../src/App.tsx";
import type { PushDevice } from "../../src/device/push.ts";
import { createStore } from "../../src/device/store.ts";
import { fakeApi, type Answer } from "./fake-api.ts";
import { fakePush } from "./fake-push.ts";
import { memoryStorage } from "./storage.ts";

export function appDeps(routes: Record<string, Answer>, over: { push?: PushDevice } = {}) {
  const storage = memoryStorage();
  const api = fakeApi({
    "GET /api/sessions": { ok: true, data: { devices: [] } },
    "PUT /api/session/device": { ok: true, data: { ok: true } },
    // Le panneau de filtres lit les étiquettes dès qu'il s'affiche.
    "GET /api/weeks/2026-11-30/tags": { ok: true, data: { tags: [] } },
    "GET /api/weeks/2026-11-23/tags": { ok: true, data: { tags: [] } },
    ...routes,
  });
  const assigned: string[] = [];
  const deps: AppDeps = {
    api: api.api, store: createStore(storage), push: over.push ?? fakePush().push, installer: null,
    now: () => new Date("2026-12-01T10:00:00.000Z"), assign: (url) => { assigned.push(url); api.calls.push({ route: `assign ${url}`, body: null }); },
  };
  return { deps, api, storage, assigned };
}

export function renderApp(context: ReturnType<typeof appDeps>, url = "/") {
  history.replaceState(null, "", url);
  return { user: userEvent.setup(), ...render(<App deps={context.deps} />) };
}
