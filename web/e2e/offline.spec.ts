/**
 * Hors connexion : chaque essai a son propre faux serveur et l'arrête. La coupure vaut ainsi aussi
 * pour le service worker, que la coupure simulée de certains moteurs n'atteint pas.
 */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { startFakeServer } from "./fake-server.ts";
import { localImages, signedIn } from "./helpers.ts";

async function visitThenCut(page: Page, context: BrowserContext) {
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

test("hors connexion, un onglet de catégorie s'ouvre avec les données gardées", async ({ page, context }) => {
  await visitThenCut(page, context);
  await page.reload();
  await page.getByRole("navigation", { name: "Catégories" }).getByRole("link", { name: "Pour vous" }).click();
  await expect(page.locator(".rows > li")).toHaveCount(8);
  await page.reload();
  await expect(page).toHaveURL(/categorie=pour-vous/);
  await expect(page.locator(".rows > li")).toHaveCount(8);
});

test("hors connexion, « Tout » le dit et ne montre aucun jeu du catalogue", async ({ page, context }) => {
  await visitThenCut(page, context);
  await page.reload();
  await page.getByRole("navigation", { name: "Catégories" }).getByRole("link", { name: "Tout" }).click();
  await expect(page.getByText("Cette liste demande une connexion.")).toBeVisible();
  await expect(page.locator("a.tile-row")).toHaveCount(0);
});

test("se déconnecter sans serveur efface tout de l'appareil, même après rechargement", async ({ page, context }) => {
  await visitThenCut(page, context);
  await page.reload();
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Paramètres" }).click();
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByRole("link", { name: "Se connecter avec Steam" })).toBeVisible();
  await page.goto(new URL("/", page.url()).href);
  await expect(page.getByRole("link", { name: "Se connecter avec Steam" })).toBeVisible();
  await expect(page.getByText(/Jeu d'essai/)).toHaveCount(0);
  const kept = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(kept).not.toContain("Jeu d'essai");
  expect(kept).not.toContain("Compte d'essai");
});
