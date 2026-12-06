import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { ok, type Answer } from "./helpers/fake-api.ts";

let wide = true;
beforeEach(() => {
  wide = true;
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query, matches: wide, addEventListener() {}, removeEventListener() {},
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const routes = (...games: Parameters<typeof week>[1] & object): Record<string, Answer> => ({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
  "GET /api/weeks/2026-11-30": ok(week("2026-11-30", games.length ? games : [game({ appid: 10 }), game({ appid: 20 })])),
});
const tile = (appid: number) => document.querySelector<HTMLAnchorElement>(`a.tile[data-appid="${appid}"]`)!;
const sheet = () => screen.queryByRole("complementary") ?? screen.queryByRole("dialog");

async function open(appid = 10, url = "/") {
  const context = appDeps(routes());
  const view = renderApp(context, url);
  await screen.findByRole("heading", { name: "Jeu 20" });
  await view.user.click(tile(appid));
  return view;
}

test("l'adresse ?jeu= ouvre la fiche dès le premier chargement, avec tout son contenu", async () => {
  // La fin prévue (8 décembre) doit rester à plus de 3 jours : sans cela « Se termine bientôt » remplace « Nouveau ».
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T12:00:00Z") });
  onTestFinished(() => { vi.useRealTimers(); });
  renderApp(appDeps(routes(game({ appid: 10, isNew: true, endsAt: "2026-12-08T18:00:00.000Z" }))), "/?jeu=10");
  const panel = await screen.findByRole("complementary");
  const inside = within(panel);
  expect(inside.getByRole("heading", { level: 2, name: "Jeu 10" })).toBeTruthy();
  expect(panel.querySelector("img")).toBeTruthy();
  expect(panel.textContent).toContain("-75 %");
  expect(panel.textContent).toContain("4,99€");
  expect(panel.querySelector("s")?.textContent?.replace(/\s/g, " ")).toBe("19,99 €");
  expect(panel.textContent).toContain("92 % d'avis positifs");
  expect(panel.textContent).toContain("Fin prévue le 8 décembre");
  expect(inside.getByText("Nouveau")).toBeTruthy();
  expect(panel.textContent).toContain("Prix relevé le 1er décembre");
  const link = inside.getByRole("link", { name: "Voir sur Steam" });
  expect(link.getAttribute("href")).toBe("https://store.steampowered.com/app/10/");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.getAttribute("rel")).toBe("noopener noreferrer");
});

test("offre terminée sans avis : la date de fin et « Aucun avis »", async () => {
  renderApp(appDeps(routes(game({ appid: 10, reviewPercent: null, endedAt: "2026-12-03T04:00:00.000Z" }))), "/?jeu=10");
  const panel = await screen.findByRole("complementary");
  expect(panel.textContent).toContain("Terminée le 3 décembre");
  expect(panel.textContent).toContain("Aucun avis");
  expect(panel.textContent).not.toContain("Fin prévue");
});

test("panneau : la liste reste utilisable ; « Fermer » ferme et rend le focus à la tuile", async () => {
  const { user } = await open();
  expect(sheet()).toBe(screen.getByRole("complementary"));
  expect(tile(10).closest("[inert]")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Fermer" }));
  await waitFor(() => expect(sheet()).toBeNull());
  expect(location.search).toBe("");
  expect(document.activeElement).toBe(tile(10));
});

test("d'une fiche à l'autre : un seul retour suffit à fermer", async () => {
  const { user } = await open();
  const length = history.length;
  await user.click(tile(20));
  expect(within(screen.getByRole("complementary")).getByRole("heading", { name: "Jeu 20" })).toBeTruthy();
  expect(history.length).toBe(length);
  expect(document.activeElement).toBe(tile(20));
});

test("sur téléphone : fenêtre modale, focus dans la fiche, le reste inactif", async () => {
  wide = false;
  await open();
  const dialog = screen.getByRole("dialog");
  expect(dialog.getAttribute("aria-modal")).toBe("true");
  expect(dialog.contains(document.activeElement)).toBe(true);
  expect(tile(10).closest("[inert]")).toBeTruthy();
  expect(document.querySelector("nav")!.hasAttribute("inert")).toBe(true);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  await waitFor(() => expect(sheet()).toBeNull());
  expect(tile(10).closest("[inert]")).toBeNull();
  expect(document.querySelector("nav")!.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(tile(10));
});

test("le retour du navigateur ferme la fiche sans quitter la semaine", async () => {
  await open();
  expect(sheet()).toBeTruthy();
  await act(async () => { history.back(); });
  await waitFor(() => expect(sheet()).toBeNull());
  expect(location.pathname).toBe("/");
  expect(screen.getByRole("heading", { name: "Jeu 20" })).toBeTruthy();
});

test("un jeu absent de la semaine : pas de fiche, et le paramètre disparaît", async () => {
  renderApp(appDeps(routes()), "/?jeu=999");
  await screen.findByRole("heading", { name: "Jeu 20" });
  await waitFor(() => expect(location.search).toBe(""));
  expect(sheet()).toBeNull();
});

test("la fiche liste toutes les étiquettes du jeu", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [game({ appid: 10, tags: ["Roguelike", "Action"] }), game({ appid: 20 })])) });
  const view = renderApp(context, "/");
  await screen.findByRole("heading", { name: "Jeu 20" });
  await view.user.click(tile(10));
  const list = within(sheet()!).getByRole("list", { name: "Étiquettes" });
  expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Roguelike", "Action"]);
});

test("la fiche montre les étiquettes populaires, le « + » déplie les autres", async () => {
  const tags = ["T1", "T2", "T3", "T4", "T5", "T6", "T7"];
  const context = appDeps({ "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [game({ appid: 10, tags }), game({ appid: 20 })])) });
  const view = renderApp(context, "/");
  await screen.findByRole("heading", { name: "Jeu 20" });
  await view.user.click(tile(10));
  const items = () => within(within(sheet()!).getByRole("list", { name: "Étiquettes" })).getAllByRole("listitem")
    .map((li) => li.textContent);
  expect(items()).toEqual(["T1", "T2", "T3", "T4", "T5", "+"]);
  await view.user.click(within(sheet()!).getByRole("button", { name: "Voir les autres étiquettes" }));
  expect(items()).toEqual([...tags, "−"]);
  await view.user.click(within(sheet()!).getByRole("button", { name: "Masquer les autres étiquettes" }));
  expect(items()).toEqual(["T1", "T2", "T3", "T4", "T5", "+"]);
});
