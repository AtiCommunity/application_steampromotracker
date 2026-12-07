import { expect, test } from "@playwright/test";
import { localImages, noSideScroll, SIZES, watchProblems, openMenu } from "./helpers.ts";

test.beforeEach(({ context }) => localImages(context));

for (const size of SIZES) {
  test.describe(`visiteur ${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test("l'accueil s'ouvre sans connexion : aperçu, bandeau fermable, connexion à portée", async ({ page }) => {
      const problems = await watchProblems(page);
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 2, name: "Voici un aperçu des promos de la semaine" })).toBeVisible();
      for (const name of ["Grosses remises", "Mieux notés", "Dernières nouveautés"]) {
        await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
      }
      await expect(page.getByRole("heading", { level: 2, name: "Pour vous" })).toHaveCount(0);
      await noSideScroll(page);
      if (size.width >= 700) {
        // Le bouton et la phrase « C'est gratuit » sont côte à côte, pas l'un sous l'autre.
        const [button, text] = await Promise.all([".visitor-cta .button", ".visitor-cta .muted"].map((q) => page.locator(q).boundingBox()));
        const row = (await page.locator(".visitor-cta").boundingBox())!;
        // Elle remplit la largeur restante de sa ligne : elle ne passe à la ligne qu'au bord.
        expect(text!.x + text!.width).toBeGreaterThan(row.x + row.width - 2);
        // Une seule ligne : la place ne manque pas sur un grand écran.
        if (size.width >= 1100) expect(text!.height).toBeLessThan(30);
        expect(Math.abs(button!.y + button!.height / 2 - (text!.y + text!.height / 2))).toBeLessThan(button!.height / 2);
      }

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

    test("« Tout » est ouvert au visiteur : tri, recherche, étiquettes et prix, mais ni Recommandé ni choix du compte", async ({ page }) => {
      const problems = await watchProblems(page);
      await page.goto("/");
      await page.getByRole("link", { name: "Tout", exact: true }).first().click();
      await expect(page).toHaveURL(/categorie=tout/);
      await expect(page.locator(".rows li").first()).toBeVisible();
      await noSideScroll(page);

      // Le panneau de filtres : barre latérale sur grand écran, feuille du bas sur téléphone.
      const filters = size.width >= 900 ? page.locator(".filters-aside") : page.locator(".filter-sheet");
      if (size.width < 900) await page.getByRole("button", { name: /^Filtres/ }).click();
      const sorts = await filters.getByRole("combobox", { name: "Trier" }).locator("option").allTextContents();
      expect(sorts).not.toContain("Recommandé");
      await expect(filters.getByRole("button", { name: /^(Tous les jeux|Dernières nouveautés|Bien notés)$/ })).toHaveCount(3);
      await expect(filters.getByText("Remise minimale")).toHaveCount(0);
      const before = await page.locator(".rows li").first().innerText();
      await filters.getByRole("combobox", { name: "Trier" }).selectOption("name");
      if (size.width < 900) await page.getByRole("button", { name: /^(Voir|Fermer)/ }).last().click();
      await expect(page.locator(".rows li").first()).not.toHaveText(before);
      await page.getByRole("searchbox").first().fill("zzzz-introuvable");
      await expect(page.getByText("Aucun jeu ne correspond", { exact: false })).toBeVisible();
      await noSideScroll(page);

      await page.goto("/");
      await page.getByRole("link", { name: /^Tout voir/ }).first().click();
      await expect(page).toHaveURL(/categorie=tout/);
      await expect(page.locator(".rows li").first()).toBeVisible();
      expect(problems).toEqual([]);
    });

    test("l'Historique est ouvert au visiteur : semaines passées, et la courbe de prix dans la fiche d'un jeu", async ({ page }) => {
      const problems = await watchProblems(page);
      await page.goto("/");
      await openMenu(page);
      await page.getByRole("link", { name: "Historique", exact: true }).first().click();
      await expect(page.getByRole("heading", { level: 1, name: "Historique" })).toBeVisible();
      const weeks = page.locator(".history li a");
      await expect(weeks.first()).toBeVisible();
      await noSideScroll(page);
      await weeks.last().click();
      await expect(page).toHaveURL(/\/semaines\/2026-11-23/);
      await expect(page.getByRole("heading", { level: 2, name: "Pour vous" })).toHaveCount(0);
      // La semaine passée se lit aussi dans « Tout » ; la fiche d'un jeu montre sa courbe de prix.
      await page.getByRole("navigation", { name: "Catégories" }).getByRole("link", { name: "Tout" }).click();
      await expect(page).toHaveURL(/categorie=tout/);
      await page.locator("a[data-appid]").first().click();
      await expect(page.getByRole("link", { name: "Voir sur Steam" })).toBeVisible();
      await expect(page.locator(".chart-svg")).toBeVisible();
      expect(problems).toEqual([]);
    });
  });
}
