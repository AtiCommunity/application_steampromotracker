/**
 * Faux serveur des essais de navigateur : l'application construite et une API en mémoire.
 * Il applique la politique de contenu du vrai serveur et ne joint jamais Steam.
 * Le cookie « scenario » choisit l'état : deconnecte (défaut) ou connecte.
 */
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ApiErrorCode, Game, Profile, PushTestResult } from "../../server/src/api.ts";
import { CONTENT_POLICY } from "../../server/src/content-policy.ts";
import { CATALOG, PROFILE, WEEK, WEEKS } from "./data.ts";

const ROOT = resolve(fileURLToPath(new URL("../dist/", import.meta.url)));
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json",
};
// Une clé publique de forme valide, qui ne correspond à aucun envoi.
const PUBLIC_KEY = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url");

const scenario = (request: IncomingMessage) => /(?:^|; )scenario=(\w+)/.exec(request.headers.cookie ?? "")?.[1];
const choose = (value: string): Record<string, string> => ({ "set-cookie": `scenario=${value}; Path=/; HttpOnly; SameSite=Lax` });

function send(response: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers });
  response.end(JSON.stringify(body));
}
const refuse = (response: ServerResponse, status: number, error: ApiErrorCode) => send(response, status, { error });

async function body(request: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of request) text += chunk;
  return text ? JSON.parse(text) : {};
}

// La langue choisie est gardée dans un cookie : chaque navigateur d'essai reste indépendant.
const profileOf = (request: IncomingMessage, change: Partial<Profile> = {}): Profile => ({
  ...PROFILE, locale: /(?:^|; )langue=en/.test(request.headers.cookie ?? "") ? "en" : "fr",
  minDiscount: minDiscountOf(request), ...change,
});

/** La remise du filtre, gardée dans un cookie comme la langue : chaque navigateur d'essai reste indépendant. */
const minDiscountOf = (request: IncomingMessage) => Number(/(?:^|; )remise=(\d+)/.exec(request.headers.cookie ?? "")?.[1] ?? 50);

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const SORTS: Record<string, (a: Game, b: Game) => number> = {
  discount: (a, b) => b.discountPct - a.discountPct, price: (a, b) => a.finalCents - b.finalCents,
  reviews: (a, b) => (b.reviewPercent ?? -1) - (a.reviewPercent ?? -1), name: (a, b) => plain(a.name).localeCompare(plain(b.name)),
};

/** Une page de « Tout » : recherche sans accents ni casse, tri, 50 jeux au plus. */
function catalogPage(request: IncomingMessage) {
  const query = new URL(request.url ?? "/", "http://127.0.0.1").searchParams;
  const search = plain(query.get("search") ?? "");
  const sort = SORTS[query.get("sort") ?? "discount"] ?? SORTS["discount"]!;
  const found = CATALOG.filter((g) => g.discountPct >= minDiscountOf(request) && plain(g.name).includes(search))
    .sort((a, b) => sort(a, b) || a.appid - b.appid);
  const offset = Number(query.get("offset") ?? 0);
  return { total: found.length, games: found.slice(offset, offset + 50) };
}

async function api(request: IncomingMessage, response: ServerResponse, path: string) {
  const route = `${request.method} ${path}`;
  if (route === "GET /api/auth/steam/start") {
    // Un SteamID inconnu crée le compte au retour de Steam : la session s'ouvre sans autre étape.
    response.writeHead(302, { location: "/", ...choose("connecte") });
    return response.end();
  }
  if (route === "POST /api/logout") return send(response, 200, { ok: true }, choose("deconnecte"));
  if (route === "GET /api/push/public-key") return send(response, 200, { publicKey: PUBLIC_KEY });
  if (scenario(request) !== "connecte") return refuse(response, 401, "not_signed_in");

  if (route === "GET /api/me") return send(response, 200, profileOf(request));
  if (route === "PATCH /api/me") {
    const change = (await body(request)) as Partial<Profile>;
    const cookies = [
      ...(change.locale ? [`langue=${change.locale}; Path=/`] : []),
      ...(change.minDiscount ? [`remise=${change.minDiscount}; Path=/`] : []),
    ];
    return send(response, 200, profileOf(request, change), cookies.length > 0 ? { "set-cookie": cookies } : {});
  }
  if (route === "DELETE /api/me") return send(response, 200, { ok: true }, choose("deconnecte"));
  if (route === "GET /api/weeks") return send(response, 200, { ...WEEKS, minDiscount: minDiscountOf(request) });
  const all = request.method === "GET" ? /^\/api\/weeks\/(\d{4}-\d\d-\d\d)\/all$/.exec(path) : null;
  if (all) return send(response, 200, catalogPage(request));
  const week = request.method === "GET" ? WEEK[path.replace("/api/weeks/", "")] : undefined;
  if (week) {
    const minDiscount = minDiscountOf(request);
    const games = week.games.filter((game) => game.discountPct >= minDiscount);
    const gifts = week.gifts.filter((game) => game.discountPct >= minDiscount);
    return send(response, 200, { ...week, minDiscount, hidden: week.games.length - games.length, games, gifts });
  }
  if (path === "/api/push/subscription") return send(response, 200, { ok: true });
  if (route === "POST /api/push/test") return send(response, 200, { result: "sent" } satisfies PushTestResult);
  return refuse(response, 404, "not_found");
}

async function file(response: ServerResponse, path: string) {
  const page = path === "/" || path === "/historique" || path === "/parametres" || /^\/semaines\/[^/]+$/.test(path);
  const target = join(ROOT, page ? "index.html" : path);
  const content = target.startsWith(ROOT + sep) ? await readFile(target).catch(() => null) : null;
  if (!content) return refuse(response, 404, "not_found");
  response.writeHead(200, {
    "content-type": TYPES[extname(target)] ?? "application/octet-stream",
    "cache-control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
  });
  response.end(content);
}

export async function startFakeServer(port: number): Promise<{ url: string; stop(): Promise<void> }> {
  const server = createServer((request, response) => {
    response.setHeader("content-security-policy", CONTENT_POLICY);
    response.setHeader("x-content-type-options", "nosniff");
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    void (path.startsWith("/api/") ? api(request, response, path) : file(response, path));
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  const address = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${address.port}`,
    stop: () => new Promise((done) => {
      server.close(() => done());
      server.closeAllConnections();
    }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(`Faux serveur : ${(await startFakeServer(4173)).url}`);
}
