/** Une application construite factice : les tests du serveur ne dépendent pas de la construction. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const INDEX = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>coquille de test</title></head><body></body></html>';

export function webRootFixture(): { path: string; remove(): void } {
  const path = mkdtempSync(join(tmpdir(), "soldes-web-"));
  mkdirSync(join(path, "assets"));
  writeFileSync(join(path, "index.html"), INDEX);
  writeFileSync(join(path, "sw.js"), "// service worker factice\n");
  writeFileSync(join(path, "manifest.webmanifest"), "{}");
  writeFileSync(join(path, "assets", "app-abc.js"), "// application factice\n");
  return { path, remove: () => rmSync(path, { recursive: true, force: true }) };
}
