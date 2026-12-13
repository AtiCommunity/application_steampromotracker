import { expect, test } from "vitest";
import { injectPreview, parseShare, previewTags, type SharedGame } from "../src/share-preview.ts";

const HTML = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Steam Promo Tracker</title></head><body></body></html>';
const BASE = new URL("https://soldes.exemple.test");
const game = (over: Partial<SharedGame> = {}): SharedGame => ({
  name: "Hades", discountPct: 70, finalCents: 749, originalCents: 2499,
  endsAt: new Date("2026-12-11T18:00:00Z"), ended: false,
  imageUrl: "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1145360/header.jpg", ...over,
});

test("parseShare : jeu, pays et langue valides, sinon France et français (langue inconnue)", () => {
  expect(parseShare({ jeu: "620", pays: "US", langue: "en" })).toEqual({ appid: 620, country: "US", locale: "en" });
  expect(parseShare({ jeu: "620" })).toEqual({ appid: 620, country: "FR", locale: "fr" });
  expect(parseShare({ jeu: "620", pays: "XX", langue: "de" })).toEqual({ appid: 620, country: "FR", locale: "de" });
  expect(parseShare({ jeu: "620", langue: "xx" })).toEqual({ appid: 620, country: "FR", locale: "fr" });
  for (const jeu of [undefined, "0", "-3", "abc", "1.5", "99999999999", ["1", "2"]]) expect(parseShare({ jeu })).toBeNull();
});

test("les balises disent le nom, la remise, le prix et la fin, en français", () => {
  const tags = previewTags(game(), "fr", BASE, "/?jeu=1145360", "FR");
  expect(tags).toContain('<meta property="og:title" content="Hades : -70 %">');
  expect(tags).toMatch(/og:description" content="7,49\s€\sau lieu de 24,99\s€ · jusqu&#39;au 11 décembre/);
  expect(tags).toContain('<meta property="og:image" content="https://shared.akamai.steamstatic.com/');
  expect(tags).toContain('<meta name="twitter:card" content="summary_large_image">');
  expect(tags).toContain('<meta property="og:url" content="https://soldes.exemple.test/?jeu=1145360">');
  expect(tags).toContain('<meta name="theme-color"');
});

test("en anglais, et une promotion terminée le dit", () => {
  expect(previewTags(game(), "en", BASE, "/", "US")).toMatch(/\$7\.49 instead of \$24\.99 · until December 11/);
  expect(previewTags(game({ ended: true }), "fr", BASE, "/", "FR")).toContain("Promotion terminée");
});

test("un nom piégé est échappé et une image hors https est ignorée", () => {
  const tags = previewTags(game({ name: '"><script>x</script>', imageUrl: "javascript:alert(1)" }), "fr", BASE, "/", "FR");
  expect(tags).not.toContain("<script>");
  expect(tags).not.toContain("og:image");
});

test("injectPreview remplace le titre et les balises existantes, sans toucher au reste", () => {
  const out = injectPreview(HTML, '<meta property="og:title" content="X">', "Hades : -70 %");
  expect(out).toContain("<title>Hades : -70 %</title>");
  expect(out).toContain('<meta property="og:title" content="X">\n</head>');
  expect(out).not.toContain("<title>Steam Promo Tracker</title>");
});

test("l'aperçu suit la langue du lien : titre, prix et date", () => {
  const tags = previewTags(game(), "de", BASE, "/?jeu=1", "DE");
  expect(tags).toContain("Hades: -70");
  expect(tags).toContain("statt");
  expect(tags).toContain("Pariser Zeit");
  expect(previewTags(game({ ended: true }), "de", BASE, "/?jeu=1", "DE")).toContain("Angebot beendet");
});
