// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { injectShell, LAZY } from "../build/shell.ts";

const files = (page = "<html>1</html>") => [
  { path: "/assets/app.js", content: new TextEncoder().encode("code") }, { path: "/index.html", content: page },
];
const shellOf = (source: string) => JSON.parse(source.replace(/^const SHELL = /, "").replace(/;$/, ""));

test("la liste des fichiers et une version de 12 caractères remplacent le repère", () => {
  const shell = shellOf(injectShell("const SHELL = __SHELL__;", files()));
  expect(shell.files).toEqual(["/assets/app.js", "/index.html"]);
  expect(shell.version).toMatch(/^[0-9a-f]{12}$/);
});

test("la version change avec un contenu ou un nom, pas avec l'ordre de lecture", () => {
  const version = (list: Parameters<typeof injectShell>[1]) => shellOf(injectShell("const SHELL = __SHELL__;", list)).version;
  expect(version(files())).toBe(version(files().reverse()));
  expect(version(files("<html>2</html>"))).not.toBe(version(files()));
  expect(version(files().map((f) => ({ ...f, path: `${f.path}x` })))).not.toBe(version(files()));
});

test.each(["const SHELL = 1;", "a(__SHELL__); b(__SHELL__);"])("source sans repère unique : erreur (%s)", (source) => {
  expect(() => injectShell(source, files())).toThrow(/__SHELL__/);
});

const open = (name: string) => new URL(`../public/${name}`, import.meta.url);

test("manifeste : installable, aux couleurs de l'application", () => {
  const manifest = JSON.parse(readFileSync(open("manifest.webmanifest"), "utf8"));
  expect(manifest).toMatchObject({
    id: "/", scope: "/", start_url: "/", display: "standalone", lang: "fr",
    background_color: "#18212d", theme_color: "#18212d",
  });
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(["192x192", "512x512", "any"]);
  for (const icon of manifest.icons) expect(existsSync(open(icon.src.slice(1))), icon.src).toBe(true);
});

test.each([["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180]] as const)(
  "%s a bien les dimensions annoncées", (name, side) => {
    const png = readFileSync(open(name));
    expect([png.subarray(1, 4).toString(), png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(["PNG", side, side]);
  });

test("le nom « Steam Promo Tracker » remplace l'ancien partout où il se lit", () => {
  const manifest = JSON.parse(readFileSync(open("manifest.webmanifest"), "utf8"));
  expect([manifest.name, manifest.short_name]).toEqual(["Steam Promo Tracker", "Promo Tracker"]);
  for (const path of ["../src/i18n/fr.ts", "../src/i18n/en.ts", "../index.html", "manifest.webmanifest", "sw.js",
    "../../server/src/push/message.ts"]) {
    const text = readFileSync(path.startsWith("..") ? new URL(path.replace(/^\.\.\//, "../"), import.meta.url) : open(path), "utf8");
    expect(text, path).not.toContain("Soldes Steam");
  }
});

test("l'icône est le logo Prisme de la conception", () => {
  const spec = new URL("../../docs/superpowers/specs/2026-12-01-logo-prisme.svg", import.meta.url);
  expect(readFileSync(open("icon.svg"), "utf8")).toBe(readFileSync(spec, "utf8"));
});

test("le lecteur de flux vidéo (hls.js) reste hors de la coquille gardée hors connexion", () => {
  expect(LAZY.test("/assets/hls-Bex0U6oX.js")).toBe(true);
  expect(LAZY.test("/assets/index-DZ_z2RPJ.js")).toBe(false);
  // Le build réel : si le morceau n'existe plus sous ce nom, la coquille le garderait sans qu'on s'en aperçoive.
  const built = "dist/assets";
  if (existsSync(built)) {
    const names = readdirSync(built);
    expect(names.some((n) => LAZY.test(`/assets/${n}`))).toBe(true);
  }
});

test("Réglages et Historique sont des morceaux à part, pourtant gardés dans la coquille hors connexion", () => {
  const built = "dist/assets";
  if (!existsSync(built)) return;
  const sw = readFileSync("dist/sw.js", "utf8");
  const files = readdirSync(built).filter((n) => n.endsWith(".js"));
  for (const name of ["History", "Settings"]) {
    const chunk = files.find((n) => n.startsWith(`${name}-`));
    expect(chunk, `${name} doit être un morceau séparé`).toBeDefined();
    expect(sw).toContain(`/assets/${chunk}`);
  }
});
