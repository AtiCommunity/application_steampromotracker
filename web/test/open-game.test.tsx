import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { LiveSource } from "../src/data/useLive.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { fail, ok } from "./helpers/fake-api.ts";
import { game, profile, week, weeks } from "./helpers/data.ts";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ media: query, matches: true, addEventListener() {}, removeEventListener() {} }));
});

function fakeLive() {
  const listeners = new Map<string, ((e: { data?: string }) => void)[]>();
  const source: LiveSource = {
    addEventListener: (type, fn) => { listeners.set(type, [...(listeners.get(type) ?? []), fn]); },
    close: () => {},
  };
  return { open: () => source, send: (type: string, data: unknown = {}) =>
    act(() => { (listeners.get(type) ?? []).forEach((fn) => fn({ data: JSON.stringify(data) })); }) };
}

const ONE = "GET /api/weeks/2026-11-30/game/10";
async function open(answer: Parameters<typeof appDeps>[0][string]) {
  const live = fakeLive();
  const context = appDeps({
    "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
    "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [game({ appid: 10, finalCents: 499, formattedPrice: "4,99€" })])),
    "GET /api/games/10/media": ok({ trailers: [], screenshots: [] }),
    [ONE]: answer,
  });
  context.deps.live = live.open;
  renderApp(context, "/?jeu=10");
  const panel = await screen.findByRole("dialog");
  const reads = () => context.api.names().filter((r) => r === ONE).length;
  return { live, panel, reads };
}

test("un signal avec un prix inchangé n'affiche rien", async () => {
  const { live, panel, reads } = await open(ok(game({ appid: 10, finalCents: 499, formattedPrice: "4,99€" })));
  await live.send("collected");
  await waitFor(() => expect(reads()).toBe(1));
  expect(within(panel).queryByText(/Le prix a changé/)).toBeNull();
});

test("un prix différent affiche la bande ; la fiche reste ouverte et inchangée jusqu'au clic", async () => {
  const { live, panel } = await open(ok(game({ appid: 10, finalCents: 299, formattedPrice: "2,99€", discountPct: 85 })));
  await live.send("collected");
  expect(await within(panel).findByText("Le prix a changé : 2,99€ (−85 %)")).toBeTruthy();
  expect(within(panel).getByText("4,99€")).toBeTruthy();
  expect(screen.getByRole("dialog")).toBe(panel);
});

test("« Mettre à jour » remplace le prix affiché", async () => {
  const { live, panel } = await open(ok(game({ appid: 10, finalCents: 299, formattedPrice: "2,99€", discountPct: 85 })));
  await live.send("collected");
  const button = await within(panel).findByRole("button", { name: "Mettre à jour" });
  act(() => button.click());
  await waitFor(() => expect(within(panel).getByText("2,99€")).toBeTruthy());
  expect(within(panel).queryByText(/Le prix a changé/)).toBeNull();
});

test("un jeu qui n'est plus listé (404) affiche « Cette promo n'est plus listée »", async () => {
  const { live, panel } = await open(fail("not_found", 404));
  await live.send("collected");
  expect(await within(panel).findByText("Cette promo n'est plus listée")).toBeTruthy();
});

test("un seul signal = une seule requête", async () => {
  const { live, reads, panel } = await open(ok(game({ appid: 10, finalCents: 299, formattedPrice: "2,99€" })));
  await live.send("collected");
  await within(panel).findByText(/Le prix a changé/);
  expect(reads()).toBe(1);
});

test("même prix mais date de fin changée : « La promo a changé », pas « Le prix a changé »", async () => {
  const { live, panel } = await open(ok(game({ appid: 10, finalCents: 499, formattedPrice: "4,99€", endsAt: "2027-01-01T00:00:00.000Z" })));
  await live.send("collected");
  expect(await within(panel).findByText("La promo a changé (date de fin)")).toBeTruthy();
  expect(within(panel).queryByText(/Le prix a changé/)).toBeNull();
});
