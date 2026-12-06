import { expect, test } from "vitest";
import { fetchGameMedia, parseGameMedia } from "../src/steam/media.ts";
import type { JsonGetter } from "../src/steam/http.ts";

// Forme relevée dans des exemples publics de réponses de GetItems et de la boutique (noms de fichiers abrégés).
const item = {
  appid: 10, success: 1,
  trailers: {
    highlights: [
      { trailer_name: "Annonce", trailer_url_format: "steam/apps/${FILENAME}?t=1682715616", screenshot_medium: "5787/movie.293x165.jpg",
        microtrailer: [{ filename: "10/1/h/9/microtrailer.webm", type: "video/webm" }, { filename: "10/1/h/9/microtrailer.mp4", type: "video/mp4" }],
        adaptive_trailers: [{ cdn_path: "10/1/h/9/dash_av1.mpd", encoding: "dash_av1" }, { cdn_path: "10/1/h/9/dash_h264.mpd", encoding: "dash_h264" }] },
      { trailer_name: "Fichier", trailer_url_format: "steam/apps/${FILENAME}?t=1", trailer_480p: [{ filename: "10/2/h/9/movie480.mp4", type: "video/mp4" }] },
      { trailer_name: "Vide", trailer_url_format: "steam/apps/${FILENAME}", trailer_480p: [{ filename: "a.mpd", type: "application/dash+xml" }] },
    ],
    other_trailers: [{ trailer_name: "Autre", trailer_url_format: "steam/apps/${FILENAME}", trailer_max: [{ filename: "10/3/max.mp4", type: "video/mp4" }] }],
  },
  screenshots: {
    all_ages_screenshots: [{ filename: "steam/apps/10/ss_1.jpg?t=5", ordinal: 1 }, { filename: "../evil.jpg" }, { filename: 5 }],
    mature_content_screenshots: [{ filename: "steam/apps/10/ss_mature.jpg" }],
  },
};
const VIDEO = "https://video.akamai.steamstatic.com/store_trailers/";
const IMAGE = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/";

test("trailers : fichiers, flux HLS déduit du dossier, micro-vidéo en dernier ; captures tout public", () => {
  expect(parseGameMedia(item)).toEqual({
    trailers: [
      { name: "Annonce", poster: `${IMAGE}5787/movie.293x165.jpg?t=1682715616`, sources: [
        { src: `${VIDEO}10/1/h/9/hls_264_master.m3u8?t=1682715616`, type: "application/vnd.apple.mpegurl" },
        { src: `${VIDEO}10/1/h/9/microtrailer.webm?t=1682715616`, type: "video/webm" },
        { src: `${VIDEO}10/1/h/9/microtrailer.mp4?t=1682715616`, type: "video/mp4" }] },
      { name: "Fichier", poster: null, sources: [{ src: `${VIDEO}10/2/h/9/movie480.mp4?t=1`, type: "video/mp4" }] },
      { name: "Autre", poster: null, sources: [{ src: `${VIDEO}10/3/max.mp4`, type: "video/mp4" }] },
    ],
    screenshots: [{ thumb: `${IMAGE}10/ss_1.jpg?t=5`, full: `${IMAGE}10/ss_1.jpg?t=5` }],
  });
});

test.each([null, 3, {}, { trailers: 1, screenshots: [] }])("forme inconnue %j : rien à montrer", (value) => {
  expect(parseGameMedia(value)).toEqual({ trailers: [], screenshots: [] });
});

test("une adresse d'un autre hôte est rejetée", () => {
  const bad = { trailers: { highlights: [{ trailer_url_format: "https://evil.test/${FILENAME}", trailer_480p: [{ filename: "https://evil.test/x.mp4", type: "video/mp4" }] }] } };
  expect(parseGameMedia(bad).trailers).toEqual([]);
});

test("fetchGameMedia demande captures et trailers seulement", async () => {
  let params: Record<string, string> = {};
  const http: JsonGetter = { async getJson(_u, p) { params = p; return { response: { store_items: [item] } }; } };
  expect((await fetchGameMedia(http, "k", 10))!.screenshots).toHaveLength(1);
  expect(JSON.parse(params.input_json!).data_request).toEqual({ include_screenshots: true, include_trailers: true });
  const none: JsonGetter = { getJson: async () => ({ response: { store_items: [] } }) };
  expect(await fetchGameMedia(none, "k", 10)).toBeNull();
});
