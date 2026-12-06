import { expect, test } from "vitest";
import { fetchGameMedia, parseGameMedia } from "../src/steam/media.ts";
import type { JsonGetter } from "../src/steam/http.ts";

// Réponse INVENTÉE d'après la forme supposée (aucune capture réelle).
const item = {
  appid: 10, success: 1,
  trailers: { highlights: [
    { trailer_name: "Annonce", trailer_url_format: "steam/apps/10/${FILENAME}", screenshot_medium: "thumb.jpg",
      trailer_480p: [{ filename: "movie480.mp4", type: "video/mp4" }] },
    { trailer_name: "Flux", trailer_url_format: "steam/apps/10/${FILENAME}", trailer_480p: [{ filename: "a.m3u8", type: "application/x-mpegURL" }] },
  ] },
  screenshots: {
    all_ages_screenshots: [{ filename: "steam/apps/10/ss_1.jpg" }, { filename: "../evil.jpg" }, { filename: 5 }],
    mature_content_screenshots: [{ filename: "steam/apps/10/ss_mature.jpg" }],
  },
};

test("trailers lisibles et captures tout public, sur les hôtes de Steam", () => {
  expect(parseGameMedia(item)).toEqual({
    trailers: [{ name: "Annonce", type: "video/mp4",
      src: "https://video.akamai.steamstatic.com/store_trailers/steam/apps/10/movie480.mp4",
      poster: "https://video.akamai.steamstatic.com/store_trailers/steam/apps/10/thumb.jpg" }],
    screenshots: [{ thumb: "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10/ss_1.jpg",
      full: "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/10/ss_1.jpg" }],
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
