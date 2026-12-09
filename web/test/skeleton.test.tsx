import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { profile } from "./helpers/data.ts";
import { hold, ok } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

test("au premier chargement, la barre et le pied de page sont là avec des squelettes, puis l'écran les remplace", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), "GET /api/marks": ok({ follow: [], hide: [] }) });
  renderApp(context, "/parametres");
  // Avant la réponse du serveur : coquille et squelette, pas d'écran bleu.
  expect(screen.getByRole("banner")).toBeTruthy();
  expect(screen.getByRole("contentinfo")).toBeTruthy();
  expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
  expect(document.querySelectorAll(".skel").length).toBeGreaterThan(0);
  await screen.findByRole("heading", { level: 1, name: "Paramètres" });
  expect(document.querySelectorAll(".skel").length).toBe(0);
});

test.each([
  ["/parametres", ".settings", ".home"],
  ["/historique", ".timeline", ".home"],
  ["/semaines/2026-11-23?categorie=tout", ".filters-main", ".home"],
  ["/?categorie=tout", ".filters-main", ".home"],
  ["/", ".home", ".filters-main"],
])("au rechargement sur %s, le squelette est celui de la page, pas celui de l'accueil", async (path, wanted, unwanted) => {
  const context = appDeps({ "GET /api/me": ok(profile()), "GET /api/marks": ok({ follow: [], hide: [] }) });
  const gate = hold(context.deps.api, "GET /api/me");
  context.deps.api = gate.api;
  renderApp(context, path);
  expect(document.querySelector(`[aria-busy] ${wanted}`)).toBeTruthy();
  expect(document.querySelector(`[aria-busy] ${unwanted}`)).toBeNull();
  // Pas encore de session confirmée : la barre n'offre pas « Paramètres » (elle n'apparaît qu'une fois connecté).
  expect(screen.queryByRole("link", { name: "Paramètres" })).toBeNull();
  gate.release();
});
