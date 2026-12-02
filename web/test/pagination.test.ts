import { expect, test } from "vitest";
import { pageItems } from "../src/components/Pagination.tsx";

test("les numéros : première, dernière, courante et voisines, « … » entre deux", () => {
  expect(pageItems(1, 3)).toEqual([1, 2, 3]);
  expect(pageItems(1, 10)).toEqual([1, 2, null, 10]);
  expect(pageItems(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
  expect(pageItems(10, 10)).toEqual([1, null, 9, 10]);
  expect(pageItems(3, 5)).toEqual([1, 2, 3, 4, 5]);
});
