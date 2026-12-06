import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { GameMedia } from "../../server/src/api.ts";
import { DEFAULT_SOUND, readSound, resetSoundForTests, saveSound } from "../src/device/player.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";

afterEach(() => { cleanup(); localStorage.clear(); resetSoundForTests(); vi.unstubAllGlobals(); });

describe("réglage du son gardé", () => {
  test("sans réglage : son coupé, volume à fond ; réglage illisible ou hors limites : le même", () => {
    expect(readSound()).toEqual({ volume: 1, muted: true });
    for (const bad of ["pas du json", "3", "-1", "null", '"fort"']) {
      localStorage.setItem("lecteur:volume", bad);
      expect(readSound(), bad).toEqual(DEFAULT_SOUND);
    }
  });

  test("le volume est gardé sur l'appareil ; la coupure ne vaut que pour la page ; sans stockage, rien ne lève", () => {
    saveSound({ volume: 0.7, muted: false });
    expect(readSound()).toEqual({ volume: 0.7, muted: false });
    expect(localStorage.getItem("lecteur:volume")).toBe("0.7");
    expect(localStorage.getItem("lecteur:volume")).not.toContain("muted");
    expect(() => saveSound({ volume: 0.1, muted: true }, null)).not.toThrow();
    expect(readSound(null)).toEqual({ volume: 1, muted: true });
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

  test("la première vidéo démarre sans son, volume à fond", async () => {
    const video = await play();
    expect([video.volume, video.muted]).toEqual([1, true]);
  });

  test("le volume baissé est gardé et appliqué à la vidéo suivante, qui reste sans son tant qu'on ne l'active pas", async () => {
    const first = await play();
    first.volume = 0.1;
    fireEvent(first, new Event("volumechange"));
    expect(localStorage.getItem("lecteur:volume")).toBe("0.1");
    cleanup();
    const second = await play();
    expect([second.volume, second.muted]).toEqual([0.1, true]);
    second.muted = false;
    fireEvent(second, new Event("volumechange"));
    cleanup();
    const third = await play();
    expect([third.volume, third.muted]).toEqual([0.1, false]);
  });
});
