/**
 * Faux serveur des essais de navigateur : l'application construite et une API en mémoire.
 * Il applique la politique de contenu du vrai serveur et ne joint jamais Steam.
 * Le cookie « scenario » choisit l'état : deconnecte (défaut) ou connecte.
 */
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { ApiErrorCode, Game, PriceHistory, ListCategory, Profile, PushDevicesResponse, PushTestResult, TagsResponse, WeekResponse } from "../../server/src/api.ts";
import { CONTENT_POLICY } from "../../server/src/content-policy.ts";
import { LISTS, PROFILE, TAG_IDS, WEEKS } from "./data.ts";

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
  minDiscount: minDiscountOf(request), ...alertsOf(request), ...change,
});

/** Les réglages d'alertes, gardés dans le cookie « alertes » (JSON encodé) comme la langue. */
const alertsOf = (request: IncomingMessage): Partial<Profile> => {
  try {
    const raw = /(?:^|; )alertes=([^;]*)/.exec(request.headers.cookie ?? "")?.[1];
    return raw ? JSON.parse(decodeURIComponent(raw)) as Partial<Profile> : {};
  } catch { return {}; }
};
const ALERT_KEYS = ["notifyFollow", "notifyWishlist", "notifyTaste", "notifySite", "notifyHour"] as const;

/** La remise du filtre, gardée dans un cookie comme la langue : chaque navigateur d'essai reste indépendant. */
const minDiscountOf = (request: IncomingMessage) => Number(/(?:^|; )remise=(\d+)/.exec(request.headers.cookie ?? "")?.[1] ?? 50);

/** L'état de la liste de souhaits, gardé dans le cookie « envies » (ok, stale, private ou none) ; privée par défaut. */
const wishlistStateOf = (request: IncomingMessage): WeekResponse["wishlistState"] =>
  (/(?:^|; )envies=(ok|stale|private|none)/.exec(request.headers.cookie ?? "")?.[1] ?? "private") as WeekResponse["wishlistState"];

/** Les jeux suivis (« f ») et masqués (« h »), gardés dans un cookie comme la langue : un jeu n'a qu'une marque. */
type Marks = Record<number, "f" | "h">;
const marksOf = (request: IncomingMessage): Marks => Object.fromEntries(
  (/(?:^|; )marques=([\d:fh,]*)/.exec(request.headers.cookie ?? "")?.[1] ?? "").split(",").filter(Boolean)
    .map((pair) => pair.split(":")).map(([id, kind]) => [Number(id), kind as "f" | "h"]));
const marksCookie = (marks: Marks) =>
  ({ "set-cookie": `marques=${Object.entries(marks).map(([id, kind]) => `${id}:${kind}`).join(",")}; Path=/` });
const nameOf = (appid: number) => Object.values(LISTS).flatMap((l) => l.all).find((g) => g.appid === appid)?.name;

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const SORTS: Record<string, (a: Game, b: Game) => number> = {
  discount: (a, b) => b.discountPct - a.discountPct, price: (a, b) => a.finalCents - b.finalCents,
  added: (a, b) => b.appid - a.appid, reviews: (a, b) => (b.reviewPercent ?? -1) - (a.reviewPercent ?? -1), name: (a, b) => plain(a.name).localeCompare(plain(b.name)),
};

const CATEGORIES = ["forYou", "topRated", "discounts", "news", "ending", "gifts", "all", "followed", "wishlist"];
const LEADS = { forYou: 31, topRated: 30, discounts: 30, news: 20, ending: 30, gifts: 30, wishlist: 30, followed: 30 } as const;

/** La première lettre du nom : « A » à « Z » sans casse ni accent, « 0-9 » ou « # » pour le reste. */
function startsWith(name: string, letter: string): boolean {
  const first = plain(name).charAt(0);
  return letter === "" || (letter === "0-9" ? /[0-9]/.test(first) : letter === "#" ? !/[a-z0-9]/.test(first) : first === letter.toLowerCase());
}

/** Les jeux d'une catégorie que la remise du compte garde, recherchés et triés comme le fait le vrai serveur. */
function listOf(request: IncomingMessage, weekStart: string, category: ListCategory, search: string, letter: string, sort: string,
  tags: string[] = [], maxPrice: number | null = null) {
  const ended = (g: Game) => Number(g.endedAt !== null);
  const marks = marksOf(request);
  // « Suivis » : les jeux suivis encore en promo ; ailleurs, les jeux masqués ne paraissent pas.
  const source = category === "followed"
    ? (LISTS[weekStart]?.all ?? []).filter((g) => marks[g.appid] === "f" && g.endedAt === null)
    : (LISTS[weekStart]?.[category] ?? []).filter((g) => marks[g.appid] !== "h");
  const found = source.map((g) => ({ ...g, followed: marks[g.appid] === "f" }))
    .filter((g) => g.discountPct >= minDiscountOf(request) && plain(g.name).includes(plain(search)) && startsWith(g.name, letter)
      && tags.every((tag) => g.tags.includes(tag)) && (maxPrice === null || g.finalCents <= maxPrice));
  // « recommandé » : l'ordre de la catégorie, les promos finies à la fin ; chaque tri est total.
  return sort === "recommended" ? found.map((g, i) => ({ g, i })).sort((a, b) => ended(a.g) - ended(b.g) || a.i - b.i).map(({ g }) => g)
    : [...found].sort((a, b) => SORTS[sort]!(a, b) || a.appid - b.appid);
}

/** Une page d'une catégorie : 50 jeux au plus. */
function listPage(request: IncomingMessage, weekStart: string) {
  const query = new URL(request.url ?? "/", "http://127.0.0.1").searchParams;
  const category = query.get("category") ?? "all";
  const sort = query.get("sort") ?? "recommended";
  if (!CATEGORIES.includes(category) || (sort !== "recommended" && !SORTS[sort])) return null;
  const names = Object.fromEntries(Object.entries(TAG_IDS).map(([name, id]) => [id, name]));
  const wanted = (query.get("tags") ?? "").split(",").filter(Boolean).map((id) => names[Number(id)] ?? "?");
  if (wanted.length > 3 || wanted.includes("?")) return null;
  const max = query.get("maxPrice");
  const found = listOf(request, weekStart, category as ListCategory, query.get("search") ?? "", query.get("letter") ?? "", sort,
    wanted, max === null ? null : Number(max));
  const offset = Number(query.get("offset") ?? 0);
  return { total: found.length, games: found.slice(offset, offset + 50) };
}

/** L'accueil d'une semaine : les premiers jeux en cours de chaque catégorie. */
function weekOf(request: IncomingMessage, weekStart: string): WeekResponse | null {
  const lists = LISTS[weekStart];
  if (!lists) return null;
  const minDiscount = minDiscountOf(request);
  const kept = lists.all.filter((g) => g.discountPct >= minDiscount).length;
  const leads = Object.fromEntries(Object.entries(LEADS).map(([category, limit]) => [category,
    listOf(request, weekStart, category as ListCategory, "", "", "recommended").filter((g) => g.endedAt === null).slice(0, limit)]));
  return { weekStart, minDiscount, total: kept, hidden: lists.all.length - kept, taste: true, wishlistState: wishlistStateOf(request), leads: leads as WeekResponse["leads"] };
}

/** Huit semaines de prix pour tout jeu connu : le plus récent est le plus bas. */
const FAKE_MEDIA = {
  trailers: [{ name: "Annonce", poster: "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/poster.jpg",
    sources: [{ src: "https://video.akamai.steamstatic.com/store_trailers/1/2/h/9/movie480.mp4", type: "video/mp4" }] }],
  screenshots: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
    const url = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/ss_${n}.jpg`;
    return { thumb: url, full: url };
  }),
};

function priceHistory(appid: number): PriceHistory | null {
  const known = Object.values(LISTS).flatMap((l) => l.all).find((g) => g.appid === appid);
  if (!known) return null;
  const weekStarts = ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];
  const points = weekStarts.map((weekStart, i) => ({
    weekStart, discountPct: known.discountPct, bestDiscountPct: known.discountPct,
    finalCents: known.finalCents + (weekStarts.length - 1 - i) * 100, originalCents: known.originalCents,
  }));
  return { points, lowestCents: known.finalCents, lowestWeek: "2026-11-30", sinceWeek: weekStarts[0]! };
}

async function api(request: IncomingMessage, response: ServerResponse, path: string) {
  const route = `${request.method} ${path}`;
  if (route === "GET /api/auth/steam/start") {
    // Un SteamID inconnu crée le compte au retour de Steam : la session s'ouvre sans autre étape.
    response.writeHead(302, { location: "/", ...choose("connecte") });
    return response.end();
  }
  if (route === "POST /api/logout") return send(response, 200, { ok: true }, choose("deconnecte"));
  if (route === "GET /api/public/geo") return send(response, 200, { country: null });
  if (route === "GET /api/public/home") {
    // L'aperçu du visiteur : trois rubriques de la dernière semaine (ou d'une semaine passée), sans rien de personnel.
    const week = new URL(request.url ?? "/", "http://127.0.0.1").searchParams.get("week") ?? "2026-11-30";
    const lists = LISTS[week];
    if (!lists) return refuse(response, 404, "not_found");
    return send(response, 200, { weekStart: week, country: "FR", locale: "fr", countries: ["FR", "US"], leads: {
      discounts: lists.discounts.slice(0, 30), topRated: lists.topRated.slice(0, 30), news: lists.news.slice(0, 20), ending: [] } });
  }
  if (route === "GET /api/public/weeks") return send(response, 200, { country: "FR", locale: "fr", countries: ["FR", "US"], weeks: WEEKS.weeks });
  const publicHistory = request.method === "GET" ? /^\/api\/public\/games\/(\d+)\/history$/.exec(path) : null;
  if (publicHistory) {
    const found = priceHistory(Number(publicHistory[1]));
    return found ? send(response, 200, found) : refuse(response, 404, "not_found");
  }
  if (request.method === "GET" && /^\/api\/public\/games\/\d+\/media$/.test(path)) return send(response, 200, FAKE_MEDIA);
  if (route === "GET /api/public/games") {
    // « Tout » pour le visiteur : le catalogue de la dernière semaine, sans « Recommandé » ni sous-ensemble du compte.
    const query = new URL(request.url ?? "/", "http://127.0.0.1").searchParams;
    if (query.get("sort") === "recommended" || !["all", "news", "ending", "discounts", "topRated"].includes(query.get("category") ?? "all")) {
      return refuse(response, 400, "invalid_request");
    }
    const found = listPage(request, new URL(request.url ?? "/", "http://127.0.0.1").searchParams.get("week") ?? "2026-11-30");
    return found ? send(response, 200, found) : refuse(response, 400, "invalid_request");
  }
  if (route === "GET /api/public/tags") {
    const all = listOf(request, new URL(request.url ?? "/", "http://127.0.0.1").searchParams.get("week") ?? "2026-11-30", "all", "", "", "discount").filter((g) => g.endedAt === null);
    const counted = Object.entries(TAG_IDS).map(([name, id]) => ({ id, name, count: all.filter((g) => g.tags.includes(name)).length }))
      .filter((tag) => tag.count > 0).sort((a, b) => b.count - a.count || a.id - b.id);
    return send(response, 200, { tags: counted } satisfies TagsResponse);
  }
  if (route === "GET /api/push/public-key") return send(response, 200, { publicKey: PUBLIC_KEY });
  if (scenario(request) !== "connecte") return refuse(response, 401, "not_signed_in");

  if (route === "GET /api/me") return send(response, 200, profileOf(request));
  if (route === "GET /api/home") {
    const weeks = { ...WEEKS, minDiscount: minDiscountOf(request) };
    const latest = weeks.weeks[0]?.weekStart;
    return send(response, 200, { profile: profileOf(request), weeks, week: latest ? weekOf(request, latest) : null });
  }
  if (route === "PATCH /api/me") {
    const change = (await body(request)) as Partial<Profile>;
    if (change.notifyHour !== undefined && !(Number.isInteger(change.notifyHour) && change.notifyHour >= 0 && change.notifyHour <= 23)) {
      return refuse(response, 400, "invalid_request");
    }
    const alerts = Object.fromEntries(ALERT_KEYS.filter((k) => change[k] !== undefined).map((k) => [k, change[k]]));
    const cookies = [
      ...(Object.keys(alerts).length > 0
        ? [`alertes=${encodeURIComponent(JSON.stringify({ ...alertsOf(request), ...alerts }))}; Path=/`] : []),
      ...(change.locale ? [`langue=${change.locale}; Path=/`] : []),
      ...(change.minDiscount ? [`remise=${change.minDiscount}; Path=/`] : []),
    ];
    return send(response, 200, profileOf(request, change), cookies.length > 0 ? { "set-cookie": cookies } : {});
  }
  if (route === "GET /api/me/interests") return send(response, 200, { detected: [], pinned: [], dropped: [] });
  if (route === "GET /api/marks") {
    const marks = marksOf(request);
    const of = (kind: string) => Object.entries(marks).filter(([, k]) => k === kind)
      .map(([id]) => ({ appid: Number(id), name: nameOf(Number(id)) ?? "?" }));
    return send(response, 200, { follow: of("f"), hide: of("h") });
  }
  const marked = /^\/api\/games\/(\d+)\/mark$/.exec(path);
  if (marked && (request.method === "PUT" || request.method === "DELETE")) {
    const appid = Number(marked[1]);
    const marks = marksOf(request);
    if (request.method === "DELETE") delete marks[appid];
    else {
      const kind = ((await body(request)) as { mark?: string }).mark;
      if (kind !== "follow" && kind !== "hide") return refuse(response, 400, "invalid_request");
      marks[appid] = kind === "follow" ? "f" : "h";
    }
    response.writeHead(204, marksCookie(marks));
    return response.end();
  }
  if (request.method === "GET" && /^\/api\/games\/\d+\/media$/.test(path)) return send(response, 200, FAKE_MEDIA);
  const history = request.method === "GET" ? /^\/api\/games\/(\d+)\/history$/.exec(path) : null;
  if (history) {
    const found = priceHistory(Number(history[1]));
    return found ? send(response, 200, found) : refuse(response, 404, "not_found");
  }
  if (route === "DELETE /api/me") return send(response, 200, { ok: true }, choose("deconnecte"));
  if (route === "GET /api/weeks") return send(response, 200, { ...WEEKS, minDiscount: minDiscountOf(request) });
  const games = request.method === "GET" ? /^\/api\/weeks\/(\d{4}-\d\d-\d\d)\/games$/.exec(path) : null;
  if (games) {
    const found = listPage(request, games[1]!);
    return found ? send(response, 200, found) : refuse(response, 400, "invalid_request");
  }
  const tags = request.method === "GET" ? /^\/api\/weeks\/(\d{4}-\d\d-\d\d)\/tags$/.exec(path) : null;
  if (tags) {
    const all = listOf(request, tags[1]!, "all", "", "", "recommended").filter((g) => g.endedAt === null);
    const counted = Object.entries(TAG_IDS).map(([name, id]) => ({ id, name, count: all.filter((g) => g.tags.includes(name)).length }))
      .filter((tag) => tag.count > 0).sort((a, b) => b.count - a.count || a.id - b.id);
    return send(response, 200, { tags: counted } satisfies TagsResponse);
  }
  const week = request.method === "GET" ? weekOf(request, path.replace("/api/weeks/", "")) : null;
  if (week) return send(response, 200, week);
  if (route === "PUT /api/session/device") return send(response, 200, { ok: true });
  if (route === "GET /api/sessions") {
    return send(response, 200, { devices: [{ id: 1, name: "Chrome · Linux", current: true, notifications: "on",
      createdAt: "2026-12-01T09:00:00Z", lastSeenAt: "2026-12-03T10:00:00Z" }] } satisfies PushDevicesResponse);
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

/** Les pages qui ont ouvert le flux d'événements ; `POST /__live?type=collected` leur envoie un signal (essais seulement). */
const streams = new Set<ServerResponse>();
function stream(request: IncomingMessage, response: ServerResponse) {
  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  response.write(`event: hello\ndata: ${JSON.stringify({ serverTime: new Date().toISOString() })}\n\n`);
  streams.add(response);
  request.on("close", () => streams.delete(response));
}
function push(url: URL, response: ServerResponse) {
  const type = url.searchParams.get("type") ?? "collected";
  const scope = url.searchParams.get("scope");
  for (const open of streams) open.write(`event: ${type}\ndata: ${JSON.stringify(scope ? { scope } : {})}\n\n`);
  send(response, 200, { sent: streams.size });
}

export async function startFakeServer(port: number): Promise<{ url: string; stop(): Promise<void> }> {
  const server = createServer((request, response) => {
    response.setHeader("content-security-policy", CONTENT_POLICY);
    response.setHeader("x-content-type-options", "nosniff");
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (path === "/api/events") return stream(request, response);
    if (path === "/__live" && request.method === "POST") return push(url, response);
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
