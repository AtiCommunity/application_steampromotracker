// @vitest-environment node
process.env.TZ = "America/Los_Angeles";
import { expect, test } from "vitest";
import { formatDate, formatPrice, formatWeek } from "../src/format.ts";

test("la date d'une semaine ne recule pas à l'ouest de Greenwich", () => {
  expect(new Date("2026-11-30T00:00:00Z").getDate()).toBe(29); // le fuseau d'essai est bien actif
  expect(formatWeek("2026-11-30", "fr")).toBe("Semaine du 30 novembre 2026");
  expect(formatWeek("2026-11-30", "en")).toBe("Week of November 30, 2026");
});

test("un instant est donné à l'heure de l'appareil", () => {
  expect(formatDate("2026-12-01T20:05:00Z", "fr")).toMatch(/1er décembre.*12:05/);
  expect(formatDate("2026-12-01T20:05:00Z", "en")).toMatch(/December 1.*12:05\sPM/);
});

test("prix d'origine dans la devise du pays du relevé", () => {
  expect(formatPrice(1999, "FR", "fr").replace(/\s/g, " ")).toBe("19,99 €");
  expect(formatPrice(1999, "US", "en")).toBe("$19.99");
  expect(formatPrice(1999, "GB", "en")).toBe("£19.99");
  expect(formatPrice(1999, "CH", "en").replace(/\s/g, " ")).toBe("CHF 19.99");
  expect(formatPrice(1999, "PL", "fr").replace(/\s/g, " ")).toBe("19,99 PLN");
  expect(formatPrice(1999, "BR", "en").replace(/\s/g, " ")).toBe("R$19.99");
});

test("chaque pays a une devise, un libellé français et un libellé anglais, et le serveur le connaît", async () => {
  const { CURRENCIES, currencySymbol } = await import("../src/format.ts");
  const { fr } = await import("../src/i18n/fr.ts");
  const { en } = await import("../src/i18n/en.ts");
  const { COUNTRIES } = await import("../../server/src/catalog/constants.ts");
  const { STORES: serverStores } = await import("../../server/src/catalog/stores.ts");
  expect(Object.keys(CURRENCIES)).toEqual(Object.keys(COUNTRIES));
  // Le web et le serveur gardent la même liste de magasins, avec les mêmes devises.
  expect(CURRENCIES).toEqual(Object.fromEntries(Object.entries(serverStores).map(([c, s]) => [c, s.currency])));
  for (const country of Object.keys(CURRENCIES) as (keyof typeof CURRENCIES)[]) {
    expect(currencySymbol(country, "en")).toBeTruthy();
  }
  // Les premiers magasins ont un libellé écrit à la main ; les autres, un libellé tiré de la langue du navigateur.
  for (const country of ["FR", "US", "GB", "CA", "AU", "CH", "PL", "BR", "JP", "DE"]) {
    expect(fr).toHaveProperty(`settings.country.${country}`);
    expect(en).toHaveProperty(`settings.country.${country}`);
  }
});

test("en français, le premier du mois s'écrit « 1er » ; les autres jours restent des nombres", () => {
  expect(formatWeek("2026-06-01", "fr")).toBe("Semaine du 1er juin 2026");
  expect(formatDate("2026-12-11T20:05:00Z", "fr")).toContain("11 décembre");
  expect(formatDate("2026-12-21T20:05:00Z", "fr")).toContain("21 décembre");
  expect(formatWeek("2026-06-01", "en")).toBe("Week of June 1, 2026");
});
