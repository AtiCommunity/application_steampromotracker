import { cleanup, screen, waitFor } from "@testing-library/react";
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
  // La liste des semaines vient d'être lue : ni squelette ni nouvelle demande.
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());

  await user.click(screen.getAllByRole("link", { name: "Accueil" })[0]!);
  expect(screen.getAllByText("Jeu mémorisé").length).toBeGreaterThan(0);
  expect(screen.queryByText("Chargement…")).toBeNull();
  expect(reads(context, "GET /api/weeks")).toBe(1);
  expect(reads(context, "GET /api/weeks/2026-11-30")).toBe(1);
});

test("la mémoire ne garde que les 12 dernières semaines lues", async () => {
  const { rememberWeek, rememberedWeek, forgetMemory } = await import("../src/data/memory.ts");
  forgetMemory();
  const starts = Array.from({ length: 14 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}-01`);
  for (const start of starts) rememberWeek("moi", week(start, []), 0);
  expect(rememberedWeek("moi", starts[0]!)).toBeNull();
  expect(rememberedWeek("moi", starts[1]!)).toBeNull();
  expect(rememberedWeek("moi", starts[2]!)).not.toBeNull();
  expect(rememberedWeek("moi", starts[13]!)).not.toBeNull();
});
