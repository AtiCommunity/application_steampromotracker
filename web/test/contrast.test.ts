// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const tokens = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]));

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function ratio(a: string, b: string) {
  const [high, low] = [luminance(tokens[a]!), luminance(tokens[b]!)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}

test("les couleurs sont celles de la direction visuelle", () => {
  expect(tokens).toEqual({
    fond: "#18212d", surface: "#212d3c", "surface-haute": "#2c3d52", "surface-survol": "#38506b", barre: "#101822", texte: "#e3e9f0", "texte-doux": "#a9b8c9",
    accent: "#6cc4f5", "sur-accent": "#06202f", "remise-fond": "#3d5a22", "remise-texte": "#d2f07c", alerte: "#ff9d8a",
    "accent-survol": "#8fd3fa", "bleu-vif": "#4aa8ee", "halo-haut": "#25406a", "fond-bas": "#0d131c",
    "vert-vif": "#a6e04a", "vert-franc": "#6fb92a", "sur-vert": "#10230a", ambre: "#f5b942", "sur-etiquette": "#2b1b00",
  });
});

const PAIRS = [
  ...["texte", "texte-doux", "accent"].flatMap((f) => ["fond", "surface", "surface-haute"].map((b) => [f, b])),
  ["alerte", "fond"], ["alerte", "surface"], ["sur-accent", "accent"], ["remise-texte", "remise-fond"],
  ["remise-texte", "fond"], ["texte", "barre"], ["texte-doux", "barre"],
  ["texte", "surface-survol"], ["sur-accent", "accent-survol"], ["sur-accent", "bleu-vif"], ["sur-vert", "vert-vif"], ["sur-vert", "vert-franc"], ["sur-etiquette", "ambre"], ["sur-etiquette", "alerte"],
  ...["texte", "texte-doux"].flatMap((f) => ["halo-haut", "fond-bas"].map((b) => [f, b])),
] as [string, string][];

test.each(PAIRS)("%s sur %s reste lisible (WCAG 4,5)", (front, back) => {
  expect(ratio(front, back)).toBeGreaterThanOrEqual(4.5);
});

const appCss = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** Rapport de contraste du texte `alerte` sur un fond `alerte` à l'opacité `alpha` posé sur `back`. */
function dangerRatio(alpha: number, back: string) {
  const text = rgb(tokens["alerte"]!);
  const blended = rgb(tokens[back]!).map((v, i) => text[i]! * alpha + v * (1 - alpha));
  const [high, low] = [lum(text), lum(blended)].sort((x, y) => y - x);
  return (high! + 0.05) / (low! + 0.05);
}
const alphaOf = (selector: string) => {
  const rule = appCss.match(new RegExp(`${selector.replace(/[.:()]/g, "\\$&")} \\{[^}]*background: rgba\\(255, 157, 138, ([\\d.]+)\\)`));
  if (!rule) throw new Error(`opacité introuvable pour ${selector}`);
  return Number(rule[1]);
};
const DANGER = [
  [".button-danger", ["fond", "surface", "surface-haute"]],
  [".button-danger:hover:not(:disabled)", ["fond", "surface"]],
] as const;
test.each(DANGER.flatMap(([sel, backs]) => backs.map((b) => [sel, b] as const)))(
  "le texte du destructif (%s) reste lisible sur %s (WCAG 4,5)",
  (selector, back) => {
    expect(dangerRatio(alphaOf(selector), back)).toBeGreaterThanOrEqual(4.5);
  });

test("la barre du haut en verre dépoli garde le texte doux lisible sur le pire fond (blanc)", () => {
  const m = appCss.match(/@supports \(backdrop-filter[^{]*\{\s*(?:@media[^{]*\{\s*)?\.topbar \{[^}]*background: rgba\(16, 24, 34, ([\d.]+)\)/);
  if (!m) throw new Error("opacité de la barre introuvable");
  const alpha = Number(m[1]);
  const base = rgb(tokens["barre"]!);
  const blended = base.map((v) => v * alpha + 255 * (1 - alpha));
  const [high, low] = [lum(rgb(tokens["texte-doux"]!)), lum(blended)].sort((x, y) => y - x);
  expect((high! + 0.05) / (low! + 0.05)).toBeGreaterThanOrEqual(4.5);
});
