import { expect, test, type Page } from "@playwright/test";
import { localImages, signedIn } from "./helpers.ts";

/** Toutes les largeurs de 320 à 1920 px, de 20 en 20 : rien ne déborde de la fenêtre ni de son conteneur. */
const WIDTHS = Array.from({ length: 81 }, (_, i) => 320 + i * 20);

/** Les éléments visibles hors d'une zone qui défile exprès, dont un bord sort de la fenêtre ; et la barre du haut : ses éléments se chevauchent-ils ? */
async function problemsAt(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > width) found.push(`défilement horizontal : ${document.documentElement.scrollWidth} > ${width}`);
    const name = (el: Element) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""}${el.textContent ? ` « ${el.textContent.trim().slice(0, 24)} »` : ""}`;
    const scrolls = (el: Element) => { const s = getComputedStyle(el); return /(auto|scroll|hidden|clip)/.test(s.overflowX); };
    for (const el of document.body.querySelectorAll("*")) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.position === "fixed") continue;
      let clipped = false;
      for (let up = el.parentElement; up && up !== document.body; up = up.parentElement) if (scrolls(up)) { clipped = true; break; }
      if (clipped || el.closest(".sr-only") || el.classList.contains("sr-only")) continue;
      if (rect.right > width + 1 || rect.left < -1) found.push(`hors fenêtre : ${name(el)} (${Math.round(rect.left)}–${Math.round(rect.right)} sur ${width})`);
    }
    // La barre du haut : ses blocs ne se chevauchent pas et restent dans la barre.
    const bar = document.querySelector(".topbar-in");
    if (bar) {
      const box = bar.getBoundingClientRect();
      // Le contenu visible d'un bloc : l'union de ses éléments (un lien de marque ou une navigation peut être plus large que ce qu'il montre).
      const inner = (el: Element) => {
        const boxes = [...el.querySelectorAll("*")].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
        const rects = boxes.length > 0 ? boxes : [el.getBoundingClientRect()];
        const left = Math.min(...rects.map((r) => r.left)), right = Math.max(...rects.map((r) => r.right));
        const top = Math.min(...rects.map((r) => r.top)), bottom = Math.max(...rects.map((r) => r.bottom));
        return { left, right, top, bottom, width: right - left, height: bottom - top } as DOMRect;
      };
      const parts = [...bar.children].map((el) => ({ el, rect: inner(el) })).filter((p) => p.rect.width > 0);
      for (const p of parts) {
        if (p.rect.right > box.right + 1 || p.rect.left < box.left - 1) found.push(`barre : ${name(p.el)} sort de la barre`);
        // Ce qu'un bloc contient ne sort pas du bloc lui-même.
        const own = p.el.getBoundingClientRect();
        for (const child of p.el.querySelectorAll("*")) {
          const c = child.getBoundingClientRect();
          if (c.width > 0 && (c.right > own.right + 1 || c.left < own.left - 1)) found.push(`barre : ${name(child)} sort de ${name(p.el)}`);
        }
      }
      for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
        const x = parts[a]!.rect, y = parts[b]!.rect;
        const sideBySide = x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
        if (sideBySide) found.push(`barre : ${name(parts[a]!.el)} chevauche ${name(parts[b]!.el)}`);
      }
    }
    return found;
  });
}

const PAGES = ["/", "/?categorie=tout", "/historique", "/parametres"];

for (const mode of ["visiteur", "connecté"] as const) {
  test.describe(`balayage des largeurs, ${mode}`, () => {
    test.beforeEach(async ({ context, baseURL }) => {
      await localImages(context);
      if (mode === "connecté") await signedIn(context, baseURL!);
    });
    for (const url of mode === "visiteur" ? [...PAGES.slice(0, 3)] : PAGES) {
      test(`${url}`, async ({ page }) => {
        await page.setViewportSize({ width: 1920, height: 900 });
        await page.goto(url);
        await page.locator(".topbar").waitFor();
        await page.waitForTimeout(300);
        const failures: string[] = [];
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          await page.waitForTimeout(40);
          for (const problem of await problemsAt(page)) failures.push(`${width} px — ${problem}`);
        }
        expect(failures).toEqual([]);
      });
    }
  });
}
