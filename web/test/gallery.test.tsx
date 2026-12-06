import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import type { GameMedia } from "../../server/src/api.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { fail, ok, type Answer } from "./helpers/fake-api.ts";

afterEach(cleanup);
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ media: query, matches: true, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

const V = "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/";
const I = "https://shared.akamai.steamstatic.com/store_item_assets/";
const media = (over: Partial<GameMedia> = {}): GameMedia => ({
  trailers: [{ name: "Annonce", poster: `${V}p.jpg`, src: `${V}a.mp4`, type: "video/mp4" }],
  screenshots: [{ thumb: `${I}1.jpg`, full: `${I}1.jpg` }, { thumb: `${I}2.jpg`, full: `${I}2.jpg` }],
  ...over,
});
const routes = (extra: Record<string, Answer>) => appDeps({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
  "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [game({ appid: 10 }), game({ appid: 20 })])), ...extra,
});

describe("galerie de la fiche", () => {
  test("trailer en premier : rien ne se charge avant le clic, puis la vidéo se lit", async () => {
    renderApp(routes({ "GET /api/games/10/media": ok(media()) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    const play = await within(panel).findByRole("button", { name: /Lire le trailer Annonce/ });
    expect(panel.querySelector("video")).toBeNull();
    fireEvent.click(play);
    expect(panel.querySelector("video")!.getAttribute("src")).toBe(`${V}a.mp4`);
    expect(within(panel).getByText(/1 sur 3 · Annonce/)).toBeTruthy();
  });

  test("une vidéo illisible affiche un message au lieu de rester figée", async () => {
    renderApp(routes({ "GET /api/games/10/media": ok(media()) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    fireEvent.click(await within(panel).findByRole("button", { name: /Lire le trailer/ }));
    expect(within(panel).queryByRole("alert")).toBeNull();
    fireEvent.error(panel.querySelector("video")!);
    expect(within(panel).getByRole("alert").textContent).toBe("Cette vidéo ne peut pas être lue ici.");
    fireEvent.click(within(panel).getByRole("button", { name: "Avancer dans la galerie" }));
    expect(within(panel).queryByRole("alert")).toBeNull();
  });

  test("flèches et miniatures changent de média, et la vidéo s'arrête", async () => {
    renderApp(routes({ "GET /api/games/10/media": ok(media()) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    fireEvent.click(await within(panel).findByRole("button", { name: /Lire le trailer/ }));
    fireEvent.click(within(panel).getByRole("button", { name: "Avancer dans la galerie" }));
    expect(panel.querySelector("video")).toBeNull();
    expect(within(panel).getByText(/2 sur 3 · Capture d'écran 1/)).toBeTruthy();
    fireEvent.keyDown(within(panel).getByRole("region", { name: /Images et vidéos/ }), { key: "ArrowLeft" });
    expect(within(panel).getByText(/1 sur 3/)).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Capture d'écran 2" }));
    expect(within(panel).getByText(/3 sur 3/)).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Avancer dans la galerie" }));
    expect(within(panel).getByText(/1 sur 3/)).toBeTruthy();
  });

  test("sans média ou en erreur : l'image du jeu seule, sans galerie", async () => {
    renderApp(routes({ "GET /api/games/10/media": ok(media({ trailers: [], screenshots: [] })) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    await waitFor(() => expect(within(panel).getByText("Voir sur Steam")).toBeTruthy());
    expect(within(panel).queryByRole("region", { name: /Images et vidéos/ })).toBeNull();
    cleanup();
    renderApp(routes({ "GET /api/games/10/media": fail("unreachable", 502) }), "/?jeu=10");
    const again = await screen.findByRole("complementary");
    expect(within(again).queryByRole("region", { name: /Images et vidéos/ })).toBeNull();
  });

  test("la rangée de miniatures défile pour suivre le média actif", async () => {
    const scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo as never;
    onTestFinished(() => { delete (Element.prototype as { scrollTo?: unknown }).scrollTo; });
    renderApp(routes({ "GET /api/games/10/media": ok(media()) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    scrollTo.mockClear();
    fireEvent.click(await within(panel).findByRole("button", { name: "Avancer dans la galerie" }));
    await waitFor(() => expect(scrollTo).toHaveBeenCalled());
    expect(scrollTo.mock.calls.at(-1)![0]).toMatchObject({ left: expect.any(Number) });
  });
});
