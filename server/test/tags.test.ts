import { expect, test } from "vitest";
import { SteamFormatError } from "../src/steam/errors.ts";
import { fetchTagNames } from "../src/steam/tags.ts";

const reply = (tags: unknown) => ({ async getJson() { return { response: { tags } }; } });

test("les noms d'étiquettes sont lus dans la langue demandée, les entrées illisibles ignorées", async () => {
  const calls: Record<string, string>[] = [];
  const http = { async getJson(_url: string, params: Record<string, string>) {
    calls.push(params);
    return { response: { tags: [{ tagid: 19, name: "Action" }, { tagid: "x", name: "?" }, { tagid: 21, name: 5 }, { tagid: 492, name: "Indépendant" }] } };
  } };
  const names = await fetchTagNames(http, "cle", "french");
  expect([...names]).toEqual([[19, "Action"], [492, "Indépendant"]]);
  expect(calls[0]!.language).toBe("french");
});

test.each([[[]], [undefined], ["x"]])("une liste vide ou illisible (%j) est une erreur de format", async (tags) => {
  await expect(fetchTagNames(reply(tags), "cle", "french")).rejects.toBeInstanceOf(SteamFormatError);
});
