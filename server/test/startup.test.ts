import { expect, test } from "vitest";
import { ConfigError } from "../src/config.ts";
import { describeError } from "../src/describe-error.ts";
import { SteamError } from "../src/steam/errors.ts";

const withCode = (code: string) => Object.assign(new Error("postgres://soldes:SECRET@db"), { code });

test.each(["28P01", "ECONNREFUSED", "ENOTFOUND"])("le code %s est affiché, jamais le message", (code) => {
  expect(describeError(withCode(code))).toBe(`Error ${code}`);
});

test("messages du projet affichés ; autres codes et valeurs tus", () => {
  expect(describeError(new ConfigError("variable X"))).toBe("variable X");
  expect(describeError(new SteamError("NODE_DEBUG"))).toBe("NODE_DEBUG");
  expect(describeError(withCode("SECRET valeur"))).toBe("Error");
  expect(describeError("SECRET")).toBe("erreur inconnue");
});
