import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { profile, week, weeks } from "./helpers/data.ts";
import { expired, fail, hold, offline, ok } from "./helpers/fake-api.ts";

afterEach(cleanup);

const DATA = { "GET /api/marks": ok({ follow: [], hide: [] }), "GET /api/weeks": ok(weeks()), "GET /api/weeks/2026-11-30": ok(week()) };
const MAIN = { name: /^(Navigation principale|Main navigation)$/ };
const NOTICE = "Site indépendant, non affilié à Valve.";

test("déconnecté : connexion avec Steam et mention de non-affiliation", async () => {
  renderApp(appDeps({ "GET /api/me": expired }));
  const link = await screen.findByRole("link", { name: "Se connecter avec Steam" });
  expect(link.getAttribute("href")).toBe("/api/auth/steam/start");
  expect(screen.getByText(NOTICE)).toBeTruthy();
  expect(screen.queryByLabelText("Code d'invitation")).toBeNull();
  expect(document.documentElement.lang).toBe("fr");
});

test("l'écran de connexion ne propose que Steam, même avec l'ancienne adresse ?inscription=1", async () => {
  renderApp(appDeps({ "GET /api/me": expired }), "/?inscription=1");
  const link = await screen.findByRole("link", { name: "Se connecter avec Steam" });
  expect(link.className).not.toContain("quiet");
  expect(screen.queryByLabelText("Code d'invitation")).toBeNull();
  expect(screen.queryByRole("button", { name: "Créer mon compte" })).toBeNull();
});

test.each([
  ["/?erreur=connexion", "La connexion avec Steam n'a pas abouti"],
  ["/?erreur=compte", "Ce compte est désactivé"],
])("%s a son message", async (url, text) => {
  renderApp(appDeps({ "GET /api/me": expired }), url);
  expect(await screen.findByText(new RegExp(text))).toBeTruthy();
});

test("injoignable : message et nouvel essai", async () => {
  const { user } = renderApp(appDeps({ "GET /api/me": [offline, expired] }));
  await user.click(await screen.findByRole("button", { name: "Réessayer" }));
  expect(await screen.findByRole("link", { name: "Se connecter avec Steam" })).toBeTruthy();
});

test("connecté : trois liens, la page active signalée, la langue du profil appliquée", async () => {
  const { user } = renderApp(appDeps({ "GET /api/me": ok(profile({ locale: "en" })), ...DATA }));
  const week_ = await screen.findByRole("link", { name: "Week" });
  expect(week_.getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("navigation", MAIN).querySelectorAll("a")).toHaveLength(3);
  expect(document.documentElement.lang).toBe("en");
  await user.click(screen.getByRole("link", { name: "History" }));
  expect(location.pathname).toBe("/historique");
  expect(screen.getByRole("link", { name: "History" }).getAttribute("aria-current")).toBe("page");
  expect(screen.queryByText("Offline")).toBeNull();
});

test("hors connexion : bandeau, puis retour à la normale quand le réseau revient", async () => {
  const context = appDeps({ "GET /api/me": [offline, ok(profile())], ...DATA });
  context.deps.store.saveProfile(profile());
  renderApp(context);
  expect(await screen.findByText("Hors connexion")).toBeTruthy();
  window.dispatchEvent(new Event("online"));
  await waitFor(() => expect(screen.queryByText("Hors connexion")).toBeNull());
});

test("avec une déconnexion en attente, le bouton Steam ferme d'abord l'ancienne session", async () => {
  const context = appDeps({ "POST /api/logout": [offline, offline, ok({ ok: true })] });
  context.deps.store.setLogoutPending(true);
  const { user } = renderApp(context);
  const link = await screen.findByRole("link", { name: "Se connecter avec Steam" });
  expect(screen.getByText(/Déconnexion à terminer/)).toBeTruthy();
  await user.click(link);
  expect((await screen.findByRole("alert")).textContent).toContain("Pas de connexion");
  expect(context.assigned).toEqual([]);
  await user.click(link);
  await waitFor(() => expect(context.assigned).toEqual(["/api/auth/steam/start"]));
  expect(context.api.names().slice(-2)).toEqual(["POST /api/logout", "assign /api/auth/steam/start"]);
});

const signInLink = () => screen.findByRole("link", { name: "Se connecter avec Steam" });
const otherTab = () => act(async () => { window.dispatchEvent(new StorageEvent("storage")); });

test("une vérification de session en vol ne reconnecte pas après la déconnexion", async () => {
  const context = appDeps({ "GET /api/me": [offline, ok(profile())], "POST /api/logout": ok({ ok: true }), ...DATA });
  context.deps.store.saveProfile(profile());
  const slow = hold(context.deps.api, "GET /api/me");
  let first = true;
  const real = context.deps.api;
  context.deps.api = ((method, url, body) => {
    if (url === "/api/me" && first) { first = false; return real(method, url, body); }
    return slow.api(method, url, body);
  }) as typeof real;
  const { user } = renderApp(context, "/parametres");
  const leave = await screen.findByRole("button", { name: "Se déconnecter" });
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await user.click(leave);
  await user.click(await screen.findByRole("button", { name: "Se déconnecter" }));
  await signInLink();
  await act(async () => { slow.release(); });
  expect(screen.queryByRole("navigation", MAIN)).toBeNull();
  expect(context.deps.store.profile()).toBeNull();
});

test.each(["/", "/historique", "/parametres"])("%s : la barre n'a que Semaine, Historique, Paramètres", async (url) => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA });
  renderApp(context, url);
  const nav = await screen.findByRole("navigation", MAIN);
  expect(within(nav).queryAllByRole("button")).toEqual([]);
  expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["Semaine", "Historique", "Paramètres"]);
});

test("la déconnexion quitte l'écran sans attendre le serveur", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA, "POST /api/logout": ok({ ok: true }) });
  context.deps.api = hold(context.deps.api, "POST /api/logout").api;
  const { user } = renderApp(context, "/parametres");
  await user.click(await screen.findByRole("button", { name: "Se déconnecter" }));
  await user.click(await screen.findByRole("button", { name: "Se déconnecter" }));
  expect(await signInLink()).toBeTruthy();
  expect(screen.queryByRole("navigation", MAIN)).toBeNull();
});

test("une préférence enregistrée après la déconnexion n'écrit rien", async () => {
  const context = appDeps({
    "GET /api/me": ok(profile()), ...DATA, "PATCH /api/me": ok(profile({ locale: "en" })), "POST /api/logout": ok({ ok: true }),
  });
  const slow = hold(context.deps.api, "PATCH /api/me");
  context.deps.api = slow.api;
  const { user } = renderApp(context, "/parametres");
  await user.selectOptions(await screen.findByLabelText("Langue"), "en");
  await user.click(screen.getByRole("button", { name: "Se déconnecter" }));
  await user.click(await screen.findByRole("button", { name: "Se déconnecter" }));
  await signInLink();
  await act(async () => { slow.release(); });
  expect(screen.queryByRole("navigation", MAIN)).toBeNull();
  expect(context.deps.store.profile()).toBeNull();
});

test("déconnexion dans un autre onglet : celui-ci revient à la connexion", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA });
  renderApp(context);
  await screen.findByRole("navigation", MAIN);
  context.deps.store.wipe();
  await otherTab();
  expect(await signInLink()).toBeTruthy();
  expect(screen.queryByRole("navigation", MAIN)).toBeNull();
});

test("autre compte dans un autre onglet : celui-ci repart sur le nouveau compte", async () => {
  const context = appDeps({ "GET /api/me": [ok(profile()), ok(profile({ steamid: "autre", locale: "en" }))], ...DATA });
  renderApp(context);
  await screen.findByRole("link", { name: "Semaine" });
  context.deps.store.saveProfile(profile({ steamid: "autre", locale: "en" }));
  await otherTab();
  expect(await screen.findByRole("link", { name: "Week" })).toBeTruthy();
});

test("un événement de stockage sans changement de compte ne touche à rien", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA });
  renderApp(context);
  await screen.findByRole("navigation", MAIN);
  await otherTab();
  expect(screen.getByRole("navigation", MAIN)).toBeTruthy();
  expect(context.api.names().filter((n) => n === "GET /api/me")).toHaveLength(1);
});

test("écran « serveur injoignable » : le titre porte le logo et le nom", async () => {
  renderApp(appDeps({ "GET /api/me": offline }));
  const title = await screen.findByRole("heading", { level: 1, name: "Steam Promo Tracker" });
  expect(title.querySelector('img[src="/icon.svg"]')?.getAttribute("alt")).toBe("");
});

test("écran « connexion » : la barre du haut porte le logo et le nom", async () => {
  renderApp(appDeps({ "GET /api/me": expired }));
  await signInLink();
  expect(screen.getByRole("banner").querySelector('img[src="/icon.svg"]')?.getAttribute("alt")).toBe("");
});

test("barre en haut : la marque mène à la semaine en cours, la page courante est signalée", async () => {
  const { user } = renderApp(appDeps({ "GET /api/me": ok(profile()), ...DATA }));
  const nav = await screen.findByRole("navigation", MAIN);
  const brand = screen.getByRole("link", { name: "Steam Promo Tracker" });
  expect(brand.getAttribute("href")).toBe("/");
  expect(brand.closest("header")!.contains(nav)).toBe(true);
  await user.click(screen.getByRole("link", { name: "Historique" }));
  expect(screen.getByRole("link", { name: "Historique" }).getAttribute("aria-current")).toBe("page");
  expect(brand.getAttribute("aria-current")).toBeNull();
  await user.click(brand);
  expect(location.pathname + location.search).toBe("/");
});

test("la mention de non-affiliation est une seule fois en pied de chaque écran", async () => {
  const { user } = renderApp(appDeps({ "GET /api/me": ok(profile()), ...DATA }));
  await screen.findByRole("navigation", MAIN);
  for (const name of ["Semaine", "Historique", "Paramètres"]) {
    await user.click(screen.getByRole("link", { name }));
    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
    expect(screen.getByText(NOTICE).closest("footer")).toBeTruthy();
  }
});

test("la page de connexion dit où l'on se connecte et ce que le site ne reçoit pas", async () => {
  renderApp(appDeps({ "GET /api/me": expired }), "/");
  await signInLink();
  const banner = screen.getByRole("banner");
  expect(banner.textContent).toContain("Steam Promo Tracker");
  expect(within(banner).queryByRole("navigation")).toBeNull();
  expect(screen.getByRole("heading", { level: 1, name: "Connexion" })).toBeTruthy();
  expect(within(screen.getByRole("contentinfo")).getByText("Site indépendant, non affilié à Valve.")).toBeTruthy();
  const points = within(screen.getByRole("list", { name: "À savoir avant de vous connecter" })).getAllByRole("listitem");
  expect(points.map((li) => li.textContent)).toEqual([
    "La connexion se fait sur le site de Steam : ce site ne voit jamais votre mot de passe.",
    "Votre compte est créé à la première connexion.",
  ]);
});
