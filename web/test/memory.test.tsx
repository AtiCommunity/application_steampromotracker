import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(cleanup);

const routes = () => appDeps({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
  "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [game({ appid: 10, name: "Jeu mémorisé" })])),
});

const reads = (context: ReturnType<typeof routes>, route: string) => context.api.names().filter((name) => name === route).length;

test("revenir de l'historique à l'accueil le montre aussitôt, sans rien redemander", async () => {
  const context = routes();
  const { user } = renderApp(context, "/");
  expect((await screen.findAllByText("Jeu mémorisé")).length).toBeGreaterThan(0);
  expect(reads(context, "GET /api/weeks")).toBe(1);

  await user.click(screen.getAllByRole("link", { name: "Historique" })[0]!);
  await screen.findByRole("heading", { name: "Historique" });
  // La liste des semaines vient d'être lue : ni « Chargement… » ni nouvelle demande.
  expect(screen.queryByRole("status")).toBeNull();

  await user.click(screen.getAllByRole("link", { name: "Semaine" })[0]!);
  expect(screen.getAllByText("Jeu mémorisé").length).toBeGreaterThan(0);
  expect(screen.queryByText("Chargement…")).toBeNull();
  expect(reads(context, "GET /api/weeks")).toBe(1);
  expect(reads(context, "GET /api/weeks/2026-11-30")).toBe(1);
});
