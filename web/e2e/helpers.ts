import { readFileSync } from "node:fs";
import { expect, type BrowserContext, type Page } from "@playwright/test";

export const SIZES = [
  { width: 1440, height: 900 }, { width: 640, height: 900 }, { width: 390, height: 844 },
] as const;

const ART = readFileSync(new URL("../public/icon-512.png", import.meta.url));

/** Aucun essai ne joint Steam : ses images sont remplacées sur place. */
export const localImages = async (context: BrowserContext) => {
  await context.route("https://shared.akamai.steamstatic.com/**", (route) =>
    route.fulfill({ contentType: "image/png", body: ART }));
  // Les vidéos restent « en chargement » : aucun essai ne lit un vrai trailer.
  await context.route("https://video.akamai.steamstatic.com/**", () => {});
};

export const signedIn = (context: BrowserContext, url: string) =>
  context.addCookies([{ name: "scenario", value: "connecte", url }]);

/** Note les violations de la politique de contenu et les erreurs de la console. */
export async function watchProblems(page: Page): Promise<string[]> {
  const problems: string[] = [];
  await page.exposeFunction("signalerViolation", (text: string) => { problems.push(text); });
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      void (window as unknown as { signalerViolation(text: string): void })
        .signalerViolation(`politique de contenu : ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  page.on("pageerror", (error) => problems.push(`erreur : ${error.message}`));
  page.on("console", (message) => {
    // « 401 » : la réponse attendue de /api/me tant que personne n'est connecté.
    if (message.type() === "error" && !/status of 401/.test(message.text())) problems.push(`console : ${message.text()}`);
  });
  return problems;
}

export async function noSideScroll(page: Page): Promise<void> {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra, `défilement horizontal sur ${page.url()}`).toBeLessThanOrEqual(0);
}

/** Téléphone : la navigation est dans le panneau du bouton ☰ ; sur grand écran elle est dans la barre et rien ne s'ouvre. */
export async function openMenu(page: Page): Promise<void> {
  const burger = page.locator(".burger");
  // La barre peut ne pas être encore affichée (page en chargement) : on l'attend avant de savoir si ☰ existe.
  await burger.waitFor({ state: "attached" });
  if (await burger.isVisible()) await burger.click();
}
