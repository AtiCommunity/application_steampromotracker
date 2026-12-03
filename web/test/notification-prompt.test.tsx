import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { profile } from "./helpers/data.ts";
import { ok } from "./helpers/fake-api.ts";
import { fakePush } from "./helpers/fake-push.ts";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const ROUTES = { "GET /api/me": ok(profile()), "GET /api/marks": ok({ follow: [], hide: [] }), "GET /api/weeks": ok({ weeks: [], minDiscount: 50, lastSuccessAt: null, lastFailure: null, libraryWarning: null }) };

async function home(options: Parameters<typeof fakePush>[0], choice?: "later" | "off") {
  const device = fakePush(options);
  const context = appDeps(ROUTES, { push: device.push });
  // Le profil d'abord : un appareil d'une autre personne est vidé à la connexion, choix compris.
  context.deps.store.saveProfile(profile());
  if (choice) context.deps.store.setPushChoice(choice);
  const view = renderApp(context, "/historique");
  await screen.findByRole("heading", { level: 1, name: "Historique" });
  return { ...context, ...view, device };
}
const prompt = () => screen.queryByRole("region", { name: "Recevoir les alertes de promos ?" });

test("première connexion, autorisation pas encore demandée : le bandeau propose d'activer", async () => {
  const { user, device, deps } = await home({ permission: "default" });
  expect(prompt()).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Activer maintenant" }));
  await waitFor(() => expect(prompt()).toBeNull());
  expect(device.calls).toContain("enable");
  expect(deps.store.pushChoice()).toBeNull();
});

test("« Plus tard » masque le bandeau et s'en souvient sur l'appareil", async () => {
  const { user, deps } = await home({ permission: "default" });
  await user.click(screen.getByRole("button", { name: "Plus tard" }));
  expect(prompt()).toBeNull();
  expect(deps.store.pushChoice()).toBe("later");
  cleanup();
  const second = appDeps(ROUTES, { push: fakePush({ permission: "default" }).push });
  second.deps.store.saveProfile(profile());
  second.deps.store.setPushChoice("later");
  renderApp(second, "/historique");
  await screen.findByRole("heading", { level: 1, name: "Historique" });
  expect(prompt()).toBeNull();
});

test("autorisation déjà accordée : réabonnement silencieux, sans bandeau", async () => {
  const { device } = await home({ permission: "granted" });
  await waitFor(() => expect(device.calls).toContain("restore"));
  expect(prompt()).toBeNull();
});

test("appareil désactivé par la personne : jamais réabonné tout seul", async () => {
  const { device } = await home({ permission: "granted" }, "off");
  expect(device.calls).not.toContain("restore");
  expect(prompt()).toBeNull();
});

test.each(["denied", null] as const)("autorisation %s : aucun bandeau", async (permission) => {
  await home({ permission, support: permission === "denied" ? "denied" : "unsupported" });
  expect(prompt()).toBeNull();
});

test("dans les Paramètres, le bandeau se retire : les commandes y sont déjà", async () => {
  const device = fakePush({ permission: "default" });
  const context = appDeps(ROUTES, { push: device.push });
  renderApp(context, "/parametres");
  await screen.findByRole("heading", { level: 1, name: "Paramètres" });
  expect(prompt()).toBeNull();
});
