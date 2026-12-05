/**
 * Hors connexion : chaque essai a son propre faux serveur et l'arrête. La coupure vaut ainsi aussi
 * pour le service worker, que la coupure simulée de certains moteurs n'atteint pas.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { startFakeServer } from "./fake-server.ts";
import { localImages, signedIn, openMenu } from "./helpers.ts";

async function visitThenCut(page: Page, context: BrowserContext, beforeCut: (page: Page) => Promise<void> = async () => {}) {
  await localImages(context);
  const server = await startFakeServer(0);
  await signedIn(context, server.url);
  await page.goto(server.url);
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
    }
  });
  await beforeCut(page);
  await server.stop();
  return server;
}

test("après une visite, la semaine s'ouvre sans serveur, avec « Hors connexion »", async ({ page, context }) => {
  await visitThenCut(page, context);
  await page.reload();
  await expect(page.getByText(/Hors connexion/).first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
});

const tab = (page: Page, name: string) => page.getByRole("navigation", { name: "Catégories" }).getByRole("link", { name });

test("hors connexion, un onglet déjà ouvert s'affiche avec ses jeux gardés, même après rechargement", async ({ page, context }) => {
  await visitThenCut(page, context, async (open) => {
    await open.getByRole("link", { name: "Tout voir : Pour vous" }).click();
    await expect(open.locator(".rows > li")).toHaveCount(50);
  });
  await page.reload();
  await expect(page).toHaveURL(/categorie=tout&tri=recommended/);
  await expect(page.locator(".rows > li")).toHaveCount(50);
  await expect(page.getByText("Pas de connexion : cette liste n'a pas été gardée")).toHaveCount(0);
});

test("hors connexion, « Tout » garde les pages lues ; une page non lue renvoie une erreur", async ({ page, context }) => {
  await visitThenCut(page, context, async (open) => {
    await tab(open, "Tout").click();
    await expect(open.locator("a.tile-row")).toHaveCount(50);
    await open.getByRole("button", { name: "Suivant" }).click();
    await expect(open.getByText("Page 2 sur 3")).toBeVisible();
  });
  await page.reload();
  await expect(page.locator("a.tile-row")).toHaveCount(50);
  await expect(page.getByText("Jeux : 128")).toBeVisible();
  await page.getByRole("button", { name: "Suivant" }).click();
  await expect(page.getByText("Page 2 sur 3")).toBeVisible();
  await page.getByRole("button", { name: "Page 3" }).click();
  await expect(page.getByText("Pas de connexion au réseau.")).toBeVisible();
  await expect(page.getByText("Page 2 sur 3")).toBeVisible();
  await expect(page.locator("a.tile-row")).toHaveCount(50);
});

test("hors connexion, une catégorie jamais ouverte le dit et ne montre aucun jeu", async ({ page, context }) => {
  await visitThenCut(page, context);
  await page.reload();
  await page.getByRole("link", { name: "Tout voir : Grosses remises" }).click();
  await expect(page.getByText("Pas de connexion : cette liste n'a pas été gardée sur cet appareil.")).toBeVisible();
  await expect(page.locator("a.tile-row")).toHaveCount(0);
});

test("se déconnecter sans serveur efface tout de l'appareil, même après rechargement", async ({ page, context }) => {
  await visitThenCut(page, context);
  await page.reload();
  await openMenu(page);
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Paramètres" }).click();
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await page.getByRole("region", { name: "Compte Steam" }).getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByRole("link", { name: "Se connecter avec Steam" }).first()).toBeVisible();
  await page.goto(new URL("/", page.url()).href);
  await expect(page.getByRole("link", { name: "Se connecter avec Steam" }).first()).toBeVisible();
  await expect(page.getByText(/Jeu d'essai/)).toHaveCount(0);
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(kept).not.toContain("Jeu d'essai");
  expect(kept).not.toContain("Compte d'essai");
});
