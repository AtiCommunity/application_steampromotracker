import { expect, test } from "vitest";
import { ConfigError, loadConfig } from "../src/config.ts";

const ENV = {
  BASE_URL: "https://soldes.exemple.test",
  DATABASE_URL: "postgres://u@db/x",
  STEAM_SERVER_KEY: "FAKESERVERKEY",
  ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
  VAPID_PUBLIC_KEY: "B".repeat(87),
  VAPID_PRIVATE_KEY: "c".repeat(43),
};

test("configuration complète acceptée, espaces retirés", () => {
  const config = loadConfig({ ...ENV, STEAM_SERVER_KEY: " FAKESERVERKEY\r\n" });
  expect([config.port, config.encryptionKey.length, config.steamServerKey, config.vapid.subject])
    .toEqual([3000, 32, "FAKESERVERKEY", "https://soldes.exemple.test"]);
});

test.each(Object.keys(ENV))("variable %s absente : nommée", (name) => {
  expect(() => loadConfig({ ...ENV, [name]: "  " })).toThrow(ConfigError);
  expect(() => loadConfig({ ...ENV, [name]: undefined })).toThrow(name);
});

test.each([
  ["ENCRYPTION_KEY", "SECRETcourt"],
  ["ENCRYPTION_KEY", `SECRET${"A".repeat(37)}!=`],
  ["VAPID_PRIVATE_KEY", "SECRET avec espace"],
  ["DATABASE_URL", "SECRET"],
  ["BASE_URL", "SECRET"],
  ["BASE_URL", "https://exemple.test/SECRET"],
  ["BASE_URL", "https://SECRET:x@exemple.test"],
  ["PORT", "SECRET"],
])("%s mal copiée : refus sans afficher la valeur", (name, value) => {
  let message = "";
  try { loadConfig({ ...ENV, [name]: value }); } catch (error) { message = (error as Error).message; }
  expect(message).toContain(name);
  expect(message).not.toContain("SECRET");
});

test("http refusé hors de la machine locale", () => {
  expect(() => loadConfig({ ...ENV, BASE_URL: "http://exemple.test" })).toThrow("BASE_URL");
  expect(loadConfig({ ...ENV, BASE_URL: "http://localhost:3000" }).baseUrl.origin).toBe("http://localhost:3000");
});
