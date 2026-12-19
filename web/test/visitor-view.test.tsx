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
  for (const name of ["Grosses remises", "Mieux notés", "Dernières nouveautés"]) {
    // Le bandeau s'affiche avant les rubriques : on attend leurs titres au lieu de les lire d'emblée.
    expect(await screen.findByRole("heading", { level: 2, name })).toBeTruthy();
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

test("« Tout voir » de chaque rubrique ouvre Tout, réglé comme la rubrique", async () => {
  renderApp(visitor());
  await screen.findByRole("heading", { level: 2, name: "Grosses remises" });
  const links = screen.getAllByRole("link", { name: /^Tout voir/ });
  expect(links.map((l) => l.getAttribute("href"))).toEqual([
    "/?categorie=tout&tri=added&sens=desc", "/?categorie=tout&tri=reviews&sens=desc", "/?categorie=tout&tri=discount&sens=desc",
  ]);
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

const ALL = "GET /api/public/games?category=all&search=&sort=discount&dir=desc&offset=0&country=FR&locale=fr&week=2026-11-30";
const TAGS = "GET /api/public/tags?country=FR&locale=fr&week=2026-11-30";

test("« Tout » s'ouvre pour le visiteur : liste par remise, sans « Recommandé » ni choix du compte", async () => {
  const context = visitor({ [ALL]: ok({ total: 2, games: [game({ appid: 7, name: "Septième" }), game({ appid: 8, name: "Huitième" })] }) });
  const { user } = renderApp(context);
  await waitFor(() => expect(document.querySelector(".skel")).toBeNull());
  await user.click(await screen.findByRole("link", { name: "Tout" }));
  expect(await screen.findByText("Septième")).toBeTruthy();
  expect(location.search).toBe("?categorie=tout");
  expect(screen.queryByText(/🔒/)).toBeNull();
  const sort = screen.getByRole("combobox", { name: "Trier" }) as HTMLSelectElement;
  expect([...sort.options].map((o) => o.value)).toEqual(["discount", "price", "reviews", "remaining", "added", "name"]);
  expect(sort.value).toBe("discount");
  const choices = within(screen.getByText("Afficher").closest("details")!).getAllByRole("button").map((b) => b.textContent);
  expect(choices).toEqual(["Tous les jeux", "Dernières nouveautés", "Derniers moments pour acheter", "Bien notés"]);
  // La remise minimale est un réglage du compte.
  expect(screen.queryByText("Remise minimale")).toBeNull();
  expect(context.api.names().some((r) => r.includes("/api/weeks"))).toBe(false);
});

test("Tout : un tri, une recherche et les étiquettes se lisent sur la route publique", async () => {
  const price = "GET /api/public/games?category=all&search=&sort=price&dir=asc&offset=0&country=FR&locale=fr&week=2026-11-30";
  const context = visitor({ [ALL]: ok({ total: 1, games: [game({ appid: 7, name: "Septième" })] }), [price]: ok({ total: 1, games: [game({ appid: 9, name: "Neuvième" })] }),
    [TAGS]: ok({ tags: [] }) });
  const { user } = renderApp(context, "/?categorie=tout");
  await screen.findByText("Septième");
  await user.selectOptions(screen.getByRole("combobox", { name: "Trier" }), "price");
  expect(await screen.findByText("Neuvième")).toBeTruthy();
});

test("Tout : « Recommandé » et un sous-ensemble du compte dans l'adresse retombent sur Tout par remise", async () => {
  const context = visitor({ [ALL]: ok({ total: 1, games: [game({ appid: 7, name: "Septième" })] }) });
  renderApp(context, "/?categorie=tout&afficher=a-offrir&tri=recommended");
  expect(await screen.findByText("Septième")).toBeTruthy();
});

test.each(["/parametres", "/?categorie=suivis"])("%s ramène le visiteur à l'accueil", async (url) => {
  renderApp(visitor(), url);
  await screen.findByRole("heading", { level: 2, name: "Grosses remises" });
  await waitFor(() => expect(location.pathname + location.search).toBe("/"));
});

test("changer de pays relit l'aperçu et garde le choix sur l'appareil", async () => {
  const context = visitor({ "GET /api/public/home?country=US&locale=fr": ok(publicHome({ country: "US", leads: {
    discounts: [game({ appid: 77, name: "Jeu américain" })], topRated: [], news: [], ending: [] } })) });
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
    weekStart: null, countries: [], leads: { discounts: [], topRated: [], news: [], ending: [] } })) }));
  expect(await screen.findByText(/Pas encore de promos pour ce pays/)).toBeTruthy();
});

test("hors connexion : message et nouvel essai", async () => {
  // La première lecture est celle de l'arrivée (sans réponse, la vue relit) ; la troisième est le nouvel essai.
  const context = visitor({ "GET /api/public/home?country=FR&locale=fr": [offline, offline, ok(publicHome())] });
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

const HISTORY = { points: [
  { weekStart: "2026-11-23", discountPct: 40, bestDiscountPct: 40, finalCents: 600, originalCents: 1000 },
  { weekStart: "2026-11-30", discountPct: 70, bestDiscountPct: 70, finalCents: 300, originalCents: 1000 }],
  lowestCents: 300, lowestWeek: "2026-11-30", sinceWeek: "2026-11-23" };

test("ouvrir un jeu montre sa fiche et son historique de prix, lu sur la route publique", async () => {
  const context = visitor({ "GET /api/public/games/1/history?country=FR": ok(HISTORY) });
  const { user } = renderApp(context);
  await user.click((await screen.findAllByRole("link", { name: /Jeu 1/ }))[0]!);
  expect(await screen.findByRole("link", { name: "Voir sur Steam" })).toBeTruthy();
  await waitFor(() => expect(context.api.names()).toContain("GET /api/public/games/1/history?country=FR"));
  expect(context.api.names().some((n) => n.includes("/api/games/"))).toBe(false);
});

test("Historique : les semaines relevées au pays du visiteur, et l'ouverture d'une semaine passée", async () => {
  const past = publicHome({ weekStart: "2026-11-23", leads: { discounts: [game({ appid: 21, name: "Ancien jeu" })], topRated: [], news: [], ending: [] } });
  const context = visitor({
    "GET /api/public/weeks?country=FR&locale=fr": ok({ country: "FR", locale: "fr", countries: ["FR", "US"],
      weeks: [{ weekStart: "2026-11-30", count: 120 }, { weekStart: "2026-11-23", count: 80 }] }),
    "GET /api/public/home?country=FR&locale=fr&week=2026-11-23": ok(past),
    "GET /api/public/games?category=all&search=&sort=discount&dir=desc&offset=0&country=FR&locale=fr&week=2026-11-23":
      ok({ total: 1, games: [game({ appid: 21, name: "Ancien jeu" })] }),
    "GET /api/public/tags?country=FR&locale=fr&week=2026-11-23": ok({ tags: [] }),
  });
  const { user } = renderApp(context);
  await waitFor(() => expect(document.querySelector(".skel")).toBeNull());
  await user.click(await screen.findByRole("link", { name: "Historique" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Historique" })).toBeTruthy();
  const rows = await screen.findAllByRole("listitem");
  expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining("120"), expect.stringContaining("80")]);
  await user.click(within(rows[1]!).getByRole("link"));
  expect((await screen.findAllByText("Ancien jeu"))[0]).toBeTruthy();
  expect(location.pathname + location.search).toBe("/semaines/2026-11-23?categorie=tout");
  expect(screen.queryByRole("navigation", { name: "Catégories" })).toBeNull();
  // Aucune route du compte n'est lue.
  expect(context.api.names().some((n) => n.startsWith("GET /api/weeks"))).toBe(false);
});

test("une semaine inconnue : l'erreur est dite, l'historique reste à portée", async () => {
  const context = visitor({ "GET /api/public/home?country=FR&locale=fr&week=2026-01-05": { ok: false, error: "not_found", status: 404 } });
  renderApp(context, "/semaines/2026-01-05");
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Historique" })).toBeTruthy();
});

test("l'accueil public n'est lu qu'une fois à l'arrivée : la lecture de l'arrivée est reprise par la vue", async () => {
  const context = visitor();
  renderApp(context);
  await screen.findByRole("heading", { level: 2, name: "Grosses remises" });
  expect(context.api.names().filter((name) => name.startsWith("GET /api/public/home"))).toEqual(["GET /api/public/home?country=FR&locale=fr"]);
});

const US_HOME = "GET /api/public/home?country=US&locale=fr";

test("sans réglage gardé, le visiteur voit le magasin du pays de son IP, sans le garder", async () => {
  const context = visitor({
    "GET /api/public/geo": ok({ country: "US" }),
    [US_HOME]: ok(publicHome({ country: "US" })),
  });
  renderApp(context);
  expect(await screen.findByRole("heading", { level: 2, name: "Grosses remises" })).toBeTruthy();
  expect(context.api.calls.map((c) => c.route)).toContain(US_HOME);
  expect(context.api.calls.map((c) => c.route)).not.toContain("GET /api/public/home?country=FR&locale=fr");
  // Pas de réglage écrit : le pays déduit n'est qu'une valeur de départ.
  expect(context.deps.visitor.hasSaved()).toBe(false);
});

test("un réglage déjà gardé prime sur l'IP : la géolocalisation n'est même pas demandée", async () => {
  const context = visitor({ "GET /api/public/geo": ok({ country: "US" }) });
  context.deps.visitor.save({ country: "FR", locale: "fr" });
  renderApp(context);
  await screen.findByRole("heading", { level: 2, name: "Grosses remises" });
  expect(context.api.calls.map((c) => c.route)).not.toContain("GET /api/public/geo");
});

test("géolocalisation en échec : le pays de la langue reste", async () => {
  const context = visitor({ "GET /api/public/geo": offline });
  renderApp(context);
  expect(await screen.findByRole("heading", { level: 2, name: "Grosses remises" })).toBeTruthy();
});
