import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameMedia } from "../../server/src/api.ts";
import { DEFAULT_SOUND, readSound, saveSound } from "../src/device/player.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); localStorage.clear(); vi.unstubAllGlobals(); });

describe("réglage du son gardé", () => {
  test("sans réglage : volume modéré, jamais à fond ; réglage illisible ou hors limites : le même", () => {
    expect(readSound()).toEqual(DEFAULT_SOUND);
    expect(DEFAULT_SOUND.volume).toBeLessThan(0.5);
    for (const bad of ["pas du json", '{"volume":3,"muted":false}', '{"volume":0.5}', "null"]) {
      localStorage.setItem("lecteur:son", bad);
      expect(readSound(), bad).toEqual(DEFAULT_SOUND);
    }
  });

  test("ce qui est gardé est relu ; sans stockage, rien ne lève", () => {
    saveSound({ volume: 0.7, muted: true });
    expect(readSound()).toEqual({ volume: 0.7, muted: true });
    expect(() => saveSound({ volume: 0.1, muted: false }, null)).not.toThrow();
    expect(readSound(null)).toEqual(DEFAULT_SOUND);
  });
});

const media: GameMedia = {
  trailers: [{ name: "Annonce", poster: null, sources: [{ src: "https://video.akamai.steamstatic.com/store_trailers/a.mp4", type: "video/mp4" }] }],
  screenshots: [],
};
const routes = () => appDeps({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
  "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [game({ appid: 10 }), game({ appid: 20 })])),
  "GET /api/games/10/media": ok(media),
});

describe("lecteur", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({ media: query, matches: true, addEventListener() {}, removeEventListener() {} }));
  });

  async function play() {
    renderApp(routes(), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    fireEvent.click(await within(panel).findByRole("button", { name: /Lire le trailer/ }));
    return panel.querySelector("video")!;
  }

  test("la première vidéo démarre au volume modéré par défaut", async () => {
    const video = await play();
    expect([video.volume, video.muted]).toEqual([DEFAULT_SOUND.volume, false]);
  });

  test("le volume choisi est gardé, puis appliqué à la vidéo suivante", async () => {
    const first = await play();
    first.volume = 0.1;
    fireEvent(first, new Event("volumechange"));
    expect(readSound()).toEqual({ volume: 0.1, muted: false });
    first.muted = true;
    fireEvent(first, new Event("volumechange"));
    expect(readSound()).toEqual({ volume: 0.1, muted: true });
    cleanup();
    const second = await play();
    expect([second.volume, second.muted]).toEqual([0.1, true]);
  });
});
