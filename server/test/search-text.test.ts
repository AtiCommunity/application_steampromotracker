import { expect, test } from "vitest";
import { plain } from "../src/selection/search-text.ts";

test.each([["Épée d'Éden", "epee d'eden"], ["ÇA", "ca"], ["Zoë", "zoe"], ["  Deux  ", "  deux  "], ["", ""]])(
  "plain(%j) = %j", (input, expected) => { expect(plain(input)).toBe(expected); });

test("plain est stable : la rejouer ne change rien", () => {
  expect(plain(plain("Œuvre À Élan"))).toBe(plain("Œuvre À Élan"));
});
