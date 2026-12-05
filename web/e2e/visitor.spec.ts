import { expect, test } from "@playwright/test";
import { localImages, noSideScroll, SIZES, watchProblems } from "./helpers.ts";

test.beforeEach(({ context }) => localImages(context));

for (const size of SIZES) {
  test.describe(`visiteur ${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test("l'accueil s'ouvre sans connexion : aperçu, bandeau fermable, connexion à portée", async ({ page }) => {
      const problems = await watchProblems(page);
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 2, name: "Voici un aperçu des promos de la semaine" })).toBeVisible();
      for (const name of ["Grosses remises", "Mieux notés", "Nouveautés"]) {
        await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
      }
      await expect(page.getByRole("heading", { level: 2, name: "Pour vous" })).toHaveCount(0);
      await noSideScroll(page);

      await page.getByRole("button", { name: "Fermer le bandeau" }).click();
      await expect(page.getByRole("heading", { level: 2, name: "Voici un aperçu des promos de la semaine" })).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("button", { name: "Ce que la connexion Steam apporte" })).toBeVisible();
      await page.getByRole("button", { name: "Ce que la connexion Steam apporte" }).click();
      await expect(page.getByRole("heading", { level: 2, name: "Voici un aperçu des promos de la semaine" })).toBeVisible();
      await noSideScroll(page);

      await page.getByRole("link", { name: "Se connecter avec Steam" }).first().click();
      await expect(page.getByRole("heading", { level: 2, name: "Pour vous" })).toBeVisible();
      expect(problems).toEqual([]);
    });
  });
}
