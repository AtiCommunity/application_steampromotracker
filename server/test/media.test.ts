import { expect, test } from "vitest";
import { fetchGameMedia, parseGameMedia } from "../src/steam/media.ts";
import type { JsonGetter } from "../src/steam/http.ts";

// Forme relevée dans des exemples publics de réponses de GetItems (noms de fichiers abrégés).
const item = {
  appid: 10, success: 1,
  trailers: {
    highlights: [
      { trailer_name: "Annonce", trailer_url_format: "steam/apps/${FILENAME}?t=1682715616", screenshot_medium: "10/1/h/9/thumb.jpg",
        trailer_480p: [{ filename: "10/1/h/9/movie480.mp4", type: "video/mp4" }],
        adaptive_trailers: [{ cdn_path: "10/1/h/9/dash_h264.mpd", encoding: "dash_h264" }] },
      { trailer_name: "Courte", trailer_url_format: "steam/apps/${FILENAME}?t=1", microtrailer: [
        { filename: "10/2/h/9/microtrailer.webm", type: "video/webm" }, { filename: "10/2/h/9/microtrailer.mp4", type: "video/mp4" }] },
      { trailer_name: "Flux", trailer_url_format: "steam/apps/${FILENAME}", trailer_480p: [{ filename: "a.m3u8", type: "application/x-mpegURL" }] },
    ],
    other_trailers: [{ trailer_name: "Autre", trailer_url_format: "steam/apps/${FILENAME}", trailer_max: [{ filename: "10/3/max.mp4", type: "video/mp4" }] }],
  },
  screenshots: {
    all_ages_screenshots: [{ filename: "steam/apps/10/ss_1.jpg?t=5", ordinal: 1 }, { filename: "../evil.jpg" }, { filename: 5 }],
    mature_content_screenshots: [{ filename: "steam/apps/10/ss_mature.jpg" }],
  },
};
const BASE = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/";

test("trailers lisibles et captures tout public, sur l'hôte de Steam", () => {
  expect(parseGameMedia(item)).toEqual({
    trailers: [
      { name: "Annonce", type: "video/mp4", src: `${BASE}10/1/h/9/movie480.mp4?t=1682715616`, poster: `${BASE}10/1/h/9/thumb.jpg?t=1682715616` },
      { name: "Courte", type: "video/webm", src: `${BASE}10/2/h/9/microtrailer.webm?t=1`, poster: null },
      { name: "Autre", type: "video/mp4", src: `${BASE}10/3/max.mp4`, poster: null },
    ],
    screenshots: [{ thumb: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10/ss_1.jpg?t=5`,
      full: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10/ss_1.jpg?t=5` }],
  });
});

test.each([null, 3, {}, { trailers: 1, screenshots: [] }])("forme inconnue %j : rien à montrer", (value) => {
  expect(parseGameMedia(value)).toEqual({ trailers: [], screenshots: [] });
});

test("une adresse d'un autre hôte est rejetée", () => {
  const bad = { trailers: { highlights: [{ trailer_url_format: "https://evil.test/${FILENAME}", trailer_480p: [{ filename: "x.mp4", type: "video/mp4" }] }] } };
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
