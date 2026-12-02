import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Game } from "../../server/src/api.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, page, profile, week, weeks } from "./helpers/data.ts";
import { expired, fail, hold, offline, ok, type Answer } from "./helpers/fake-api.ts";

let wide = true;
beforeEach(() => {
  wide = true;
  // Ni aperçu à côté de la liste, ni (grand écran) fiche plein écran.
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query, matches: wide && query === "(min-width: 700px)", addEventListener() {}, removeEventListener() {},
  }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const LIST = (category: string) => `GET /api/weeks/2026-11-30/games?category=${category}&search=&sort=recommended&offset=0`;
const games = (over: Partial<Game> = {}): Game[] => [game({ appid: 1, ...over }), game({ appid: 2 }), game({ appid: 3 })];
const routes = (over: Record<string, Answer> = {}, shown = games()): Record<string, Answer> => ({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
  "GET /api/weeks/2026-11-30": ok(week("2026-11-30", shown)),
  [LIST("all")]: ok(page(shown)), [LIST("followed")]: ok(page([])), ...over,
});
const show = async (context: ReturnType<typeof appDeps>, url = "/?categorie=tout") => {
  const view = renderApp(context, url);
  await screen.findByRole("heading", { level: 3, name: "Jeu 1" });
  return view;
};
const row = (name: string) => within(screen.getByRole("heading", { level: 3, name }).closest("li")!);
const names = () => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const calls = (context: ReturnType<typeof appDeps>) => context.api.names();
const bodies = (context: ReturnType<typeof appDeps>, route: string) =>
  context.api.calls.filter((c) => c.route === route).map((c) => c.body);

test("suivre : aria-pressed passe à vrai, sans recharger ; suivre à nouveau retire le suivi", async () => {
  const context = appDeps(routes({ "PUT /api/games/1/mark": ok({}), "DELETE /api/games/1/mark": ok({}) }));
  const { user } = await show(context);
  const before = calls(context).length;
  const heart = () => row("Jeu 1").getByRole("button", { name: "Suivre" });
  expect(heart().getAttribute("aria-pressed")).toBe("false");
  await user.click(heart());
  await waitFor(() => expect(heart().getAttribute("aria-pressed")).toBe("true"));
  expect(bodies(context, "PUT /api/games/1/mark")).toEqual([{ mark: "follow" }]);
  expect(calls(context).slice(before)).toEqual(["PUT /api/games/1/mark"]);
  await waitFor(() => expect((heart() as HTMLButtonElement).disabled).toBe(false));
  await user.click(heart());
  await waitFor(() => expect(heart().getAttribute("aria-pressed")).toBe("false"));
  expect(calls(context)).toContain("DELETE /api/games/1/mark");
});

test("un jeu déjà suivi s'affiche pressé", async () => {
  await show(appDeps(routes({}, games({ followed: true }))));
  expect(row("Jeu 1").getByRole("button", { name: "Suivre" }).getAttribute("aria-pressed")).toBe("true");
  expect(row("Jeu 2").getByRole("button", { name: "Suivre" }).getAttribute("aria-pressed")).toBe("false");
});

test("un échec du serveur annule l'appui et le dit", async () => {
  const context = appDeps(routes({ "PUT /api/games/1/mark": fail("too_many_marks", 409) }));
  const { user } = await show(context);
  await user.click(row("Jeu 1").getByRole("button", { name: "Suivre" }));
  expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Trop de jeux suivis ou masqués : retirez-en d'abord quelques-uns.");
  expect(row("Jeu 1").getByRole("button", { name: "Suivre" }).getAttribute("aria-pressed")).toBe("false");
});

test("masquer retire la ligne tout de suite, puis « Jeu masqué. Annuler » reste 8 s", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const context = appDeps(routes({ "PUT /api/games/1/mark": ok({}) }));
  const slow = hold(context.api.api, "PUT /api/games/1/mark");
  context.deps.api = slow.api;
  await show(context);
  fireEvent.click(row("Jeu 1").getByRole("button", { name: "Masquer" }));
  // La ligne part avant même la réponse du serveur.
  expect(names()).toEqual(["Jeu 2", "Jeu 3"]);
  slow.release();
  expect(await screen.findByText("Jeu masqué.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Annuler" })).toBeTruthy();
  expect(bodies(context, "PUT /api/games/1/mark")).toEqual([{ mark: "hide" }]);
  await act(async () => { vi.advanceTimersByTime(7900); });
  expect(screen.queryByText("Jeu masqué.")).not.toBeNull();
  await act(async () => { vi.advanceTimersByTime(200); });
  expect(screen.queryByText("Jeu masqué.")).toBeNull();
  expect(names()).toEqual(["Jeu 2", "Jeu 3"]);
});

test("« Annuler » réaffiche le jeu et retire le masque côté serveur", async () => {
  const context = appDeps(routes({ "PUT /api/games/1/mark": ok({}), "DELETE /api/games/1/mark": ok({}) }));
  const { user } = await show(context);
  await user.click(row("Jeu 1").getByRole("button", { name: "Masquer" }));
  await user.click(await screen.findByRole("button", { name: "Annuler" }));
  await waitFor(() => expect(names()).toEqual(["Jeu 1", "Jeu 2", "Jeu 3"]));
  expect(calls(context)).toContain("DELETE /api/games/1/mark");
  expect(screen.queryByText("Jeu masqué.")).toBeNull();
});

test("masquer échoue : la ligne revient et l'erreur s'affiche", async () => {
  const context = appDeps(routes({ "PUT /api/games/1/mark": fail("internal", 500) }));
  const { user } = await show(context);
  await user.click(row("Jeu 1").getByRole("button", { name: "Masquer" }));
  await screen.findByRole("alert");
  expect(names()).toEqual(["Jeu 1", "Jeu 2", "Jeu 3"]);
  expect(screen.queryByText("Jeu masqué.")).toBeNull();
});

test("l'onglet « Suivis » liste les jeux suivis", async () => {
  const followed = [game({ appid: 7, followed: true })];
  const context = appDeps(routes({ [LIST("followed")]: ok(page(followed)) }));
  const { user } = await show(context);
  await user.click(within(screen.getByRole("navigation", { name: "Catégories" })).getByRole("link", { name: "Suivis" }));
  expect(await screen.findByRole("heading", { level: 3, name: "Jeu 7" })).toBeTruthy();
  expect(location.search).toBe("?categorie=suivis");
  expect(row("Jeu 7").getByRole("button", { name: "Suivre" }).getAttribute("aria-pressed")).toBe("true");
});

test("l'onglet « Suivis » vide le dit", async () => {
  renderApp(appDeps(routes()), "/?categorie=suivis");
  expect(await screen.findByText("Vous ne suivez aucun jeu en promo cette semaine.")).toBeTruthy();
});

test("la fiche a les mêmes boutons ; masquer depuis la fiche la ferme", async () => {
  wide = false;
  const context = appDeps(routes({ "PUT /api/games/1/mark": ok({}) }));
  const { user } = await show(context, "/?categorie=tout&jeu=1");
  const panel = await screen.findByRole("dialog");
  const inside = within(panel);
  expect(inside.getByRole("button", { name: "Suivre" }).getAttribute("aria-pressed")).toBe("false");
  await user.click(inside.getByRole("button", { name: "Masquer" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(names()).toEqual(["Jeu 2", "Jeu 3"]);
  expect(await screen.findByText("Jeu masqué.")).toBeTruthy();
});

test("hors connexion : suivre et masquer sont désactivés et disent pourquoi", async () => {
  const context = appDeps({ "GET /api/me": offline, "GET /api/weeks": offline, "GET /api/weeks/2026-11-30": offline });
  context.deps.store.saveProfile(profile());
  context.deps.store.saveWeeks(weeks(), "2026-12-01T04:00:00.000Z");
  context.deps.store.saveWeek(week("2026-11-30", games()), "2026-12-01T04:00:00.000Z");
  renderApp(context, "/");
  await screen.findByRole("heading", { level: 3, name: "Jeu 2" });
  const follow = row("Jeu 2").getByRole("button", { name: "Suivre" }) as HTMLButtonElement;
  const hide = row("Jeu 2").getByRole("button", { name: "Masquer" }) as HTMLButtonElement;
  expect([follow.disabled, hide.disabled]).toEqual([true, true]);
  expect(follow.title).toBe("Pas de connexion au réseau.");
  expect(hide.title).toBe("Pas de connexion au réseau.");
});

test("session expirée pendant un suivi : retour à la connexion", async () => {
  const context = appDeps(routes({ "PUT /api/games/1/mark": expired }));
  const { user } = await show(context);
  await user.click(row("Jeu 1").getByRole("button", { name: "Suivre" }));
  expect(await screen.findByRole("link", { name: "Se connecter avec Steam" })).toBeTruthy();
});

test("réglages : « Jeux masqués » réaffiche un jeu", async () => {
  const context = appDeps({
    "GET /api/me": ok(profile()),
    "GET /api/marks": ok({ follow: [{ appid: 5, name: "Suivi" }], hide: [{ appid: 9, name: "Jeu caché" }, { appid: 8, name: "Autre" }] }),
    "DELETE /api/games/9/mark": ok({}),
  });
  const { user } = renderApp(context, "/parametres");
  const section = within(await screen.findByRole("region", { name: "Jeux masqués" }));
  expect(await section.findByText("Jeu caché")).toBeTruthy();
  expect(section.queryByText("Suivi")).toBeNull();
  await user.click(section.getByRole("button", { name: "Réafficher Jeu caché" }));
  await waitFor(() => expect(section.queryByText("Jeu caché")).toBeNull());
  expect(section.getByText("Autre")).toBeTruthy();
});

test("réglages : aucun jeu masqué, et session expirée", async () => {
  const none = appDeps({ "GET /api/me": ok(profile()), "GET /api/marks": ok({ follow: [], hide: [] }) });
  renderApp(none, "/parametres");
  expect(await screen.findByText("Aucun jeu masqué.")).toBeTruthy();
  cleanup();
  const out = appDeps({ "GET /api/me": [ok(profile()), expired], "GET /api/marks": expired });
  renderApp(out, "/parametres");
  expect(await screen.findByRole("link", { name: "Se connecter avec Steam" })).toBeTruthy();
});
