import { expect, test } from "vitest";
import { createPool } from "../src/db/pool.ts";

test("le pool a une taille maximale explicite, réglable", async () => {
  const a = createPool("postgres://x@127.0.0.1:1/x");
  const b = createPool("postgres://x@127.0.0.1:1/x", undefined, 25);
  expect((a.options as { max: number }).max).toBe(20);
  expect((b.options as { max: number }).max).toBe(25);
  await Promise.all([a.end(), b.end()]);
});
