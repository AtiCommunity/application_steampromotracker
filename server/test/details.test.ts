import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { fetchGameInfo, parseGameInfo } from "../src/steam/details.ts";
import { SteamFormatError } from "../src/steam/errors.ts";
import type { JsonGetter } from "../src/steam/http.ts";

const real: any[] = JSON.parse(
  readFileSync(new URL("fixtures/real/items_FR.json", import.meta.url), "utf8")).response.store_items;
const base = real[0];
const IMAGES = "https://shared.akamai.steamstatic.com/store_item_assets/";

test("capture réelle : cinq jeux avec étiquettes, avis et image", () => {
  const infos = real.slice(0, 5).map((i) => parseGameInfo(i)!);
  for (const info of infos) {
    expect(info.isGame).toBe(true);
    expect(info.tagIds.length).toBeGreaterThan(0);
    expect(info.imageUrl).toMatch(/^https:\/\//);
  }
  expect([infos[0]!.reviewPercent, infos[0]!.reviewCount]).toEqual([99, 10429]);
  expect(infos[0]!.imageUrl).toBe(`${IMAGES}steam/apps/1307580/header.jpg?t=1791210023`);
});

test("une extension n'est pas un jeu, et son image garde son dossier", () => {
  const dlc = parseGameInfo(real[5])!;
  expect([dlc.appid, dlc.isGame]).toEqual([4520360, false]);
  expect(dlc.imageUrl).toBe(
    `${IMAGES}steam/apps/4520360/da0a30ab552b49f79a4a7d072f457460effded19/header.jpg?t=1784323031`);
});

test("sans avis", () => {
  const info = parseGameInfo({ ...base, reviews: undefined })!;
  expect([info.reviewPercent, info.reviewCount]).toEqual([null, 0]);
});

test.each([undefined, { asset_url_format: "steam/apps/1/${FILENAME}" }, { header: "header.jpg" },
  { asset_url_format: "sans-emplacement", header: "header.jpg" }])("sans image exploitable %j", (assets) => {
  expect(parseGameInfo({ ...base, assets })!.imageUrl).toBeNull();
});

test.each([null, {}, { appid: 1 }, { ...base, success: 2 }])("article illisible %#", (item) => {
  expect(parseGameInfo(item)).toBeNull();
});

describe("fetchGameInfo", () => {
  function server(missing: number[] = []) {
    const calls: number[][] = [];
    const http: JsonGetter = { async getJson(_url, params) {
      const asked: number[] = JSON.parse(params.input_json!).ids.map((i: { appid: number }) => i.appid);
      calls.push(asked);
      return { response: { store_items: asked.filter((id) => !missing.includes(id))
        .map((appid) => ({ ...base, appid })) } };
    } };
    return { http, calls };
  }

  test("lots de 100", async () => {
    const { http, calls } = server();
    const infos = await fetchGameInfo(http, "k", Array.from({ length: 250 }, (_, i) => i + 1));
    expect(calls.map((c) => c.length)).toEqual([100, 100, 50]);
    expect(infos.size).toBe(250);
  });

  test("doublons demandés une seule fois", async () => {
    const { http, calls } = server();
    await fetchGameInfo(http, "k", [1, 1, 2]);
    expect(calls).toEqual([[1, 2]]);
  });

  test("entrée vide : aucun appel", async () => {
    const { http, calls } = server();
    expect((await fetchGameInfo(http, "k", [])).size).toBe(0);
    expect(calls).toHaveLength(0);
  });

  test("article absent de la réponse", async () => {
    const infos = await fetchGameInfo(server([2]).http, "k", [1, 2, 3]);
    expect([...infos.keys()]).toEqual([1, 3]);
  });

  test.each([{}, { response: {} }, { response: { store_items: "x" } }])("format inconnu %j", async (body) => {
    await expect(fetchGameInfo({ getJson: async () => body }, "k", [1])).rejects.toBeInstanceOf(SteamFormatError);
  });
});
