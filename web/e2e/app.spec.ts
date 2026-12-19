import { expect, test } from "@playwright/test";
import { localImages, noSideScroll, openMenu, signedIn, SIZES, watchProblems } from "./helpers.ts";

const MAIN = { name: /^(Navigation principale|Main navigation)$/ };

test.beforeEach(({ context }) => localImages(context));

for (const size of SIZES) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test("parcours complet, sans violation ni défilement horizontal", async ({ page }) => {
      const problems = await watchProblems(page);
      await page.goto("/");
      await noSideScroll(page);
      await page.getByRole("link", { name: "Se connecter avec Steam" }).first().click();

      await expect(page.getByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" })).toBeVisible();
      await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
      await noSideScroll(page);

      // La barre est en haut : marque et liens côte à côte sur PC ; au téléphone, le titre et ☰ (52 px), les liens dans le panneau.
      const brand = (await page.getByRole("link", { name: "Steam Promo Tracker" }).boundingBox())!;
      if (size.width < 700) {
        const burger = page.getByRole("button", { name: "Ouvrir le menu" });
        const bar = (await page.locator(".topbar").boundingBox())!;
        expect(bar.height).toBeLessThanOrEqual(56);
        await expect(page.getByRole("navigation", MAIN)).toBeHidden();
        await burger.click();
        await expect(burger).toHaveAttribute("aria-expanded", "true");
        const links = page.getByRole("navigation", MAIN).getByRole("link");
        await expect(links).toHaveCount(3);
        // Le panneau glisse depuis la droite : une fois posé, il tient dans la fenêtre.
        await expect.poll(async () => { const box = (await page.locator("#menu").boundingBox())!; return box.x + box.width; }).toBeLessThanOrEqual(size.width + 1);
        for (const link of await links.all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await noSideScroll(page);
        // Échap ferme le panneau et rend le focus à ☰.
        await page.keyboard.press("Escape");
        await expect(page.getByRole("navigation", MAIN)).toBeHidden();
        await expect(burger).toBeFocused();
      } else {
        const nav = (await page.getByRole("navigation", MAIN).boundingBox())!;
        expect(nav.y).toBeLessThan(120);
        expect(nav.x).toBeGreaterThanOrEqual(brand.x + brand.width);
        expect(Math.abs((nav.y + nav.height / 2) - (brand.y + brand.height / 2))).toBeLessThanOrEqual(2);
      }
      const foot = page.locator("footer");
      await expect(foot).toContainText("non affilié à Valve");
      expect(await foot.evaluate((e) => getComputedStyle(e).position)).toBe("static");

      await page.locator("a.tile").first().click();
      const sheet = page.locator(".sheet");
      await expect(sheet.getByRole("link", { name: "Voir sur Steam" })).toBeVisible();
      await expect(sheet).toHaveAttribute("class", "sheet");
      // La courbe de prix se charge à l'ouverture ; elle tient dans la largeur, sans style en ligne.
      await expect(sheet.getByRole("img", { name: /Prix de .* sur 8 semaines/ })).toBeVisible();
      await expect(sheet.getByText("Plus bas relevé")).toBeVisible();
      await expect(sheet.getByText("relevé depuis le 12 octobre 2026")).toBeVisible();
      await expect(sheet.locator("[style]")).toHaveCount(0);
      // Le volet n'a ni barre ni emplacement de barre : la largeur utile est celle du volet.
      expect(await sheet.evaluate((e) => (e as HTMLElement).offsetWidth - e.clientWidth - e.clientLeft)).toBe(0);
      // La page derrière est figée : sa barre ne reste pas collée au bord du volet.
      expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await noSideScroll(page);
      await page.goBack();
      await expect(sheet).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
      await expect(page.getByRole("heading", { level: 1, name: "Semaine du 30 novembre 2026" })).toBeVisible();

      await openMenu(page);
      await page.getByRole("navigation", MAIN).getByRole("link", { name: "Historique" }).click();
      await expect(page.getByRole("link", { name: /Semaine du 23 novembre 2026/ })).toBeVisible();
      await noSideScroll(page);
      await openMenu(page);
      await page.getByRole("navigation", MAIN).getByRole("link", { name: "Paramètres" }).click();
      await expect(page.getByRole("heading", { level: 3, name: "Compte Steam" })).toBeVisible();
      await noSideScroll(page);
      await page.getByRole("button", { name: "Se déconnecter" }).click();
      await page.getByRole("region", { name: "Compte Steam" }).getByRole("button", { name: "Se déconnecter" }).click();
      await expect(page.getByRole("link", { name: "Se connecter avec Steam" }).first()).toBeVisible();
      expect(problems).toEqual([]);
    });

    test("accueil : chaque section montre ce que la largeur permet", async ({ page, context, baseURL }) => {
      const problems = await watchProblems(page);
      await signedIn(context, baseURL!);
      await page.goto("/");
      const section = (name: string) => page.getByRole("region", { name });
      await expect(section("Dernières nouveautés")).toBeVisible();
      // Les lignes de chaque rubrique sont dans une boîte qui défile : la page ne s'allonge pas avec elles.
      const rows = (name: string) => section(name).locator(".home-scroll > li");
      await expect(rows("Pour vous")).toHaveCount(6);
      await expect(rows("Mieux notés")).not.toHaveCount(0);
      await expect(rows("Grosses remises")).not.toHaveCount(0);
      await expect(section("Mieux notés").locator(".row-count").first())
        .toBeVisible({ visible: size.width >= 700 });
      const cards = section("Dernières nouveautés").locator(".home-cards");
      // Les cartes défilent dans leur rangée (jamais la page), sur tous les écrans.
      expect(await cards.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      // Le grand jeu de « Pour vous » est à côté des autres sur PC, au-dessus sur téléphone.
      const feature = (await section("Pour vous").locator("li.feature").boundingBox())!;
      const next = (await section("Pour vous").locator("a.tile-row").first().boundingBox())!;
      if (size.width >= 900) expect(next.x).toBeGreaterThanOrEqual(feature.x + feature.width);
      else expect(next.y).toBeGreaterThanOrEqual(feature.y + feature.height);
      await noSideScroll(page);
      expect(problems).toEqual([]);
    });

    test("rubrique ouverte par « Tout voir » : liste, aperçu ou fiche selon la largeur", async ({ page, context, baseURL }) => {
      const problems = await watchProblems(page);
      await signedIn(context, baseURL!);
      await page.goto("/");
      await page.getByRole("link", { name: "Tout voir : Mieux notés" }).click();
      await expect(page).toHaveURL(/categorie=tout&tri=reviews/);
      await expect(page.locator(".rows > li")).toHaveCount(50);
      await noSideScroll(page);
      const preview = page.getByRole("complementary", { name: "Aperçu du jeu" });
      const row = page.locator("a.tile-row").nth(1);
      const name = (await row.getByRole("heading").textContent())!;
      // Chaque ligne tient dans la fenêtre, avec son prix.
      const box = (await row.boundingBox())!;
      const price = (await row.locator(".price").boundingBox())!;
      expect(price.x + price.width).toBeLessThanOrEqual(box.x + box.width + 1);
      await row.click();
      if (size.width >= 1100) {
        await expect(preview.getByRole("heading", { name })).toBeVisible();
        await expect(page.locator(".sheet")).toHaveCount(0);
        const list = (await page.locator("ul.rows").boundingBox())!;
        const side = (await preview.boundingBox())!;
        expect(side.x).toBeGreaterThanOrEqual(list.x + list.width);
        expect(side.x + side.width).toBeLessThanOrEqual(size.width);
      } else {
        await expect(preview).toHaveCount(0);
        await expect(page.locator(".sheet").getByRole("heading", { name })).toBeVisible();
        await page.goBack();
        await expect(page.locator(".sheet")).toHaveCount(0);
        await expect(page).toHaveURL(/categorie=tout&tri=reviews&sens=desc$/);
        await expect(row).toBeFocused();
      }
      await noSideScroll(page);
      await page.goBack();
      await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
      expect(problems).toEqual([]);
    });

    test("« Tout » : une étiquette puis un prix maximum réduisent la liste, les retirer la rétablit", async ({ page, context, baseURL }) => {
      const problems = await watchProblems(page);
      await signedIn(context, baseURL!);
      await page.goto("/?categorie=tout");
      const count = async () => Number((await page.getByText(/^Jeux : /).textContent())!.replace(/\D/g, ""));
      await expect(page.getByText("Jeux : 128")).toBeVisible();
      await noSideScroll(page);
      // Sous 900 px, les filtres sont dans une feuille que le bouton « Filtres » ouvre.
      if (page.viewportSize()!.width < 900) await page.getByRole("button", { name: /^Filtres \(0\)/ }).click();
      await page.getByRole("button", { name: /^Action \(/ }).click();
      await expect(page.getByRole("button", { name: /^Action \(/, pressed: true })).toBeVisible();
      await expect(page.getByText("Jeux : 128")).toHaveCount(0);
      const withTag = await count();
      expect(withTag).toBeLessThan(128);
      expect(withTag).toBeGreaterThan(0);
      await noSideScroll(page);
      await page.getByRole("spinbutton", { name: "Prix maximum (€)" }).fill("5");
      await expect(page.getByText(`Jeux : ${withTag}`)).toHaveCount(0);
      const withPrice = await count();
      expect(withPrice).toBeLessThan(withTag);
      expect(withPrice).toBeGreaterThan(0);
      await noSideScroll(page);
      await page.getByRole("button", { name: /^Action \(/ }).click();
      await page.getByRole("spinbutton", { name: "Prix maximum (€)" }).fill("");
      await expect(page.getByText("Jeux : 128")).toBeVisible();
      await noSideScroll(page);
      expect(problems).toEqual([]);
    });

    test("au clavier : un onglet, puis un jeu de sa liste", async ({ page, context, baseURL, browserName }) => {
      await signedIn(context, baseURL!);
      await page.goto("/");
      await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
      const key = browserName === "webkit" ? "Alt+Tab" : "Tab";
      const reach = async (target: ReturnType<typeof page.locator>) => {
        for (let i = 0; i < 80 && !(await target.evaluate((e) => e === document.activeElement)); i++) {
          await page.keyboard.press(key);
        }
        await expect(target).toBeFocused();
      };
      const discounts = page.getByRole("navigation", { name: "Catégories" }).getByRole("link", { name: "Tout", exact: true });
      await reach(discounts);
      await page.keyboard.press("Enter");
      await expect(discounts).toHaveAttribute("aria-current", "page");
      const row = page.locator("a.tile-row").nth(1);
      await reach(row);
      await page.keyboard.press("Enter");
      if (size.width >= 1100) {
        await expect(row).toHaveAttribute("aria-current", "true");
        await expect(row).toBeFocused();
      } else {
        await expect(page.locator(".sheet")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator(".sheet")).toHaveCount(0);
        await expect(row).toBeFocused();
      }
    });

    test("fermer la fiche laisse la page là où l'on a défilé pendant qu'elle était ouverte", async ({ page, context, baseURL }) => {
      await signedIn(context, baseURL!);
      await page.goto("/");
      await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
      // Un jeu loin du haut : sa carte reprend le focus à la fermeture, et ne doit pas tirer la page vers elle.
      const far = page.locator("a.tile").last();
      await far.scrollIntoViewIfNeeded();
      const opened = await page.evaluate(() => window.scrollY);
      expect(opened).toBeGreaterThan(200);
      await far.click();
      await expect(page.locator(".sheet")).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await page.locator(".sheet-close").click();
      await expect(page.locator(".sheet")).toHaveCount(0);
      // La restauration du navigateur et le retour du focus agissent après la fermeture.
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
    });

    test("au clavier : atteindre un jeu, ouvrir sa fiche, la fermer", async ({ page, context, baseURL, browserName }) => {
      await signedIn(context, baseURL!);
      await page.goto("/");
      await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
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
      const art = (await page.locator(".sheet .art, .sheet .gallery").first().boundingBox())!;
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
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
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
  await page.getByRole("navigation", MAIN).getByRole("link", { name: "Home" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /November 30, 2026/ })).toBeVisible();
  await expect(page.locator("a.tile").first()).toContainText("€19.96");
});

for (const width of [900, 1100, 1279, 1280, 1440]) {
  test(`${width} px : le grand jeu de « Pour vous » n'a pas de vide entre son nom et son prix`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 900 });
    await signedIn(context, baseURL!);
    await page.goto("/");
    const feature = page.locator("li.feature");
    await expect(feature).toBeVisible();
    const body = (await feature.locator(".tile-body").boundingBox())!;
    const price = (await feature.locator(".price").boundingBox())!;
    expect(price.y - (body.y + body.height)).toBeLessThanOrEqual(48);
    // Le visuel garde le format des images de Steam : pas de recadrage.
    const art = (await feature.locator(".art").boundingBox())!;
    expect(art.width / art.height).toBeCloseTo(460 / 215, 1);
  });
}

test("sur téléphone, « Tout voir » ouvre la rubrique à son début, et le retour rend la position quittée", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(context, baseURL!);
  const tabs = page.getByRole("navigation", { name: "Catégories" });
  await page.goto("/");
  await expect(tabs.getByRole("link", { name: "Rubriques" })).toHaveAttribute("aria-current", "page");
  await noSideScroll(page);
  await page.getByRole("link", { name: "Tout voir : Grosses remises" }).click();
  await expect(tabs.getByRole("link", { name: "Tout" })).toHaveAttribute("aria-current", "page");
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.goBack();
  await expect(page.getByRole("region", { name: "Grosses remises" })).toBeInViewport();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await tabs.getByRole("link", { name: "Tout" }).click();
  await expect(tabs.getByRole("link", { name: "Tout" })).toHaveAttribute("aria-current", "page");
  await noSideScroll(page);
});

test("sur téléphone, après défilement, la barre (titre et ☰) reste collée en haut", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(context, baseURL!);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const bar = (await page.locator(".topbar").boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(-0.5);
  expect(bar.y).toBeLessThanOrEqual(1);
  await expect(page.getByRole("link", { name: "Steam Promo Tracker" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Ouvrir le menu" })).toBeInViewport();
});

test("avec une encoche, rien d'utile ne passe dessous, avant et après défilement", async ({ page, context, baseURL, browserName }) => {
  test.skip(browserName !== "chromium", "L'encoche ne se simule qu'avec Chromium.");
  await page.setViewportSize({ width: 390, height: 844 });
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setSafeAreaInsetsOverride" as never, { insets: { top: 47, bottom: 34 } } as never);
  await signedIn(context, baseURL!);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
  const brand = page.getByRole("link", { name: "Steam Promo Tracker" });
  expect((await brand.boundingBox())!.y).toBeGreaterThanOrEqual(47);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const bar = (await page.locator(".topbar").boundingBox())!;
  expect(Math.abs(bar.y - 47)).toBeLessThanOrEqual(1);
  // Sous l'encoche : seulement le fond de la barre, ni marque ni jeu.
  for (const x of [20, 195, 370]) {
    for (const y of [4, 24, 44]) {
      expect(await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.matches(".shell"), [x, y])).toBe(true);
    }
  }
});

for (const [locale, nav] of [["fr-FR", MAIN], ["en-GB", MAIN]] as const) {
  test(`à 320 px (${locale}), le titre, ☰ et les trois liens du panneau tiennent sans coupure`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await signedIn(context, baseURL!);
    if (locale === "en-GB") await context.addCookies([{ name: "langue", value: "en", url: baseURL! }]);
    await page.goto("/");
    await expect(page.locator(".brand")).toBeVisible();
    await openMenu(page);
    await expect(page.getByRole("navigation", nav)).toBeVisible();
    await expect.poll(async () => (await page.locator("#menu").boundingBox())!.x + (await page.locator("#menu").boundingBox())!.width).toBeLessThanOrEqual(321);
    for (const link of [page.locator(".topbar .brand-name"), page.locator(".burger"), ...(await page.getByRole("navigation", nav).getByRole("link").all())]) {
      expect(await link.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= 320)).toBe(true);
    }
    await noSideScroll(page);
  });
}

const TABS = { name: "Catégories" };
const stuckBottom = (page: import("@playwright/test").Page, width: number) =>
  page.locator(width >= 700 ? ".tabs-bar" : ".topbar").evaluate((e) => e.getBoundingClientRect().bottom);

for (const width of [900, 1440]) {
  test(`${width} px : la bande des catégories fait la largeur de la fenêtre et reste en haut`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 600 });
    await signedIn(context, baseURL!);
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
    const band = (await page.locator(".tabs-bar").boundingBox())!;
    expect(band.x).toBe(0);
    expect(band.width).toBe(await page.evaluate(() => document.documentElement.clientWidth));
    // Le texte du premier onglet tombe sous le début du titre.
    const first = page.getByRole("navigation", TABS).getByRole("link").first();
    const text = await first.evaluate((e) => e.getBoundingClientRect().x + parseFloat(getComputedStyle(e).paddingLeft));
    const title = (await page.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(Math.abs(text - title.x)).toBeLessThanOrEqual(1);
    expect(band.y + band.height).toBeLessThanOrEqual(title.y);
    await page.evaluate(() => window.scrollTo(0, 400));
    expect(Math.abs((await page.locator(".tabs-bar").boundingBox())!.y)).toBeLessThanOrEqual(0.5);
    // Atteindre un onglet de la bande collée ne fait pas bouger la page.
    const before = await page.evaluate(() => scrollY);
    await first.focus();
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => scrollY)).toBe(before);
    await noSideScroll(page);
  });
}

test("1440 px : après défilement, l'aperçu commence sous la bande", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 500 });
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=pour-vous");
  const preview = page.getByRole("complementary", { name: "Aperçu du jeu" });
  await expect(preview).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 300));
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(150);
  expect((await preview.boundingBox())!.y).toBeGreaterThanOrEqual(await stuckBottom(page, 1440));
});

test("1440 px : dans l'aperçu étroit de « Tout », la courbe passe sous le prix, pleine largeur", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=tout");
  const preview = page.getByRole("complementary", { name: "Aperçu du jeu" });
  await expect(preview).toBeVisible();
  const chart = preview.locator(".sheet-chart .chart");
  await expect(chart).toBeVisible();
  const info = (await preview.locator(".sheet-offer").boundingBox())!;
  const plot = (await chart.boundingBox())!;
  const side = (await preview.boundingBox())!;
  expect(plot.y).toBeGreaterThanOrEqual(info.y + info.height - 1);
  expect(plot.width).toBeGreaterThan(side.width * 0.7);
});

test("sur téléphone, les catégories défilent avec la page", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=pour-vous");
  await expect(page.locator("a.tile-row").first()).toBeVisible();
  await expect(page.locator(".tabs-bar")).toHaveCount(0);
  const before = (await page.getByRole("navigation", TABS).boundingBox())!.y;
  await page.evaluate(() => window.scrollTo(0, 200));
  expect((await page.getByRole("navigation", TABS).boundingBox())!.y).toBeCloseTo(before - 200, 0);
  // Atteindre le bouton ☰ de la barre collée ne fait pas bouger la page.
  const y = await page.evaluate(() => scrollY);
  await page.getByRole("button", { name: "Ouvrir le menu" }).focus();
  expect(await page.evaluate(() => scrollY)).toBe(y);
});

for (const width of [390, 900]) {
  test(`${width} px : en remontant au clavier, rien d'actif ne se cache sous la barre collée`, async ({ page, context, baseURL, browserName }) => {
    await page.setViewportSize({ width, height: 500 });
    await signedIn(context, baseURL!);
    await page.goto("/?categorie=pour-vous");
    const rows = page.locator("a.tile-row");
    await expect(rows.first()).toBeVisible();
    await rows.last().focus();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const key = browserName === "webkit" ? "Alt+Shift+Tab" : "Shift+Tab";
    for (let i = (await rows.count()) - 2; i >= 0; i--) {
      // Entre deux lignes, le bouton « ⋯ » de la ligne reprend aussi le focus.
      for (let press = 0; press < 3 && !(await rows.nth(i).evaluate((e) => e === document.activeElement)); press++) {
        await page.keyboard.press(key);
        const box = (await page.evaluate(() => {
          const r = document.activeElement!.getBoundingClientRect();
          return { y: r.y };
        }));
        expect(box.y).toBeGreaterThanOrEqual(await stuckBottom(page, width) - 0.5);
      }
      await expect(rows.nth(i)).toBeFocused();
    }
  });

  test(`${width} px : la fiche et son bouton « Fermer » passent au-dessus des barres`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 600 });
    await signedIn(context, baseURL!);
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.locator("a.tile").nth(2).click();
    await page.locator(".sheet").evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
    const close = page.locator(".sheet-close");
    expect(await close.evaluate((e) => {
      const box = e.getBoundingClientRect();
      return [[box.left + 2, box.top + 2], [box.right - 2, box.bottom - 2]]
        .every(([x, y]) => e.contains(document.elementFromPoint(x!, y!)));
    })).toBe(true);
  });
}

test("de large à étroit et retour : la recherche et le jeu ouvert restent", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=pour-vous");
  const field = page.getByRole("searchbox", { name: "Rechercher un jeu" });
  await field.fill("phare");
  await page.locator("a.tile-row").first().click();
  await expect(page.locator(".sheet")).toBeVisible();
  for (const width of [600, 900]) {
    await page.setViewportSize({ width, height: 700 });
    await expect(page.getByRole("navigation", TABS)).toHaveCount(1);
    await expect(page.locator(".sheet")).toBeVisible();
    await expect(field).toHaveValue("phare");
    await expect(page).toHaveURL(/jeu=\d+/);
    await noSideScroll(page);
  }
});

test("à 1920 px, le contenu et l'intérieur des barres tiennent en 1200 px, centrés", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await signedIn(context, baseURL!);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
  for (const selector of [".topbar-in", ".tabs-bar .tabs", ".week-list .page"]) {
    const box = (await page.locator(selector).boundingBox())!;
    expect(box.width, selector).toBeLessThanOrEqual(1200);
    expect(Math.abs(box.x - (1920 - box.x - box.width)), selector).toBeLessThanOrEqual(1);
  }
  for (const path of ["/historique", "/parametres"]) {
    await page.goto(path);
    await expect(page.locator(".skel")).toHaveCount(0);
    await expect(page.locator("main .page h1")).toBeVisible();
    const box = (await page.locator("main .page").first().boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(1200);
    expect(Math.abs(box.x - (1920 - box.x - box.width))).toBeLessThanOrEqual(1);
  }
});

type Cdp = Awaited<ReturnType<import("@playwright/test").BrowserContext["newCDPSession"]>>;
const notch = (session: Cdp, top: number) =>
  session.send("Emulation.setSafeAreaInsetsOverride" as never, { insets: { top, bottom: top ? 34 : 0 } } as never);

for (const top of [0, 47]) {
  test(`au clavier après défilement, le logo atteint reste visible (encoche : ${top} px)`, async ({ page, context, baseURL, browserName }) => {
    test.skip(browserName !== "chromium", "L'encoche ne se simule qu'avec Chromium.");
    await page.setViewportSize({ width: 390, height: 600 });
    await notch(await context.newCDPSession(page), top);
    await signedIn(context, baseURL!);
    await page.goto("/?categorie=pour-vous");
    await expect(page.locator("a.tile-row").first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.getByRole("button", { name: "Ouvrir le menu" }).focus();
    await page.keyboard.press("Shift+Tab");
    const brand = page.getByRole("link", { name: "Steam Promo Tracker" });
    await expect(brand).toBeFocused();
    expect((await brand.boundingBox())!.y).toBeGreaterThanOrEqual(top - 0.5);
  });
}

for (const width of [390, 900]) {
  test(`${width} px avec une encoche : le bouton « Fermer » de la fiche reste dessous, même après défilement`, async ({ page, context, baseURL, browserName }) => {
    test.skip(browserName !== "chromium", "L'encoche ne se simule qu'avec Chromium.");
    await page.setViewportSize({ width, height: 500 });
    await notch(await context.newCDPSession(page), 47);
    await signedIn(context, baseURL!);
    await page.goto("/");
    await page.locator("a.tile").first().click();
    const sheet = page.locator(".sheet");
    await sheet.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
    const close = page.locator(".sheet-close");
    expect((await close.boundingBox())!.y).toBeGreaterThanOrEqual(47);
    await sheet.evaluate((e) => { e.scrollTop = e.scrollHeight; });
    expect((await close.boundingBox())!.y).toBeGreaterThanOrEqual(47);
    // Le contenu de la fiche qui défile ne paraît pas sous l'encoche.
    expect((await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(47);
  });
}

test("le filtre de remise : l'accueil, une catégorie et l'historique suivent, et le clavier garde sa place", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=pour-vous");
  // Dans une liste, la remise se choisit par paliers dans le panneau de filtres.
  const step = (min: number) => page.getByRole("button", { name: `${min} % et plus` });
  await expect(page.locator("a.tile-row")).toHaveCount(8);
  await step(80).focus();
  await step(80).click();
  // Seuls restent les jeux à 80 % et plus (85 % et 90 %).
  await expect(page.locator("a.tile-row")).toHaveCount(2);
  await expect(step(80)).toHaveAttribute("aria-pressed", "true");
  await step(90).click();
  await expect(page.locator("a.tile-row")).toHaveCount(1);
  await expect(step(90)).toBeFocused();
  // L'accueil porte le même filtre ; la valeur est celle du compte.
  await page.goto("/");
  await expect(page.getByRole("combobox", { name: "Remise" })).toHaveValue("90");
  await page.goto("/historique");
  await expect(page.getByText("Nombres filtrés : remise de 90 % et plus.")).toBeVisible();
  await page.goto("/parametres");
  await expect(page.getByRole("heading", { level: 1, name: "Paramètres" })).toBeVisible();
  await expect(page.getByRole("spinbutton")).toHaveCount(0);
});

test("« À offrir » montre les jeux possédés en promo", async ({ page, context, baseURL }) => {
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=a-offrir");
  await expect(page.locator("a.tile-row")).toHaveCount(2);
  await expect(page.getByRole("heading", { level: 3, name: "Jeu d'essai : déjà possédé A" })).toBeVisible();
  await page.getByRole("button", { name: "70 % et plus" }).click();
  await expect(page.locator("a.tile-row")).toHaveCount(1);
});

test("« Tout » : pages de 50, alphabet et recherche", async ({ page, context, baseURL }) => {
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=tout");
  await expect(page.locator("a.tile-row")).toHaveCount(50);
  await expect(page.getByText("Jeux : 128")).toBeVisible();
  await expect(page.getByText("Page 1 sur 3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Afficher plus" })).toHaveCount(0);
  await page.getByRole("button", { name: "Suivant" }).click();
  await expect(page.getByText("Page 2 sur 3")).toBeVisible();
  await expect(page.locator("a.tile-row")).toHaveCount(50);
  await page.getByRole("button", { name: "Page 3" }).click();
  await expect(page.locator("a.tile-row")).toHaveCount(28);
  await expect(page.getByRole("button", { name: "Suivant" })).toBeDisabled();
  // L'alphabet filtre sur la première lettre, sans casse ni accent, et repart de la première page.
  await page.getByRole("group", { name: "Première lettre" }).getByRole("button", { name: "E", exact: true }).click();
  await expect(page.getByText("Jeux : 12")).toBeVisible();
  await expect(page.locator("a.tile-row")).toHaveCount(12);
  await expect(page.getByRole("navigation", { name: "Pages" })).toHaveCount(0);
  await page.getByRole("button", { name: "Tous", exact: true }).click();
  await expect(page.getByText("Jeux : 128")).toBeVisible();
  await expect(page.getByText("Page 1 sur 3")).toBeVisible();
  // La recherche ignore casse et accents, côté serveur.
  await page.getByRole("searchbox", { name: "Rechercher un jeu" }).fill("EPOPEE");
  await expect(page.getByText("Jeux : 12")).toBeVisible();
  await expect(page.locator("a.tile-row")).toHaveCount(12);
});

const ROW = "Jeu d'essai : le phare";
const row = (page: import("@playwright/test").Page, name: string) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });

for (const width of [1440, 390]) {
  test(`${width} px : suivre un jeu, le trouver dans « Suivis », puis ne plus le suivre`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    const problems = await watchProblems(page);
    await signedIn(context, baseURL!);
    await page.goto("/?categorie=tout&tri=name&sens=asc");
    const heart = row(page, ROW).getByRole("button", { name: "Suivre" });
    await expect(heart).toHaveAttribute("aria-pressed", "false");
    await noSideScroll(page);
    await row(page, ROW).getByRole("button", { name: "Plus d'actions" }).click();
    await noSideScroll(page);
    await expect(page.getByRole("menuitem")).toHaveText(["✕Masquer"]);
    await page.keyboard.press("Escape");
    await heart.click();
    await expect(heart).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("navigation", { name: "Catégories" }).getByRole("link", { name: "Rubriques" }).click();
    await page.getByRole("link", { name: "Tout voir : Suivis" }).click();
    await expect(page.getByRole("heading", { level: 3, name: ROW })).toBeVisible();
    await expect(page.locator("a.tile-row")).toHaveCount(1);
    await noSideScroll(page);
    await row(page, ROW).getByRole("button", { name: "Suivre" }).click();
    await page.reload();
    await expect(page.getByText("Vous ne suivez aucun jeu en promo cette semaine.")).toBeVisible();
    expect(problems).toEqual([]);
  });
}

for (const width of [1440, 390]) {
  test(`${width} px : sans jeu en promo, la rubrique « Ma liste de souhaits Steam en promo » est cachée, sa liste dit pourquoi, sans défilement latéral`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    const problems = await watchProblems(page);
    await signedIn(context, baseURL!);
    await page.goto("/");
    await noSideScroll(page);
    await expect(page.getByRole("region", { name: "Ma liste de souhaits Steam en promo" })).toHaveCount(0);
    await page.goto("/?categorie=tout&afficher=mes-envies");
    await expect(page).toHaveURL(/afficher=mes-envies/);
    await expect(page.getByText("Votre liste de souhaits est privée ou vide : rendez-la publique sur Steam.")).toBeVisible();
    await noSideScroll(page);
    await context.addCookies([{ name: "envies", value: "ok", url: baseURL! }]);
    await page.reload();
    await expect(page.getByText("Aucun jeu de votre liste n'est en promo cette semaine.")).toBeVisible();
    expect(problems).toEqual([]);
  });
}

test("masquer un jeu : il quitte « Tout », « Annuler » le rend, puis les réglages le réaffichent", async ({ page, context, baseURL }) => {
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=tout&tri=name&sens=asc");
  await row(page, ROW).getByRole("button", { name: "Plus d'actions" }).click();
  await page.getByRole("menuitem", { name: "Masquer" }).click();
  await expect(page.getByRole("heading", { level: 3, name: ROW })).toHaveCount(0);
  await expect(page.getByText("Jeu masqué.")).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("heading", { level: 3, name: ROW })).toBeVisible();
  // Masqué pour de bon : absent après rechargement, listé dans les réglages.
  await row(page, ROW).getByRole("button", { name: "Plus d'actions" }).click();
  await page.getByRole("menuitem", { name: "Masquer" }).click();
  await expect(page.getByText("Jeu masqué.")).toBeHidden({ timeout: 12_000 });
  await page.reload();
  await expect(page.getByRole("heading", { level: 3, name: ROW })).toHaveCount(0);
  await page.goto("/parametres");
  const section = page.getByRole("region", { name: "Jeux masqués" });
  await expect(section.getByText(ROW)).toBeVisible();
  await noSideScroll(page);
  await section.getByRole("button", { name: `Réafficher ${ROW}` }).click();
  await expect(section.getByText("Aucun jeu masqué.")).toBeVisible();
  await page.goto("/?categorie=tout&tri=name&sens=asc");
  await expect(page.getByRole("heading", { level: 3, name: ROW })).toBeVisible();
});

test("téléphone : la miniature d'une ligne fait au moins 128 px et le prix passe sous l'image", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signedIn(context, baseURL!);
  await page.goto("/?categorie=pour-vous");
  await expect(page.locator("a.tile-row").first()).toBeVisible();
  for (const variant of ["tile-row-plain", "tile-row-rating"]) {
    const row = page.locator(`a.${variant}`).first();
    if (await row.count() === 0) continue;
    const art = (await row.locator(".art").boundingBox())!;
    const body = (await row.locator(".row-body").boundingBox())!;
    const price = (await row.locator(".price").boundingBox())!;
    const box = (await row.boundingBox())!;
    expect(art.width).toBeGreaterThanOrEqual(127);
    expect(price.y).toBeGreaterThanOrEqual(art.y + art.height);
    expect(body.x).toBeGreaterThanOrEqual(art.x + art.width);
    // L'image et le prix sont centrés en hauteur dans la ligne (à 4 px près : le rendu des polices varie de 3 px selon la machine).
    const top = art.y - box.y, bottom = box.y + box.height - (price.y + price.height);
    expect(Math.abs(top - bottom)).toBeLessThanOrEqual(4);
  }
  await noSideScroll(page);
  await page.screenshot({ path: "test-results/mobile-lignes.png", fullPage: true });
});

test("à 320 px, ni la Semaine, ni l'Historique, ni les Paramètres ne défilent de côté", async ({ page, context, baseURL }) => {
  await signedIn(context, baseURL!);
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /Semaine du/ })).toBeVisible();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await fits()).toBe(true);
  const nav = page.getByRole("navigation", MAIN);
  await openMenu(page);
  await nav.getByRole("link", { name: "Historique" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Historique" })).toBeVisible();
  expect(await fits()).toBe(true);
  await openMenu(page);
  await nav.getByRole("link", { name: "Paramètres" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Compte Steam" })).toBeVisible();
  expect(await fits()).toBe(true);
});

const animationNames = (page: import("@playwright/test").Page) =>
  page.locator("ul.rows > li").evaluateAll((items) => items.map((item) => getComputedStyle(item).animationName));

test.describe("cascade d'apparition", () => {
  test.use({ reducedMotion: "no-preference" });
  test("les six premières cartes montent, les suivantes non", async ({ page, context, baseURL }) => {
    await signedIn(context, baseURL!);
    await page.goto("/?categorie=pour-vous");
    await expect(page.locator("a.tile-row").first()).toBeVisible();
    const names = await animationNames(page);
    expect(names.length).toBeGreaterThan(6);
    expect(names.slice(0, 6)).toEqual(Array(6).fill("monte"));
    expect(names.slice(6).every((name) => name === "none")).toBe(true);
  });
});

test.describe("accueil animé", () => {
  test.use({ reducedMotion: "no-preference" });
  test("une rubrique hors écran apparaît en y arrivant, et les nouveautés avancent seules jusqu'au premier geste puis reprennent", async ({ page, context, baseURL }) => {
    await signedIn(context, baseURL!);
    await page.goto("/");
    const strip = page.locator(".home-cards").first();
    await expect(strip.locator("li").first()).toBeVisible();
    await strip.scrollIntoViewIfNeeded();
    const before = await strip.evaluate((el) => el.scrollLeft);
    await expect.poll(() => strip.evaluate((el) => el.scrollLeft), { timeout: 8000 }).toBeGreaterThan(before + 20);
    await page.locator(".strip-next").first().click();
    await page.mouse.move(5, 5);
    await expect(strip).not.toHaveClass(/is-drifting/);
    // Après un moment sans geste, il repart.
    await expect(strip).toHaveClass(/is-drifting/, { timeout: 12000 });
    const last = page.locator(".home-section.reveal").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toHaveClass(/is-in/);
  });
  test("avec « réduire les animations », rien n'avance seul et tout est visible", async ({ page, context, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await signedIn(context, baseURL!);
    await page.goto("/");
    const strip = page.locator(".home-cards").first();
    await expect(strip.locator("li").first()).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await strip.evaluate((el) => el.scrollLeft)).toBe(0);
    await expect(strip).not.toHaveClass(/is-drifting/);
  });
});

test.describe("mouvement réduit", () => {
  test.use({ reducedMotion: "reduce" });
  test("aucune carte ne s'anime", async ({ page, context, baseURL }) => {
    await signedIn(context, baseURL!);
    await page.goto("/?categorie=pour-vous");
    await expect(page.locator("a.tile-row").first()).toBeVisible();
    expect((await animationNames(page)).every((name) => name === "none")).toBe(true);
    await expect(page.locator("a.tile-row").first()).toBeVisible();
    expect(await page.locator("ul.rows > li").first().evaluate((item) => getComputedStyle(item).opacity)).toBe("1");
  });
});

for (const size of SIZES) {
  test(`${size.width}×${size.height} : la fiche d'un jeu montre la galerie, sans violation ni débordement`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(size);
    await signedIn(context, baseURL!);
    const problems = await watchProblems(page);
    await page.goto("/?jeu=1000");
    const gallery = page.getByRole("region", { name: "Images et vidéos du jeu" });
    await expect(gallery).toBeVisible();
    await expect(gallery.getByText("1 sur 9 · Annonce")).toBeVisible();
    await gallery.getByRole("button", { name: /Lire le trailer/ }).click();
    await expect(gallery.locator("video")).toHaveAttribute("src", /movie480\.mp4$/);
    await gallery.getByRole("button", { name: "Avancer dans la galerie" }).click();
    await expect(gallery.locator("video")).toHaveCount(0);
    await expect(gallery.getByText("2 sur 9 · Capture d'écran 1")).toBeVisible();
    // Au bout de la galerie, la miniature active reste visible dans la rangée.
    for (let i = 0; i < 6; i++) await gallery.getByRole("button", { name: "Avancer dans la galerie" }).click();
    await expect(gallery.getByText("8 sur 9 · Capture d'écran 7")).toBeVisible();
    await expect.poll(async () => {
      const row = (await gallery.locator(".gallery-thumbs").boundingBox())!;
      const thumb = (await gallery.locator("[aria-current='true']").boundingBox())!;
      return thumb.x >= row.x - 1 && thumb.x + thumb.width <= row.x + row.width + 1;
    }).toBe(true);
    await noSideScroll(page);
    expect(problems.filter((p) => !p.includes("media"))).toEqual([]);
  });
}

test("la fiche garde le même cadre avant et après l'arrivée de la galerie (pas de saut ni de zoom)", async ({ page, context, baseURL }) => {
  await signedIn(context, baseURL!);
  await page.route("**/api/games/1000/media", async (route) => { await page.waitForTimeout(800); await route.continue(); });
  await page.goto("/?jeu=1000");
  const art = page.locator(".sheet .art");
  await expect(art).toBeVisible();
  await page.locator(".sheet").evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)));
  const before = (await art.boundingBox())!;
  await expect(page.locator(".sheet .gallery-main")).toBeVisible();
  const after = (await page.locator(".sheet .gallery-main").boundingBox())!;
  expect(Math.abs(after.height - before.height)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
});

test("après une collecte, un bandeau apparaît sans faire bouger la page ; Actualiser le fait disparaître", async ({ page, context, baseURL }) => {
  await signedIn(context, baseURL!);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 300));
  const before = await page.evaluate(() => window.scrollY);
  // Le flux est ouvert : le serveur d'essai lui envoie un signal.
  await expect.poll(async () => (await page.request.post(`${baseURL}/__live?type=collected`)).json().then((r) => r.sent)).toBeGreaterThan(0);
  const banner = page.locator(".live-banner");
  await expect(banner).toContainText("Nouvelles promos");
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await banner.getByRole("button", { name: "Actualiser" }).click();
  await expect(banner).toHaveCount(0);
});

test("le bandeau ne déborde pas sur téléphone (320 px)", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signedIn(context, baseURL!);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
  // Le signal peut partir vers un flux resté ouvert par l'essai précédent : on le renvoie jusqu'à ce que le bandeau apparaisse.
  await expect(async () => {
    await page.request.post(`${baseURL}/__live?type=collected`);
    await expect(page.locator(".live-banner")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15000 });
  const box = await page.locator(".live-banner").boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
});
