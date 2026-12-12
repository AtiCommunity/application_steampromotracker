import { describe, expect, it } from "vitest";
import { directionOf, LOCALE_CODES, pickLocale, steamLanguage, toLocale } from "./locales.ts";

describe("locales", () => {
  it("choisit la première langue du navigateur disponible, sinon l'anglais", () => {
    expect(pickLocale(["fr-CA", "en"])).toBe("fr");
    expect(pickLocale(["xx", "pt-BR"])).toBe("pt-BR");
    expect(pickLocale(["pt-PT"])).toBe("pt");
    expect(pickLocale(["es-MX"])).toBe("es-419");
    expect(pickLocale(["es-ES"])).toBe("es");
    expect(pickLocale(["zh-Hant-TW"])).toBe("zh-TW");
    expect(pickLocale(["zh"])).toBe("zh-CN");
    expect(pickLocale(["nb-NO"])).toBe("no");
    expect(pickLocale(["xx", "yy"])).toBe("en");
    expect(pickLocale([])).toBe("en");
  });
  it("garde les codes uniques, avec une langue Steam chacun", () => {
    expect(new Set(LOCALE_CODES).size).toBe(LOCALE_CODES.length);
    expect(new Set(LOCALE_CODES.map(steamLanguage)).size).toBe(LOCALE_CODES.length);
  });
  it("inconnue, une langue devient l'anglais ; l'arabe s'écrit de droite à gauche", () => {
    expect(toLocale("klingon")).toBe("en");
    expect(directionOf("ar")).toBe("rtl");
    expect(directionOf("fr")).toBe("ltr");
  });
});
