import { cleanup, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { profile } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };

test("le pied de page porte le nom, la mention Valve, l'origine des données et la version, sans lien", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), "GET /api/marks": ok({ follow: [], hide: [] }) });
  renderApp(context, "/parametres");
  await screen.findByRole("heading", { level: 1, name: "Paramètres" });
  const foot = screen.getByRole("contentinfo");
  const text = foot.textContent ?? "";
  expect(text).toContain("Steam Promo Tracker");
  expect(text).toContain("non affilié à Valve");
  expect(text).toContain("© Valve et leurs éditeurs");
  expect(text).toContain(`Version ${version}`);
  expect(text).toContain("DB-IP.com");
  expect(foot.querySelector("img")?.getAttribute("alt")).toBe("");
  expect(within(foot).queryAllByRole("link")).toEqual([]);
});
