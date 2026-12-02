// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");

/** Découpe la feuille en blocs de premier niveau : { prelude, body, start }. */
function topBlocks(source: string) {
  const blocks: { prelude: string; body: string; start: number }[] = [];
  let depth = 0, start = 0, open = 0;
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, (m) => " ".repeat(m.length));
  for (let i = 0; i < clean.length; i++) {
    if (clean[i] === "{") { if (depth === 0) open = i; depth++; }
    else if (clean[i] === "}") {
      depth--;
      if (depth === 0) { blocks.push({ prelude: clean.slice(start, open).trim(), body: clean.slice(open + 1, i), start }); start = i + 1; }
    }
  }
  return blocks;
}

/** Toutes les règles (même imbriquées dans un @media ou @supports) : sélecteur et déclarations. */
function rules(source: string): { selector: string; body: string }[] {
  const out: { selector: string; body: string }[] = [];
  for (const block of topBlocks(source)) {
    if (block.prelude.startsWith("@")) { if (/^@(media|supports)/.test(block.prelude)) out.push(...rules(block.body)); }
    else out.push({ selector: block.prelude, body: block.body });
  }
  return out;
}

test("la cascade ne touche que les six premières cartes", () => {
  const cascade = rules(css).filter((r) => /animation(-name)?\s*:[^;]*\bmonte\b/.test(r.body));
  expect(cascade.length).toBeGreaterThan(0);
  for (const rule of cascade) expect(rule.selector, rule.selector).toContain(":nth-child(-n+6)");
});

test("backdrop-filter n'apparaît que dans un bloc @supports", () => {
  const outside = topBlocks(css).filter((b) => !/^@supports/.test(b.prelude) && /backdrop-filter/.test(b.body));
  expect(outside).toEqual([]);
  const inside = topBlocks(css).filter((b) => /^@supports\s*\(\s*backdrop-filter/.test(b.prelude) && /backdrop-filter/.test(b.body));
  expect(inside.length).toBeGreaterThan(0);
});

test("le bloc prefers-reduced-motion existe, est le dernier et coupe animation et transition", () => {
  const blocks = topBlocks(css);
  const last = blocks[blocks.length - 1]!;
  expect(last.prelude).toMatch(/^@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  expect(last.body).toMatch(/animation:\s*none/);
  expect(last.body).toMatch(/transition:\s*none/);
});

test("aucun url( ni data: dans la feuille", () => {
  expect(css).not.toMatch(/url\(/);
  expect(css).not.toMatch(/data:/);
});

test("les cartes de jeux n'ont pas de backdrop-filter", () => {
  for (const rule of rules(css).filter((r) => /\.tile/.test(r.selector))) expect(rule.body, rule.selector).not.toMatch(/backdrop-filter/);
});
