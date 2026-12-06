/** Médias fictifs du mode démo : captures dessinées par le serveur et un trailer vidéo généré (MP4 H.264, lisible partout) (aucun contenu de Valve ni d'ailleurs). */
import type { GameMedia } from "../api.ts";
import { DEMO_FIRST_APPID, DEMO_GAME_COUNT, demoGames, unit } from "./data.ts";

const GAMES = demoGames();
const index = (appid: number) => appid - DEMO_FIRST_APPID;

/**
 * Plusieurs cas à essayer, d'après le rang du jeu : sans média (1 jeu sur 11), captures seules (1 sur 4),
 * deux trailers (1 sur 3), jusqu'à dix captures (1 sur 5, pour la rangée qui défile), sinon un trailer et quatre captures.
 */
export function demoMedia(appid: number): GameMedia {
  const i = index(appid);
  if (i < 0 || i >= DEMO_GAME_COUNT || i % 11 === 0) return { trailers: [], screenshots: [] };
  const shots = i % 5 === 0 ? 10 : i % 4 === 1 ? 3 : 4;
  const trailers = i % 4 === 1 ? 0 : i % 3 === 0 ? 2 : 1;
  const poster = `/demo/shot/${appid}-1.svg`;
  return {
    trailers: Array.from({ length: trailers }, (_, n) => ({
      name: n === 0 ? "Bande-annonce fictive" : "Aperçu fictif", poster, sources: [
        // Le second trailer commence par un fichier introuvable : le lecteur doit passer tout seul au suivant.
        ...(n === 1 ? [{ src: "/demo/introuvable.mp4", type: "video/mp4" as const }] : []),
        { src: "/demo/trailer.mp4", type: "video/mp4" as const }] })),
    screenshots: Array.from({ length: shots }, (_, n) => {
      const url = `/demo/shot/${appid}-${n + 1}.svg`;
      return { thumb: url, full: url };
    }),
  };
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Une capture fictive 16/9 : le dégradé du jeu, un numéro et un motif propre à chaque capture. */
export function shotSvg(appid: number, n: number): string {
  const i = index(appid);
  const hue = Math.floor(unit(i, 7) * 360);
  const x = Math.floor(unit(i, 100 + n) * 300) + 40;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="hsl(${(hue + n * 23) % 360} 55% 38%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 60% 16%)"/>`
    + `</linearGradient></defs><rect width="480" height="270" fill="url(#g)"/>`
    + `<circle cx="${x}" cy="${90 + (n % 3) * 30}" r="${30 + (n % 4) * 8}" fill="#fff" fill-opacity=".18"/>`
    + `<text x="240" y="135" fill="#fff" font-family="sans-serif" font-size="26" font-weight="700" text-anchor="middle">${escape(GAMES[i]?.nameEn ?? "")}</text>`
    + `<text x="240" y="170" fill="#fff" fill-opacity=".7" font-family="sans-serif" font-size="16" text-anchor="middle">capture fictive ${n}</text></svg>`;
}
