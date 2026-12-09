import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { profile } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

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
