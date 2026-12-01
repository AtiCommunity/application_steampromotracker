import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { profile, weeks } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(cleanup);

test("une ligne par semaine, avec son nombre de jeux et son lien", async () => {
  renderApp(appDeps({ "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks({
    weeks: [{ weekStart: "2026-11-30", count: 50 }, { weekStart: "2026-11-23", count: 1 }],
  })) }), "/historique");
  const link = await screen.findByRole("link", { name: /Semaine du 30 novembre 2026/ });
  expect(link.getAttribute("href")).toBe("/semaines/2026-11-30");
  expect(link.textContent).toContain("Jeux : 50");
  expect(screen.getByRole("link", { name: /23 novembre/ }).textContent).toContain("Jeux : 1");
});

test("aucune semaine : message", async () => {
  renderApp(appDeps({ "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks({ weeks: [] })) }), "/historique");
  expect(await screen.findByText(/L'historique commencera avec la première liste/)).toBeTruthy();
});
