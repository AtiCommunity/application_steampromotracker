import { randomBytes } from "node:crypto";
import { expect, test } from "vitest";
import { decryptSecret, encryptSecret, hashToken, randomToken } from "../src/security/secrets.ts";

const key = randomBytes(32);

test("aller-retour ; deux chiffrements diffèrent", () => {
  const a = encryptSecret("SECRET", key, "steam-key:1");
  expect(decryptSecret(a, key, "steam-key:1")).toBe("SECRET");
  expect(a.equals(encryptSecret("SECRET", key, "steam-key:1"))).toBe(false);
  expect(a.includes("SECRET")).toBe(false);
});

test.each([
  ["autre contexte", (b: Buffer) => [b, key, "steam-key:2"] as const],
  ["autre clé", (b: Buffer) => [b, randomBytes(32), "steam-key:1"] as const],
  ["octet modifié", (b: Buffer) => { const c = Buffer.from(b); c[c.length - 1]! ^= 1; return [c, key, "steam-key:1"] as const; }],
  ["donnée tronquée", (b: Buffer) => [b.subarray(0, 20), key, "steam-key:1"] as const],
])("%s : refus sans le texte", (_name, alter) => {
  const args: Parameters<typeof decryptSecret> = [...alter(encryptSecret("SECRET", key, "steam-key:1"))];
  expect(() => decryptSecret(...args)).toThrow("déchiffrement impossible");
});

test("jetons", () => {
  expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(randomToken()).not.toBe(randomToken());
  expect(hashToken("a")).toHaveLength(32);
});
