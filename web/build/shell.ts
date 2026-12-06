/** Écrit dans le service worker la liste des fichiers construits et la version qu'ils forment. */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve, sep } from "node:path";
import type { Plugin } from "vite";

export function injectShell(source: string, files: { path: string; content: Uint8Array | string }[]): string {
  const parts = source.split("__SHELL__");
  if (parts.length !== 2) throw new Error("sw.js doit contenir le repère __SHELL__ exactement une fois");
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : 1));
  const hash = createHash("sha256");
  for (const file of sorted) {
    hash.update(`${file.path}\0${createHash("sha256").update(file.content).digest("hex")}\0`);
  }
  const shell = { version: hash.digest("hex").slice(0, 12), files: sorted.map((file) => file.path) };
  return parts.join(JSON.stringify(shell));
}

/** Le lecteur de flux vidéo (hls.js) ne se charge qu'au clic sur un trailer : il ne fait pas partie de la coquille gardée hors connexion. */
export const LAZY = /^\/assets\/hls[-.]/;

export function shellPlugin(): Plugin {
  let out = "";
  return {
    name: "soldes-coquille",
    apply: "build",
    configResolved(config) { out = resolve(config.root, config.build.outDir); },
    async closeBundle() {
      const entries = await readdir(out, { recursive: true, withFileTypes: true });
      const paths = entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
      const files = await Promise.all(paths.map(async (path) => ({
        path: `/${relative(out, path).split(sep).join("/")}`, content: await readFile(path),
      })));
      const worker = join(out, "sw.js");
      await writeFile(worker, injectShell(await readFile(worker, "utf8"), files.filter((f) => f.path !== "/sw.js" && !LAZY.test(f.path))));
    },
  };
}
