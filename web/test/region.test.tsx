import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { LOCALES } from "../../server/src/locales.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { profile, week, weeks } from "./helpers/data.ts";
import { expired, fail, offline, ok } from "./helpers/fake-api.ts";

afterEach(cleanup);

const DATA = { "GET /api/marks": ok({ follow: [], hide: [] }), "GET /api/weeks": ok(weeks()), "GET /api/weeks/2026-11-30": ok(week()) };
const topbar = () => within(screen.getAllByRole("banner")[0]!);
const calls = (context: ReturnType<typeof appDeps>, route: string) => context.api.calls.filter((c) => c.route === route).map((c) => c.body);

test("connecté : pays et langue sont dans la barre du haut, sur toutes les pages, et plus dans les Paramètres", async () => {
  for (const url of ["/", "/historique", "/parametres"]) {
    renderApp(appDeps({ "GET /api/me": ok(profile()), ...DATA }), url);
    expect(await within((await screen.findAllByRole("banner"))[0]!).findByRole("combobox", { name: "Pays et devise" })).toBeTruthy();
    expect(topbar().getByRole("combobox", { name: "Langue" })).toBeTruthy();
    cleanup();
  }
  renderApp(appDeps({ "GET /api/me": ok(profile()), ...DATA }), "/parametres");
  await screen.findByRole("heading", { level: 1, name: "Paramètres" });
  expect(screen.getAllByRole("combobox", { name: "Langue" })).toHaveLength(1);
  expect(screen.getAllByRole("combobox", { name: "Pays et devise" })).toHaveLength(1);
});

test("changer de langue n'envoie que la langue, change l'écran et relit la semaine", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA, "PATCH /api/me": ok(profile({ locale: "en" })) });
  const { user } = renderApp(context);
  await screen.findByRole("heading", { level: 1, name: /30 novembre 2026/ });
  await user.selectOptions(screen.getByRole("combobox", { name: "Langue" }), "en");
  expect(await screen.findByRole("heading", { level: 1, name: /November 30, 2026/ })).toBeTruthy();
  expect(calls(context, "PATCH /api/me")).toEqual([{ locale: "en" }]);
  expect(context.deps.store.profile()?.locale).toBe("en");
  expect(document.documentElement.lang).toBe("en");
});

test("changer de pays n'envoie que le pays et relit la semaine", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA, "PATCH /api/me": ok(profile({ country: "US" })) });
  const { user } = renderApp(context);
  await screen.findByRole("heading", { level: 1, name: /30 novembre 2026/ });
  const before = calls(context, "GET /api/weeks").length;
  const select = screen.getByRole("combobox", { name: "Pays et devise" }) as HTMLSelectElement;
  expect([...select.options].map((o) => o.textContent)).toContain("Yen (Japon)");
  await user.selectOptions(select, "US");
  await waitFor(() => expect(context.deps.store.profile()?.country).toBe("US"));
  expect(calls(context, "PATCH /api/me")).toEqual([{ country: "US" }]);
  await waitFor(() => expect(calls(context, "GET /api/weeks").length).toBeGreaterThan(before));
});

test("échec : un message, et l'ancienne valeur reste", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA, "PATCH /api/me": fail("internal", 500) });
  const { user } = renderApp(context);
  await screen.findByRole("heading", { level: 1, name: /30 novembre 2026/ });
  const select = screen.getByRole("combobox", { name: "Pays et devise" }) as HTMLSelectElement;
  await user.selectOptions(select, "US");
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(select.value).toBe("FR");
});

test("session expirée pendant le changement : retour à l'aperçu visiteur", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA, "PATCH /api/me": expired });
  const { user } = renderApp(context);
  await screen.findByRole("heading", { level: 1, name: /30 novembre 2026/ });
  await user.selectOptions(screen.getByRole("combobox", { name: "Pays et devise" }), "US");
  expect(await screen.findByText(/session est terminée/)).toBeTruthy();
});

test("hors connexion : les deux sélecteurs sont désactivés", async () => {
  const context = appDeps({ "GET /api/me": offline, ...DATA });
  context.deps.store.saveProfile(profile());
  renderApp(context);
  await screen.findByText("Hors connexion");
  for (const name of ["Langue", "Pays et devise"]) {
    expect((screen.getByRole("combobox", { name }) as HTMLSelectElement).disabled, name).toBe(true);
  }
});

test("sur téléphone : le drapeau de la langue et le signe de la devise, sans changer les noms accessibles", async () => {
  const real = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("max-width: 1099px"), media: query, addEventListener() {}, removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
  try {
    renderApp(appDeps({ "GET /api/me": ok(profile()), ...DATA }));
    const country = await screen.findByRole("combobox", { name: "Pays et devise" }) as HTMLSelectElement;
    expect([...country.options].map((o) => o.textContent).slice(0, 9)).toEqual(["€", "$", "£", "C$", "A$", "CHF", "zł", "R$", "¥"]);
    expect(country.options.length).toBe(39);
    const language = screen.getByRole("combobox", { name: "Langue" }) as HTMLSelectElement;
    expect([...language.options].map((o) => o.textContent)).toEqual(LOCALES.map((l) => l.flag));
  } finally {
    window.matchMedia = real;
  }
});

test("un magasin sans libellé écrit à la main prend la devise et le pays dans la langue de l'interface", async () => {
  const context = appDeps({ "GET /api/me": ok(profile()), ...DATA });
  renderApp(context);
  const country = await screen.findByRole("combobox", { name: "Pays et devise" }) as HTMLSelectElement;
  const labels = [...country.options].map((o) => o.textContent ?? "");
  expect(labels).toHaveLength(39);
  expect(labels.find((l) => /norv/i.test(l))).toMatch(/\(Norv/);
  expect(labels[0]).toBe("Euro (France)");
  expect(labels).toContain("Euro (autres pays de la zone euro)");
});

test("magasin différent du pays détecté : bandeau, « Revenir » change le pays", async () => {
  const context = appDeps({ "GET /api/me": ok(profile({ country: "US", detectedCountry: "FR" })), ...DATA, "PATCH /api/me": ok(profile({ country: "FR", detectedCountry: "FR" })) });
  const { user } = renderApp(context);
  const notice = (await screen.findByText(/ton compte semble être/)).closest("div")!;
  expect(notice.textContent).toContain("ton compte semble être Euro (France)");
  await user.click(within(notice).getByRole("button", { name: "Revenir à Euro (France)" }));
  expect(calls(context, "PATCH /api/me")).toEqual([{ country: "FR" }]);
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
});

test("« Garder » mémorise le couple : le bandeau ne revient pas", async () => {
  const context = appDeps({ "GET /api/me": ok(profile({ country: "US", detectedCountry: "FR" })), ...DATA });
  const { user } = renderApp(context);
  await user.click(await screen.findByRole("button", { name: "Garder" }));
  expect(screen.queryByText(/ton compte semble être/)).toBeNull();
  expect(context.deps.store.keptRegion()).toBe("US:FR");
  cleanup();
  renderApp(context);
  await screen.findByRole("heading", { level: 1, name: /30 novembre 2026/ });
  expect(screen.queryByText(/ton compte semble être/)).toBeNull();
});

test("pas de bandeau sans pays détecté ou quand il correspond", async () => {
  for (const over of [{ country: "US" as const, detectedCountry: null }, { country: "FR" as const, detectedCountry: "FR" as const }]) {
    renderApp(appDeps({ "GET /api/me": ok(profile(over)), ...DATA }));
    await screen.findByRole("heading", { level: 1, name: /30 novembre 2026/ });
    expect(screen.queryByText(/ton compte semble être/)).toBeNull();
    cleanup();
  }
});
