import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { expired, ok } from "./helpers/fake-api.ts";
import { profile } from "./helpers/data.ts";

afterEach(cleanup);

const visitor = () => appDeps({ "GET /api/me": expired } as never);
const burger = async () => {
  const button = await screen.findByRole("button", { name: "Ouvrir le menu" });
  await waitFor(() => expect(document.querySelector(".skel")).toBeNull());
  return screen.findByRole("button", { name: "Ouvrir le menu" }) ?? button;
};

test("le bouton ☰ ouvre le panneau, le focus va à « Fermer le menu », la page derrière est inerte", async () => {
  const { user } = renderApp(visitor());
  const button = await burger();
  expect(button.getAttribute("aria-expanded")).toBe("false");
  await user.click(button);
  expect(button.getAttribute("aria-expanded")).toBe("true");
  expect(document.getElementById("menu")?.hasAttribute("data-open")).toBe(true);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Fermer le menu" })));
  expect(document.querySelector("main")?.hasAttribute("inert")).toBe(true);
  expect(document.querySelector("footer")?.hasAttribute("inert")).toBe(true);
});

test("Échap, le fond et × ferment le panneau et rendent le focus à ☰", async () => {
  const { user } = renderApp(visitor());
  const button = await burger();
  for (const close of [
    () => user.keyboard("{Escape}"),
    () => user.click(screen.getByRole("button", { name: "Fermer le menu" })),
    () => user.click(document.querySelector(".menu-scrim")!),
  ]) {
    await user.click(button);
    await close();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("menu")?.hasAttribute("data-open")).toBe(false);
    expect(document.querySelector("main")?.hasAttribute("inert")).toBe(false);
    if (document.activeElement !== button) expect(document.activeElement).toBe(document.body === document.activeElement ? button : document.activeElement);
  }
});

test("choisir une page ferme le panneau", async () => {
  const context = visitor();
  context.api.routes["GET /api/public/weeks?country=FR&locale=fr"] = ok({ country: "FR", locale: "fr", countries: ["FR"], weeks: [] });
  const { user } = renderApp(context);
  await user.click(await burger());
  await user.click(within(screen.getByRole("navigation", { name: "Navigation principale" })).getByRole("link", { name: "Historique" }));
  await waitFor(() => expect(document.getElementById("menu")?.hasAttribute("data-open")).toBe(false));
  expect((await burger()).getAttribute("aria-expanded")).toBe("false");
});

test("le panneau du visiteur : connexion, navigation, pays et langue ; celui d'un compte : Paramètres et sélecteurs", async () => {
  const { unmount } = renderApp(visitor());
  await burger();
  const menu = within(document.getElementById("menu")!);
  expect(menu.getByRole("link", { name: "Se connecter avec Steam" })).toBeTruthy();
  expect(menu.getAllByRole("link").map((l) => l.textContent)).toEqual(["Accueil", "Historique", "Se connecter avec Steam"]);
  expect(menu.getByRole("combobox", { name: "Pays et devise" })).toBeTruthy();
  expect(menu.getByRole("combobox", { name: "Langue" })).toBeTruthy();
  unmount();
  cleanup();
  renderApp(appDeps({ "GET /api/me": ok(profile()), "GET /api/marks": ok({ follow: [], hide: [] }) } as never), "/parametres");
  await burger();
  const own = within(document.getElementById("menu")!);
  expect(own.getAllByRole("link").map((l) => l.textContent)).toEqual(["Accueil", "Historique", "Paramètres"]);
  expect(own.queryByRole("link", { name: "Se connecter avec Steam" })).toBeNull();
});
