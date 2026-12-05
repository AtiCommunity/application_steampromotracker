import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { appDeps, renderApp, signInLink } from "./helpers/app.tsx";
import { game, publicHome } from "./helpers/data.ts";
import { expired, offline, ok } from "./helpers/fake-api.ts";

afterEach(cleanup);

const BANNER = "Voici un aperçu des promos de la semaine";
const visitor = (extra: Record<string, never | unknown> = {}) => appDeps({ "GET /api/me": expired, ...extra } as never);

test("le visiteur voit les trois rubriques ouvertes et le bandeau, et aucune rubrique du compte", async () => {
  renderApp(visitor());
  expect(await screen.findByRole("heading", { level: 2, name: BANNER })).toBeTruthy();
  for (const name of ["Grosses remises", "Mieux notés", "Nouveautés"]) {
    expect(screen.getByRole("heading", { level: 2, name })).toBeTruthy();
  }
  for (const name of ["Pour vous", "À offrir", "Suivis"]) {
    expect(screen.queryByRole("heading", { level: 2, name })).toBeNull();
  }
  // Les quatre avantages sont dans le bandeau.
  const perks = within(screen.getByRole("region", { name: BANNER }));
  expect(perks.getByText("Ma liste de souhaits Steam en promo")).toBeTruthy();
  expect(perks.getByText("Les jeux que vous possédez déjà et qui sont en promo : offrez-les à vos amis.")).toBeTruthy();
});

test("aucune carte n'a de bouton Suivre ni de menu", async () => {
  renderApp(visitor());
  await screen.findByRole("heading", { level: 2, name: "Grosses remises" });
  expect(screen.queryAllByRole("button", { name: /Suivre|Masquer/ })).toEqual([]);
});

test("« Tout voir » de chaque rubrique mène à la connexion Steam", async () => {
  renderApp(visitor());
  await screen.findByRole("heading", { level: 2, name: "Grosses remises" });
  const links = screen.getAllByRole("link", { name: "Se connecter pour tout voir" });
  expect(links).toHaveLength(3);
  expect(links.every((l) => l.getAttribute("href") === "/api/auth/steam/start")).toBe(true);
});

test("la croix ferme le bandeau et le garde fermé ; le bouton le rouvre", async () => {
  const context = visitor();
  const { user } = renderApp(context);
  await user.click(await screen.findByRole("button", { name: "Fermer le bandeau" }));
  expect(screen.queryByRole("heading", { level: 2, name: BANNER })).toBeNull();
  expect(context.deps.visitor.bannerClosed()).toBe(true);
  expect((await signInLink()).getAttribute("href")).toBe("/api/auth/steam/start");
  await user.click(screen.getByRole("button", { name: "Ce que la connexion Steam apporte" }));
  expect(screen.getByRole("heading", { level: 2, name: BANNER })).toBeTruthy();
  expect(context.deps.visitor.bannerClosed()).toBe(false);
});

test("« Tout » porte un cadenas et rouvre le bandeau au lieu de naviguer", async () => {
  const context = visitor();
  context.deps.visitor.closeBanner();
  const { user } = renderApp(context);
  await user.click(await screen.findByRole("button", { name: /^Tout/ }));
  expect(screen.getByRole("heading", { level: 2, name: BANNER })).toBeTruthy();
  expect(location.search).toBe("");
});

test.each(["/historique", "/parametres", "/?categorie=tout", "/semaines/2026-11-30"])("%s ramène le visiteur à l'accueil", async (url) => {
  renderApp(visitor(), url);
  await screen.findByRole("heading", { level: 2, name: "Grosses remises" });
  await waitFor(() => expect(location.pathname + location.search).toBe("/"));
});

test("changer de pays relit l'aperçu et garde le choix sur l'appareil", async () => {
  const context = visitor({ "GET /api/public/home?country=US&locale=fr": ok(publicHome({ country: "US", leads: {
    discounts: [game({ appid: 77, name: "Jeu américain" })], topRated: [], news: [] } })) });
  const { user } = renderApp(context);
  await user.selectOptions(await screen.findByLabelText("Pays et devise"), "US");
  expect(await screen.findByText("Jeu américain")).toBeTruthy();
  expect(context.deps.visitor.read("fr-FR")).toEqual({ country: "US", locale: "fr" });
});

test("changer de langue passe l'interface en anglais", async () => {
  const { user } = renderApp(visitor());
  await user.selectOptions(await screen.findByLabelText("Langue"), "en");
  expect(await screen.findByRole("heading", { level: 2, name: "Here is a preview of this week's deals" })).toBeTruthy();
  expect(document.documentElement.lang).toBe("en");
});

test("un pays sans relevé : le pays rendu par le serveur est celui qui s'affiche", async () => {
  renderApp(visitor({ "GET /api/public/home?country=FR&locale=fr": ok(publicHome({ country: "US" })) }));
  const select = await screen.findByLabelText("Pays et devise");
  await waitFor(() => expect((select as HTMLSelectElement).value).toBe("US"));
});

test("aucune promo : le message dit de revenir, sans plantage", async () => {
  renderApp(visitor({ "GET /api/public/home?country=FR&locale=fr": ok(publicHome({
    weekStart: null, countries: [], leads: { discounts: [], topRated: [], news: [] } })) }));
  expect(await screen.findByText(/Pas encore de promos pour ce pays/)).toBeTruthy();
});

test("hors connexion : message et nouvel essai", async () => {
  const context = visitor({ "GET /api/public/home?country=FR&locale=fr": [offline, ok(publicHome())] });
  const { user } = renderApp(context);
  expect((await screen.findByRole("alert")).textContent).toContain("Pas de connexion");
  await user.click(screen.getByRole("button", { name: "Réessayer" }));
  expect(await screen.findByRole("heading", { level: 2, name: "Grosses remises" })).toBeTruthy();
});

test.each([
  ["/?erreur=connexion", "La connexion avec Steam n'a pas abouti"],
  ["/?erreur=compte", "Ce compte est désactivé"],
])("l'avis %s reste affiché sur la vue visiteur", async (url, text) => {
  renderApp(visitor(), url);
  expect(await screen.findByText(new RegExp(text))).toBeTruthy();
});

test("ouvrir un jeu montre sa fiche sans lire l'historique de prix", async () => {
  const context = visitor();
  const { user } = renderApp(context);
  await user.click((await screen.findAllByRole("link", { name: /Jeu 1/ }))[0]!);
  expect(await screen.findByRole("link", { name: "Voir sur Steam" })).toBeTruthy();
  expect(context.api.names().some((n) => n.includes("/history"))).toBe(false);
});
