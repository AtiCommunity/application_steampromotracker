import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { PriceHistory } from "../../server/src/api.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { game, profile, week, weeks } from "./helpers/data.ts";
import { fail, offline, ok, type Answer } from "./helpers/fake-api.ts";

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

// --- Courbe de prix dans la fiche ---------------------------------------------------------------------------------

const pricePoint = (weekStart: string, finalCents: number) => ({
  weekStart, discountPct: 50, bestDiscountPct: 50, finalCents, originalCents: 2000,
});
const curve = (over: Partial<PriceHistory> = {}): PriceHistory => ({
  points: [pricePoint("2026-11-09", 799), pricePoint("2026-11-16", 999), pricePoint("2026-11-23", 599), pricePoint("2026-11-30", 699)],
  lowestCents: 499, lowestWeek: "2026-11-30", sinceWeek: "2026-11-09", ...over,
});
const sheetRoutes = (extra: Record<string, Answer>, current = game({ appid: 10 })) => appDeps({
  "GET /api/me": ok(profile()), "GET /api/weeks": ok(weeks()),
  "GET /api/weeks/2026-11-30": ok(week("2026-11-30", [current, game({ appid: 20 })])), ...extra,
});

describe("courbe de prix de la fiche", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({ media: query, matches: true, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => vi.unstubAllGlobals());

  test("le prix actuel est le plus bas : courbe, texte alternatif, badge et date de départ du relevé", async () => {
    const context = sheetRoutes({ "GET /api/games/10/history": ok(curve()) });
    renderApp(context, "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    const chart = await within(panel).findByRole("img");
    expect(chart.getAttribute("aria-label")).toMatch(/de 7,99.* à 6,99.* sur 4 semaines/);
    expect(panel.querySelectorAll("svg").length).toBeGreaterThanOrEqual(1);
    expect(panel.querySelectorAll(".chart-dot").length).toBe(4);
    expect(within(panel).getByText("Plus bas relevé")).toBeTruthy();
    expect(panel.textContent).toContain("relevé depuis le 9 novembre 2026");
    expect(panel.textContent).not.toMatch(/historique de Steam/i);
    expect(context.api.names()).toContain("GET /api/games/10/history");
  });

  test("axes : prix extrêmes et dates de début et de fin", async () => {
    renderApp(sheetRoutes({ "GET /api/games/10/history": ok(curve()) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    const svg = (await within(panel).findByRole("img")) as unknown as SVGElement;
    const labels = Array.from(svg.querySelectorAll("text")).map((n) => n.textContent ?? "");
    expect(labels.some((l) => /5,99/.test(l))).toBe(true);
    expect(labels.some((l) => /9,99/.test(l))).toBe(true);
    expect(labels.some((l) => /9 nov/.test(l))).toBe(true);
    expect(labels.some((l) => /30 nov/.test(l))).toBe(true);
  });

  test("clavier : les flèches parcourent les semaines et l'infobulle donne date, prix et remise", async () => {
    renderApp(sheetRoutes({ "GET /api/games/10/history": ok(curve()) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    await within(panel).findByRole("img");
    const plot = panel.querySelector(".chart-plot") as HTMLElement;
    expect(plot.getAttribute("tabindex")).toBe("0");
    expect(within(panel).queryByRole("status")?.textContent ?? "").toBe("");
    fireEvent.keyDown(plot, { key: "End" });
    const tip = within(panel).getByRole("status");
    expect(tip.textContent).toContain("30 novembre 2026");
    expect(tip.textContent).toContain("6,99");
    expect(tip.textContent).toContain("-50");
    expect(tip.textContent).toContain("20,00");
    fireEvent.keyDown(plot, { key: "ArrowLeft" });
    expect(within(panel).getByRole("status").textContent).toContain("23 novembre 2026");
    fireEvent.keyDown(plot, { key: "Home" });
    expect(within(panel).getByRole("status").textContent).toContain("9 novembre 2026");
    fireEvent.keyDown(plot, { key: "Escape" });
    expect(within(panel).getByRole("status").textContent).toBe("");
  });

  test("toucher : le point le plus proche s'affiche", async () => {
    renderApp(sheetRoutes({ "GET /api/games/10/history": ok(curve()) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    const svg = (await within(panel).findByRole("img")) as unknown as SVGElement;
    svg.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 110, right: 300, bottom: 110, x: 0, y: 0, toJSON() {} });
    fireEvent.pointerDown(svg, { clientX: 295, clientY: 50 });
    expect(within(panel).getByRole("status").textContent).toContain("30 novembre 2026");
    fireEvent.pointerDown(svg, { clientX: 60, clientY: 50 });
    expect(within(panel).getByRole("status").textContent).toContain("9 novembre 2026");
  });

  test("le prix actuel n'est pas le plus bas : pas de badge, la courbe reste", async () => {
    renderApp(sheetRoutes({ "GET /api/games/10/history": ok(curve({ lowestCents: 299 })) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    await within(panel).findByRole("img");
    expect(within(panel).queryByText("Plus bas relevé")).toBeNull();
  });

  test("courbe plate : pas de badge « Plus bas relevé »", async () => {
    renderApp(sheetRoutes({ "GET /api/games/10/history": ok(curve({
      points: [pricePoint("2026-11-23", 499), pricePoint("2026-11-30", 499)], lowestCents: 499 })) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    await within(panel).findByRole("img");
    expect(within(panel).queryByText("Plus bas relevé")).toBeNull();
  });

  test("une seule semaine : pas de courbe, seulement la mention", async () => {
    renderApp(sheetRoutes({ "GET /api/games/10/history": ok(curve({
      points: [pricePoint("2026-11-30", 499)], sinceWeek: "2026-11-30" })) }), "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    await waitFor(() => expect(panel.textContent).toContain("relevé depuis le 30 novembre 2026"));
    expect(panel.querySelector("svg")).toBeNull();
    expect(within(panel).queryByText("Plus bas relevé")).toBeNull();
  });

  test("erreur réseau : la fiche reste lisible, sans courbe ni message bloquant", async () => {
    const context = sheetRoutes({ "GET /api/games/10/history": fail("unreachable", 502) });
    renderApp(context, "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    await waitFor(() => expect(context.api.names()).toContain("GET /api/games/10/history"));
    expect(within(panel).getByRole("heading", { name: "Jeu 10" })).toBeTruthy();
    expect(panel.textContent).toContain("4,99€");
    expect(panel.querySelector("svg")).toBeNull();
    expect(within(panel).queryByRole("img")).toBeNull();
  });

  test("hors connexion : aucun appel d'historique", async () => {
    const context = appDeps({ "GET /api/me": offline, "GET /api/weeks": offline, "GET /api/weeks/2026-11-30": offline });
    context.deps.store.saveProfile(profile());
    context.deps.store.saveWeeks(weeks(), "2026-12-01T04:00:00.000Z");
    context.deps.store.saveWeek(week("2026-11-30", [game({ appid: 10 })]), "2026-12-01T04:00:00.000Z");
    renderApp(context, "/?jeu=10");
    const panel = await screen.findByRole("complementary");
    expect(within(panel).getByRole("heading", { name: "Jeu 10" })).toBeTruthy();
    expect(context.api.names().filter((n) => n.includes("/history"))).toEqual([]);
    expect(panel.querySelector("svg")).toBeNull();
  });
});
