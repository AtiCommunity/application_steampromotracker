/** Refuse une construction que la politique de contenu casserait dans le navigateur. */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const ELSEWHERE = String.raw`(?:[a-z][a-z0-9+.-]*:)?\/\/`;

const HTML_RULES: [RegExp, string][] = [
  [/<script\b(?![^>]*\ssrc\s*=)[^>]*>/i, "script en ligne"],
  [/<style\b/i, "feuille de style en ligne"],
  [/<[a-z][^>]*\sstyle\s*=/i, "attribut style"],
  [/<[a-z][^>]*\son[a-z]+\s*=/i, "gestionnaire d'événement en ligne"],
  [new RegExp(String.raw`<(?:script|link)\b[^>]*\s(?:src|href)\s*=\s*["']?\s*${ELSEWHERE}`, "i"), "ressource d'un autre site"],
];

const CSS_RULES: [RegExp, string][] = [
  [/url\(\s*["']?\s*data:/i, "données intégrées (url data:)"],
  [new RegExp(String.raw`url\(\s*["']?\s*(?:https?:)?\/\/`, "i"), "ressource d'un autre site"],
];

/** Chemins relatifs vers contenus ; rend une ligne par violation. */
export function checkDist(files: Record<string, string>): string[] {
  return Object.entries(files).flatMap(([path, content]) => {
    const rules = path.endsWith(".html") ? HTML_RULES : path.endsWith(".css") ? CSS_RULES : [];
    return rules.filter(([pattern]) => pattern.test(content)).map(([, label]) => `${path} : ${label}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2] ?? "dist";
  const files = Object.fromEntries(readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(html|css)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => [relative(root, path).split(sep).join("/"), readFileSync(path, "utf8")]));
  const violations = files["index.html"] === undefined ? ["index.html : absent"] : checkDist(files);
  for (const line of violations) console.error(line);
  if (violations.length) process.exit(1);
  console.log(`Politique de contenu : ${Object.keys(files).length} fichiers vérifiés, aucune violation.`);
}
