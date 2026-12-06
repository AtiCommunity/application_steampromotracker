/** Couvertures fictives du mode démo : une image SVG par jeu, générée à la demande (aucune image de Valve ni d'ailleurs). */
import type { FastifyInstance } from "fastify";
import { readFileSync } from "node:fs";
import { shotSvg } from "./media.ts";
import { DEMO_FIRST_APPID, DEMO_GAME_COUNT, demoGames, unit } from "./data.ts";

const GAMES = demoGames();
const FILE = /^(\d{7})\.svg$/;
const SHOT = /^(\d{7})-(\d{1,2})\.svg$/;
const TRAILER = readFileSync(new URL("./trailer.mp4", import.meta.url));
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function coverSvg(index: number): string {
  const game = GAMES[index]!;
  const hue = Math.floor(unit(index, 7) * 360);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 460 215" width="460" height="215">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="hsl(${hue} 55% 38%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 60% 18%)"/>`
    + `</linearGradient></defs><rect width="460" height="215" fill="url(#g)"/>`
    + `<text x="230" y="105" fill="#fff" font-family="sans-serif" font-size="28" font-weight="700" text-anchor="middle">${escape(game.nameEn)}</text>`
    + `<text x="230" y="140" fill="#fff" fill-opacity=".6" font-family="sans-serif" font-size="16" text-anchor="middle">jeu fictif · ${game.appid}</text></svg>`;
}

export function demoRoutes(app: FastifyInstance): void {
  app.get<{ Params: { file: string } }>("/demo/cover/:file", async (request, reply) => {
    const match = FILE.exec(request.params.file);
    const index = match ? Number(match[1]) - DEMO_FIRST_APPID : -1;
    if (index < 0 || index >= DEMO_GAME_COUNT) return reply.code(404).send({ error: "not_found" });
    return reply.type("image/svg+xml").send(coverSvg(index));
  });

  app.get<{ Params: { file: string } }>("/demo/shot/:file", async (request, reply) => {
    const match = SHOT.exec(request.params.file);
    const appid = match ? Number(match[1]) : 0;
    const n = match ? Number(match[2]) : 0;
    if (appid < DEMO_FIRST_APPID || appid >= DEMO_FIRST_APPID + DEMO_GAME_COUNT || n < 1 || n > 10) return reply.code(404).send({ error: "not_found" });
    return reply.type("image/svg+xml").send(shotSvg(appid, n));
  });

  // Un lecteur vidéo (Safari surtout) demande des morceaux avec « Range » : sans réponse 206, la lecture reste à 0 s.
  app.get("/demo/trailer.mp4", async (request, reply) => {
    reply.header("accept-ranges", "bytes").type("video/mp4");
    const header = request.headers.range;
    if (header === undefined) return reply.send(TRAILER);
    const range = byteRange(header, TRAILER.length);
    if (!range) return reply.code(416).header("content-range", `bytes */${TRAILER.length}`).send();
    return reply.code(206).header("content-range", `bytes ${range.start}-${range.end}/${TRAILER.length}`)
      .send(TRAILER.subarray(range.start, range.end + 1));
  });
}

/** « bytes=a-b », « bytes=a- » ou « bytes=-n » sur un fichier de `size` octets ; `null` : plage impossible. */
export function byteRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (match[1] === "" && match[2] === "")) return null;
  let start: number;
  let end: number;
  if (match[1] === "") {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  return start <= end && start < size ? { start, end } : null;
}
