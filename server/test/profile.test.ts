import { expect, test } from "vitest";
import { SteamKeyRejected, SteamUnavailable } from "../src/steam/errors.ts";
import { fetchPersonaName } from "../src/steam/profile.ts";

const answering = (body: Record<string, unknown>) => ({ getJson: async () => body });
const failing = (error: Error) => ({ getJson: async (): Promise<never> => { throw error; } });

test("nom de profil", async () => {
  expect(await fetchPersonaName(answering({ response: { players: [{ personaname: "Nom" }] } }), "k", "1")).toBe("Nom");
});

test.each([{}, { response: { players: [] } }, { response: { players: [{ personaname: 3 }] } }])(
  "forme inattendue : null (%j)", async (body) => {
    expect(await fetchPersonaName(answering(body), "k", "1")).toBeNull();
  });

test("panne : null ; clé refusée : relancée", async () => {
  expect(await fetchPersonaName(failing(new SteamUnavailable("x")), "k", "1")).toBeNull();
  await expect(fetchPersonaName(failing(new SteamKeyRejected("x")), "k", "1")).rejects.toBeInstanceOf(SteamKeyRejected);
});
