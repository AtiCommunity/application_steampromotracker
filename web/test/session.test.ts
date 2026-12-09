import { expect, test } from "vitest";
import { createStore } from "../src/device/store.ts";
import {
  deleteOwnAccount, expireSession, flushPendingLogout, signOut, startSession,
} from "../src/session/session.ts";
import { ownerOf, publicHomeKey, rememberedWeek, rememberedWeeks, takeArrivalHome } from "../src/data/memory.ts";
import { home, profile, publicHome, week, weeks } from "./helpers/data.ts";
import { expired, fail, fakeApi, offline, ok, type Answer, hold } from "./helpers/fake-api.ts";
import { fakePush } from "./helpers/fake-push.ts";
import { memoryStorage } from "./helpers/storage.ts";

const AT = "2026-12-01T10:00:00.000Z";

function setup(routes: Record<string, Answer>, saved = true) {
  const store = createStore(memoryStorage());
  if (saved) {
    store.saveProfile(profile());
    store.saveWeeks(weeks(), AT);
    store.saveWeek(week(), AT);
  }
  const api = fakeApi(routes);
  const device = fakePush();
  return { deps: { api: api.api, store, push: device.push }, store, api, device };
}
const emptied = (store: ReturnType<typeof createStore>) =>
  expect([store.profile(), store.weeks(), store.week("2026-11-30")]).toEqual([null, null, null]);

test("connecté : le profil est gardé et l'abonnement de l'appareil rattaché", async () => {
  const { deps, store, device } = setup({ "GET /api/home": ok(home({ locale: "en" })) });
  expect(await startSession(deps, "")).toEqual({ kind: "signedIn", profile: profile({ locale: "en" }), offline: false });
  expect(store.profile()?.locale).toBe("en");
  expect(device.calls).toEqual(["sync"]);
});

test("un autre compte : les données du précédent sont remplacées par les siennes", async () => {
  const mine = { ...home({ steamid: "autre" }), weeks: weeks({ weeks: [{ weekStart: "2026-11-23", count: 7 }] }), week: null };
  const { deps, store } = setup({ "GET /api/home": ok(mine) });
  await startSession(deps, "");
  expect(store.weeks()?.data.weeks).toEqual([{ weekStart: "2026-11-23", count: 7 }]);
  expect(store.week("2026-11-30")).toBeNull();
});

test("connecté : la liste et la semaine de l'arrivée sont gardées sur l'appareil et en mémoire, sans autre appel", async () => {
  const { deps, store, api } = setup({ "GET /api/home": ok(home()) }, false);
  await startSession({ ...deps, now: () => new Date(AT) }, "");
  expect(store.weeks()?.data).toEqual(weeks());
  expect(store.week("2026-11-30")?.data).toEqual(week());
  expect(rememberedWeeks(ownerOf(profile()))?.data).toEqual(weeks());
  expect(rememberedWeek(ownerOf(profile()), "2026-11-30")?.data).toEqual(week());
  expect(api.names()).toEqual(["GET /api/home"]);
});

test("sans profil sur l'appareil et sans session : l'accueil public est lu en même temps, et repris une fois", async () => {
  const { deps, api } = setup({ "GET /api/home": expired, "GET /api/public/home?country=FR&locale=fr": ok(publicHome()) }, false);
  await startSession(deps, "", { country: "FR", locale: "fr" });
  expect(api.names().sort()).toEqual(["GET /api/home", "GET /api/public/home?country=FR&locale=fr"]);
  expect(takeArrivalHome(publicHomeKey("FR", "fr"))).toEqual(publicHome());
  expect(takeArrivalHome(publicHomeKey("FR", "fr"))).toBeNull();
});

test("un appareil qui garde un profil ne lit pas l'accueil public", async () => {
  const { deps, api } = setup({ "GET /api/home": expired });
  await startSession(deps, "", { country: "FR", locale: "fr" });
  expect(api.names()).toEqual(["GET /api/home"]);
});

test("une session expirée n'affiche plus rien de l'appareil, sans toucher aux alertes", async () => {
  const { deps, store, device } = setup({ "GET /api/home": expired });
  expect(await startSession(deps, "")).toEqual({ kind: "signedOut", notice: null });
  emptied(store);
  expect(device.calls).toEqual([]);
});

test.each([
  ["?inscription=1", null], ["?erreur=connexion", "steam_failed"], ["?erreur=compte", "account_disabled"],
] as const)("non connecté avec %s", async (search, notice) => {
  const { deps } = setup({ "GET /api/home": expired }, false);
  expect(await startSession(deps, search)).toEqual({ kind: "signedOut", notice });
});

test.each(["offline", "unreachable", "internal", "too_many_requests"] as const)(
  "%s avec un profil gardé : l'application s'ouvre hors connexion", async (error) => {
    const { deps } = setup({ "GET /api/home": fail(error, 500) });
    expect(await startSession(deps, "")).toEqual({ kind: "signedIn", profile: profile(), offline: true });
  });

test("sans réponse et sans rien sur l'appareil : injoignable", async () => {
  const { deps } = setup({ "GET /api/home": offline }, false);
  expect(await startSession(deps, "")).toEqual({ kind: "unreachable" });
});

test("déconnexion réussie : appareil vidé, alertes coupées, rien en attente", async () => {
  const { deps, store, api, device } = setup({ "POST /api/logout": ok({ ok: true }) });
  expect(await signOut(deps)).toEqual({ kind: "signedOut", notice: null });
  emptied(store);
  expect(device.calls).toEqual(["forget"]);
  expect(api.names()).toEqual(["POST /api/logout"]);
  expect(store.logoutPending()).toBe(false);
});

test("déconnexion sans réseau : appareil vidé, alertes coupées, session fermée au retour sans rouvrir l'application", async () => {
  const { deps, store, api, device } = setup({
    "POST /api/logout": [offline, offline, ok({ ok: true })], "GET /api/home": expired,
  });
  expect(await signOut(deps)).toEqual({ kind: "signedOut", notice: "logout_pending" });
  emptied(store);
  expect(device.calls).toEqual(["forget"]);
  expect(store.logoutPending()).toBe(true);
  // Rechargement toujours sans réseau : on n'interroge pas le profil et on n'ouvre rien.
  expect(await startSession(deps, "")).toEqual({ kind: "signedOut", notice: "logout_pending" });
  expect(api.names()).not.toContain("GET /api/home");
  // Le réseau revient : la session est fermée avant tout le reste.
  expect(await startSession(deps, "")).toEqual({ kind: "signedOut", notice: null });
  expect(api.names()).toEqual(["POST /api/logout", "POST /api/logout", "POST /api/logout", "GET /api/home"]);
  expect(store.logoutPending()).toBe(false);
});

test("flushPendingLogout : rien à faire sans attente", async () => {
  const { deps, api } = setup({});
  expect(await flushPendingLogout(deps)).toBe(true);
  expect(api.calls).toEqual([]);
});

test("supprimer son compte efface l'appareil", async () => {
  const { deps, store, device } = setup({ "DELETE /api/me": ok({ ok: true }) });
  expect(await deleteOwnAccount(deps)).toEqual({ kind: "signedOut", notice: "account_deleted" });
  emptied(store);
  expect(device.calls).toEqual(["forget"]);
});

test("supprimer son compte sans réseau ne supprime rien", async () => {
  const { deps, store, device } = setup({ "DELETE /api/me": offline });
  expect(await deleteOwnAccount(deps)).toBe("offline");
  expect(store.weeks()).not.toBeNull();
  expect(device.calls).toEqual([]);
});

test("expiration en cours d'usage : appareil vidé, alertes gardées", () => {
  const { deps, store, device } = setup({});
  expect(expireSession(deps)).toEqual({ kind: "signedOut", notice: "expired" });
  emptied(store);
  expect(device.calls).toEqual([]);
});

test("une réponse du profil arrivée après la déconnexion n'écrit rien et ne reconnecte pas", async () => {
  const { deps, store } = setup({ "GET /api/home": ok(home()), "POST /api/logout": ok({ ok: true }) });
  const slow = hold(deps.api, "GET /api/home");
  const starting = startSession({ ...deps, api: slow.api }, "");
  await signOut(deps);
  slow.release();
  expect(await starting).toBeNull();
  emptied(store);
});

test("un refus arrivé après un changement de compte ne vide pas le nouveau", async () => {
  const { deps, store } = setup({ "GET /api/home": expired });
  const slow = hold(deps.api, "GET /api/home");
  const starting = startSession({ ...deps, api: slow.api }, "");
  store.saveProfile(profile({ steamid: "autre" }));
  slow.release();
  expect(await starting).toBeNull();
  expect(store.profile()?.steamid).toBe("autre");
});

test("déconnexion : l'écran est prévenu avant que le serveur réponde", async () => {
  const { deps } = setup({ "POST /api/logout": ok({ ok: true }) });
  const slow = hold(deps.api, "POST /api/logout");
  const left: unknown[] = [];
  const leaving = signOut({ ...deps, api: slow.api }, (state) => left.push(state));
  expect(left).toEqual([{ kind: "signedOut", notice: null }]);
  slow.release();
  await leaving;
});
