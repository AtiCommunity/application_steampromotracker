import { expect, test } from "@playwright/test";
import { localImages, noSideScroll, signedIn, SIZES, watchProblems } from "./helpers.ts";

test.beforeEach(({ context }) => localImages(context));

for (const size of SIZES) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test("parcours complet, sans violation ni défilement horizontal", async ({ page }) => {
      const problems = await watchProblems(page);
      await page.goto("/");
      await noSideScroll(page);
      await page.getByRole("link", { name: "Se connecter avec Steam" }).click();
      await page.getByLabel("Code d'invitation").fill("code-d-essai");
      await page.getByRole("button", { name: "Créer mon compte" }).click();

      await expect(page.getByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" })).toBeVisible();
      await expect(page.getByRole("listitem")).toHaveCount(8);
      await noSideScroll(page);

      const nav = (await page.getByRole("navigation").boundingBox())!;
      if (size.width < 700) {
        expect(nav.y + nav.height).toBeGreaterThanOrEqual(size.height - 1);
        expect(nav.width).toBeGreaterThanOrEqual(size.width - 1);
      } else {
        expect(nav.x).toBe(0);
        expect(nav.height).toBeGreaterThan(nav.width);
      }

      await page.locator("a.tile").first().click();
      const sheet = page.locator(".sheet");
      await expect(sheet.getByRole("link", { name: "Voir sur Steam" })).toBeVisible();
      await expect(sheet).toHaveAttribute("class", "sheet");
      await expect(page.getByRole("dialog")).toHaveCount(size.width < 700 ? 1 : 0);
      await noSideScroll(page);
      await page.goBack();
      await expect(sheet).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" })).toBeVisible();

      await page.getByRole("navigation").getByRole("link", { name: "Historique" }).click();
      await expect(page.getByRole("link", { name: /Semaine du 23 novembre 2026/ })).toBeVisible();
      await noSideScroll(page);
      await page.getByRole("navigation").getByRole("link", { name: "Paramètres" }).click();
      await expect(page.getByRole("heading", { level: 2, name: "Compte Steam" })).toBeVisible();
      await noSideScroll(page);
      await page.getByRole("button", { name: "Se déconnecter" }).click();
      await expect(page.getByRole("link", { name: "Se connecter avec Steam" })).toBeVisible();
      expect(problems).toEqual([]);
    });

    test("au clavier : atteindre un jeu, ouvrir sa fiche, la fermer", async ({ page, context, baseURL, browserName }) => {
      await signedIn(context, baseURL!);
      await page.goto("/");
      await expect(page.getByRole("listitem")).toHaveCount(8);
      const tile = page.locator("a.tile").first();
      // Safari ne parcourt les liens qu'avec la touche Option.
      const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
      for (let i = 0; i < 30 && !(await tile.evaluate((e) => e === document.activeElement)); i++) {
        await page.keyboard.press(tab);
      }
      await expect(tile).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator(".sheet")).toBeVisible();
      // Le bouton de fermeture ne colle pas au visuel du jeu.
      await page.locator(".sheet").evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
      const close = (await page.locator(".sheet-close").boundingBox())!;
      const art = (await page.locator(".sheet .art").boundingBox())!;
      expect(art.y - (close.y + close.height)).toBeGreaterThanOrEqual(12);
      await page.keyboard.press("Escape");
      await expect(page.locator(".sheet")).toHaveCount(0);
      await expect(tile).toBeFocused();
    });
  });
}

test("la police vient du site et elle est bien chargée", async ({ page, context, baseURL }) => {
  const fonts: string[] = [];
  page.on("request", (request) => { if (request.resourceType() === "font") fonts.push(new URL(request.url()).origin); });
  await signedIn(context, baseURL!);
  await page.goto("/");
  await expect(page.getByRole("listitem")).toHaveCount(8);
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].filter((f) => f.status === "loaded" && f.family.includes("Figtree")).length;
  });
  expect(loaded).toBeGreaterThan(0);
  expect(new Set(fonts)).toEqual(new Set([new URL(baseURL!).origin]));
});

test("en anglais, les prix et les dates suivent la langue", async ({ page, context, baseURL }) => {
  await signedIn(context, baseURL!);
  await page.goto("/parametres");
  await page.getByRole("combobox", { name: "Langue" }).selectOption("en");
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await page.getByRole("navigation").getByRole("link", { name: "Week" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /November 30, 2026/ })).toBeVisible();
  await expect(page.locator("a.tile").first()).toContainText("€19.96");
});
