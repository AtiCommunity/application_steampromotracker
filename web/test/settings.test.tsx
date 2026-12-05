import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Installer } from "../src/device/install.ts";
import { appDeps, renderApp } from "./helpers/app.tsx";
import { profile } from "./helpers/data.ts";
import { expired, fail, offline, ok, type Answer } from "./helpers/fake-api.ts";
import { fakePush } from "./helpers/fake-push.ts";
import { keysOf } from "./helpers/storage.ts";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// Valeur factice au bon format ; ce n'est la clé de personne.
const MARKS = { "GET /api/marks": ok({ follow: [], hide: [] }) };
const FAKE_KEY = "ab".repeat(16);
const ENDPOINT = "https://push.test/1";

async function settings(over: Record<string, Answer> = {}, options: Parameters<typeof fakePush>[0] = {}) {
  const device = fakePush(options);
  const context = appDeps({ "GET /api/me": ok(profile()), ...MARKS, ...over }, { push: device.push });
  const view = renderApp(context, "/parametres");
  await screen.findByRole("heading", { level: 1, name: "Paramètres" });
  return { ...context, ...view, device };
}
const bodies = (context: { api: { calls: { route: string; body: unknown }[] } }, route: string) =>
  context.api.calls.filter((c) => c.route === route).map((c) => c.body);
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
/** Activer passe par la fenêtre d'aide : l'appui sur « Activer maintenant » déclenche la demande du navigateur. */
async function enableFromHelp(user: { click(element: Element): Promise<void> }) {
  await user.click(await screen.findByRole("button", { name: "Activer les notifications" }));
  await user.click(await screen.findByRole("button", { name: "Activer maintenant" }));
}
const section = (name: string) => within(screen.getByRole("region", { name }));

test("les groupes et rubriques dans l'ordre, et la page se termine par le pied de page", async () => {
  await settings();
  expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
    "Compte", "Affichage", "Notifications", "Appareils connectés", "Jeux masqués", "Divers", "Zone sensible",
  ]);
  expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
    "Compte Steam", "Langue et pays", "Notifications sur cet appareil", "Sessions ouvertes",
    "Liste des jeux masqués", "Clé d'API personnelle", "Installer sur cet appareil", "Supprimer mes données du site",
  ]);
  expect(section("Compte Steam").getByText("Joueuse A")).toBeTruthy();
  expect(section("Compte Steam").getByText("76561190000000001")).toBeTruthy();
  expect(screen.getByRole("contentinfo").textContent).toContain("non affilié à Valve");
  expect(screen.getByRole("main").textContent).toContain(
    "Facultative. Elle sert à lire votre bibliothèque si votre profil la cache.");
  expect(screen.getByRole("main").textContent).not.toContain("peut techniquement la déchiffrer");
  expect(screen.getByRole("main").textContent).toContain(
    "Le pays choisit la devise des prix du site.");
  expect(screen.getByRole("main").textContent).toContain(
    "Un seul résumé par jour, à l'heure choisie (heure de Paris), si un jeu correspond.");
});

test("la langue : seule sa propriété est envoyée, et l'écran change", async () => {
  const context = await settings({ "PATCH /api/me": ok(profile({ locale: "en" })) });
  await context.user.selectOptions(screen.getByRole("combobox", { name: "Langue" }), "en");
  expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeTruthy();
  expect(bodies(context, "PATCH /api/me")).toEqual([{ locale: "en" }]);
  expect(context.deps.store.profile()?.locale).toBe("en");
});

test("contenu adulte : coché par défaut, décocher envoie seulement hideAdult", async () => {
  const context = await settings({ "PATCH /api/me": ok(profile({ hideAdult: false })) });
  const box = screen.getByRole("checkbox", { name: /Masquer les jeux à contenu adulte/ }) as HTMLInputElement;
  expect(box.checked).toBe(true);
  expect(screen.getByText(/étiquettes des joueurs/)).toBeTruthy();
  await context.user.click(box);
  await waitFor(() => expect(context.deps.store.profile()?.hideAdult).toBe(false));
  expect(box.checked).toBe(false);
  expect(bodies(context, "PATCH /api/me")).toEqual([{ hideAdult: false }]);
});

test("pays et devise : seule la propriété country est envoyée", async () => {
  const context = await settings({ "PATCH /api/me": ok(profile({ country: "US" })) });
  const select = screen.getByRole("combobox", { name: "Pays et devise" }) as HTMLSelectElement;
  expect([...select.options].map((o) => o.textContent)).toEqual([
    "Euro (France)", "Dollar (États-Unis)", "Livre sterling (Royaume-Uni)", "Dollar canadien (Canada)",
    "Dollar australien (Australie)", "Franc suisse (Suisse)", "Złoty (Pologne)", "Réal (Brésil)", "Yen (Japon)",
  ]);
  await context.user.selectOptions(select, "US");
  await waitFor(() => expect(context.deps.store.profile()?.country).toBe("US"));
  expect(select.value).toBe("US");
  expect(bodies(context, "PATCH /api/me")).toEqual([{ country: "US" }]);
});

test("échec d'une préférence : un message, et l'ancienne valeur revient", async () => {
  const context = await settings({ "PATCH /api/me": fail("internal", 500) });
  const select = screen.getByRole("combobox", { name: "Pays et devise" }) as HTMLSelectElement;
  await context.user.selectOptions(select, "US");
  expect(await section("Langue et pays").findByRole("alert")).toBeTruthy();
  expect(select.value).toBe("FR");
});

test("session expirée pendant un réglage : retour à l'écran de connexion", async () => {
  const context = await settings({ "PATCH /api/me": expired });
  await context.user.selectOptions(screen.getByRole("combobox", { name: "Pays et devise" }), "US");
  expect(await screen.findByText(/session est terminée/)).toBeTruthy();
});

test("clé : un champ masqué, sans mémorisation ni correction", async () => {
  await settings();
  const field = screen.getByLabelText("Votre clé");
  expect(field.getAttribute("type")).toBe("password");
  expect(field.getAttribute("autocomplete")).toBe("off");
  expect(field.getAttribute("spellcheck")).toBe("false");
  expect(screen.queryByRole("button", { name: "Retirer la clé" })).toBeNull();
});

test("après enregistrement, la clé n'est ni dans le stockage de l'appareil ni dans la page", async () => {
  const logs = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
  const context = await settings({ "PUT /api/me/steam-key": ok(profile({ hasPersonalKey: true })) });
  const field = screen.getByLabelText("Votre clé") as HTMLInputElement;
  await context.user.type(field, FAKE_KEY);
  await context.user.click(button("Enregistrer la clé"));
  expect(await screen.findByText("Clé enregistrée.")).toBeTruthy();
  expect(bodies(context, "PUT /api/me/steam-key")).toEqual([{ key: FAKE_KEY }]);
  expect(field.value).toBe("");
  expect(document.body.innerHTML).not.toContain(FAKE_KEY);
  expect(keysOf(context.storage).map((k) => context.storage.getItem(k)).join("")).not.toContain(FAKE_KEY);
  expect(JSON.stringify(logs.flatMap((spy) => spy.mock.calls))).not.toContain(FAKE_KEY);
  expect(button("Retirer la clé")).toBeTruthy();
});

test("clé au mauvais format : le message du serveur, et la saisie reste à corriger", async () => {
  const context = await settings({ "PUT /api/me/steam-key": fail("invalid_key_format") });
  await context.user.type(screen.getByLabelText("Votre clé"), "abc");
  await context.user.click(button("Enregistrer la clé"));
  expect((await section("Clé d'API personnelle").findByRole("alert")).textContent).toMatch(/32/);
});

test("clé enregistrée mais refusée par Steam : avertissement, et retrait possible", async () => {
  const context = await settings({
    "GET /api/me": ok(profile({ hasPersonalKey: true, personalKeyInvalid: true })),
    "DELETE /api/me/steam-key": ok(profile()),
  });
  expect(section("Clé d'API personnelle").getByText(/clé personnelle est refusée/)).toBeTruthy();
  await context.user.click(button("Retirer la clé"));
  expect(await screen.findByText("Clé retirée.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Retirer la clé" })).toBeNull();
  expect(screen.queryByText(/clé personnelle est refusée/)).toBeNull();
});

test.each([
  ["insecure", "Les notifications demandent une connexion sécurisée (https)."],
  ["unsupported", "Ce navigateur ne propose pas les notifications web. Sur iPhone ou iPad, ajoutez d'abord le site à l'écran d'accueil."],
  ["denied", "Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du navigateur, puis revenez ici."],
] as const)("notifications « %s » : le message adapté, et aucun bouton", async (support, message) => {
  await settings({}, { support });
  const area = section("Notifications sur cet appareil");
  expect(area.getByText(message)).toBeTruthy();
  expect(area.queryAllByRole("button").map((b) => b.textContent)).toEqual(["Aide pour les notifications"]);
});

test("non abonné : activer, puis tester et désactiver", async () => {
  const context = await settings({ "POST /api/push/test": ok({ result: "sent" }) });
  await enableFromHelp(context.user);
  await context.user.click(await screen.findByRole("button", { name: "Envoyer une notification de test" }));
  expect(await screen.findByText("Notification de test envoyée.")).toBeTruthy();
  expect(bodies(context, "POST /api/push/test")).toEqual([{ endpoint: ENDPOINT }]);
  await context.user.click(button("Désactiver sur cet appareil"));
  expect(await screen.findByRole("button", { name: "Activer les notifications" })).toBeTruthy();
  expect(context.device.calls).toContain("disable");
});

test.each([
  ["un abonnement disparu", ok({ result: "gone" })],
  ["un abonnement inconnu du serveur", fail("unknown_subscription", 404)],
])("test : %s ramène à « Activer »", async (_name, answer) => {
  const context = await settings({ "POST /api/push/test": answer }, { endpoint: ENDPOINT });
  await context.user.click(await screen.findByRole("button", { name: "Envoyer une notification de test" }));
  expect(await screen.findByText("Cet abonnement n'est plus valable : réactivez les notifications.")).toBeTruthy();
  expect(button("Activer les notifications")).toBeTruthy();
  expect(context.device.calls).toContain("forget");
});

test("test non parti : un message, et l'abonnement reste", async () => {
  const context = await settings({ "POST /api/push/test": ok({ result: "failed" }) }, { endpoint: ENDPOINT });
  await context.user.click(await screen.findByRole("button", { name: "Envoyer une notification de test" }));
  expect(await screen.findByText("L'envoi a échoué. Réessayez dans un instant.")).toBeTruthy();
  expect(button("Désactiver sur cet appareil")).toBeTruthy();
});

test.each([
  ["permission", "Autorisation refusée : aucune notification ne sera envoyée."],
  ["unsupported_push_service", /service de notification/],
  ["failed", "Les notifications n'ont pas pu être activées."],
] as const)("activation en échec (%s) : un message distinct", async (reason, message) => {
  const context = await settings({}, { enable: { ok: false, reason } });
  await enableFromHelp(context.user);
  expect(await section("Notifications sur cet appareil").findByText(message)).toBeTruthy();
  expect(button("Activer les notifications")).toBeTruthy();
});

test("désactivation en échec : un message, et l'abonnement reste", async () => {
  const context = await settings({}, { endpoint: ENDPOINT, disable: false });
  await context.user.click(await screen.findByRole("button", { name: "Désactiver sur cet appareil" }));
  expect(await screen.findByText("La désactivation a échoué. Réessayez dans un instant.")).toBeTruthy();
  expect(button("Désactiver sur cet appareil")).toBeTruthy();
});

test("se déconnecter : confirmation sur place, annulable", async () => {
  const context = await settings({ "POST /api/logout": ok({ ok: true }) });
  await context.user.click(section("Compte Steam").getByRole("button", { name: "Se déconnecter" }));
  const area = section("Compte Steam");
  expect(area.getByText(/données gardées sur cet appareil seront effacées/)).toBeTruthy();
  expect(document.activeElement).toBe(area.getByRole("button", { name: "Annuler" }));
  await context.user.click(area.getByRole("button", { name: "Annuler" }));
  expect(document.activeElement).toBe(section("Compte Steam").getByRole("button", { name: "Se déconnecter" }));
  expect(screen.queryByText(/données gardées sur cet appareil seront effacées/)).toBeNull();
  expect(context.api.names()).not.toContain("POST /api/logout");
});

test("se déconnecter : la confirmation déconnecte", async () => {
  const context = await settings({ "POST /api/logout": ok({ ok: true }) });
  await context.user.click(section("Compte Steam").getByRole("button", { name: "Se déconnecter" }));
  await context.user.click(section("Compte Steam").getByRole("button", { name: "Se déconnecter" }));
  expect(await screen.findByRole("link", { name: "Se connecter avec Steam" })).toBeTruthy();
  expect(context.api.names()).toContain("POST /api/logout");
});

test("la suppression dit d'avance que Steam n'est pas touché", async () => {
  await settings();
  expect(section("Supprimer mes données du site").getByText(/Votre compte Steam n'est pas touché/)).toBeTruthy();
});

test("supprimer : une confirmation dans la page, qu'on peut annuler", async () => {
  const confirm = vi.fn(() => true);
  window.confirm = confirm;
  const context = await settings();
  await context.user.click(button("Supprimer mes données du site"));
  const area = section("Supprimer mes données du site");
  expect(area.getByText(/Votre compte Steam n'est pas touché/)).toBeTruthy();
  expect(area.getByText(/irréversible/)).toBeTruthy();
  expect(context.api.names()).not.toContain("DELETE /api/me");
  expect(document.activeElement).toBe(button("Annuler"));
  await context.user.click(button("Annuler"));
  expect(screen.queryByText(/irréversible/)).toBeNull();
  expect(context.api.names()).not.toContain("DELETE /api/me");
  expect(confirm).not.toHaveBeenCalled();
});

test("supprimer : la confirmation efface le compte", async () => {
  const context = await settings({ "DELETE /api/me": ok({ ok: true }) });
  await context.user.click(button("Supprimer mes données du site"));
  await context.user.click(button("Supprimer définitivement"));
  expect(await screen.findByText(/compte et ses données ont été supprimés/)).toBeTruthy();
  expect(context.api.names()).toContain("DELETE /api/me");
  expect(context.deps.store.profile()).toBeNull();
});

test("supprimer en échec : un message, et le compte reste", async () => {
  const context = await settings({ "DELETE /api/me": fail("internal", 500) });
  await context.user.click(button("Supprimer mes données du site"));
  await context.user.click(button("Supprimer définitivement"));
  expect(await section("Supprimer mes données du site").findByRole("alert")).toBeTruthy();
  expect(context.deps.store.profile()).not.toBeNull();
});

test("hors connexion : les actions du serveur sont désactivées et expliquées", async () => {
  const device = fakePush();
  const context = appDeps({ "GET /api/me": offline, ...MARKS }, { push: device.push });
  context.deps.store.saveProfile(profile({ hasPersonalKey: true }));
  renderApp(context, "/parametres");
  await screen.findByRole("heading", { level: 1, name: "Paramètres" });
  for (const name of ["Enregistrer la clé", "Retirer la clé", "Activer les notifications", "Supprimer mes données du site"]) {
    expect((await screen.findByRole("button", { name }) as HTMLButtonElement).disabled, name).toBe(true);
  }
  for (const name of ["Langue", "Pays et devise"]) {
    expect((screen.getByRole("combobox", { name }) as HTMLSelectElement).disabled, name).toBe(true);
  }
  expect(screen.getByText("Hors connexion : les réglages ne peuvent pas être modifiés.")).toBeTruthy();
  expect(button("Se déconnecter").disabled).toBe(false);
  expect(button("Supprimer mes données du site").disabled).toBe(true);
});

test("installer : le texte tant que rien n'est proposé, puis le bouton", async () => {
  let available = false;
  let notify = () => {};
  const prompt = vi.fn(async () => {});
  const installer: Installer = {
    available: () => available, prompt,
    subscribe: (listener) => { notify = listener; return () => {}; },
  };
  const context = appDeps({ "GET /api/me": ok(profile()), ...MARKS });
  context.deps.installer = installer;
  const { user } = renderApp(context, "/parametres");
  expect(await screen.findByText(
    "Si votre navigateur le permet, installez ce site depuis son menu (« Installer » ou « Ajouter à l'écran d'accueil »). Il fonctionne aussi dans un onglet.")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Installer" })).toBeNull();
  act(() => { available = true; notify(); });
  await user.click(screen.getByRole("button", { name: "Installer" }));
  expect(prompt).toHaveBeenCalledTimes(1);
});

test("les paramètres disent que le pays choisit la devise, sans parler de collectes ni de remise", async () => {
  renderApp(appDeps({ "GET /api/me": ok(profile()), ...MARKS }), "/parametres");
  const intro = (await screen.findByText(/Le pays choisit la devise des prix du site/)).textContent!;
  expect(intro).toBe("Le pays choisit la devise des prix du site.");
  expect(intro).not.toContain("collectes");
});

const alerts = () => section("Notifications sur cet appareil");
const box = (name: string) => alerts().getByRole("checkbox", { name }) as HTMLInputElement;
const hour = () => alerts().getByRole("combobox", { name: "Heure du résumé (heure de Paris)" }) as HTMLSelectElement;

test("alertes : sans appareil abonné, tout est désactivé, avec la raison", async () => {
  await settings();
  for (const name of ["Jeux suivis", "Ma liste de souhaits Steam en promo", "Jeux proches de vos goûts"]) expect(box(name).matches(":disabled")).toBe(true);
  expect(hour().matches(":disabled")).toBe(true);
  expect(alerts().getByText("Activez d'abord les notifications sur cet appareil pour régler les alertes.")).toBeTruthy();
});

test("alertes : les valeurs du profil, 18 h par défaut, 24 heures au choix", async () => {
  await settings({}, { endpoint: ENDPOINT });
  await waitFor(() => expect(box("Jeux suivis").matches(":disabled")).toBe(false));
  expect(box("Jeux suivis").checked).toBe(true);
  expect(box("Ma liste de souhaits Steam en promo").checked).toBe(true);
  expect(box("Jeux proches de vos goûts").checked).toBe(false);
  expect(hour().value).toBe("18");
  expect([...hour().options]).toHaveLength(24);
  expect(hour().selectedOptions[0]!.textContent).toBe("18 h");
  expect(alerts().queryByText(/Activez d'abord/)).toBeNull();
  expect(alerts().getByRole("button", { name: "Envoyer une notification de test" })).toBeTruthy();
});

test("alertes : cocher envoie seulement cette propriété", async () => {
  const context = await settings({ "PATCH /api/me": ok(profile({ notifyTaste: true })) }, { endpoint: ENDPOINT });
  await waitFor(() => expect(box("Jeux proches de vos goûts").matches(":disabled")).toBe(false));
  await context.user.click(box("Jeux proches de vos goûts"));
  await waitFor(() => expect(box("Jeux proches de vos goûts").checked).toBe(true));
  expect(bodies(context, "PATCH /api/me")).toEqual([{ notifyTaste: true }]);
});

test("alertes : décocher envoie false", async () => {
  const context = await settings({ "PATCH /api/me": ok(profile({ notifyFollow: false })) }, { endpoint: ENDPOINT });
  await waitFor(() => expect(box("Jeux suivis").matches(":disabled")).toBe(false));
  await context.user.click(box("Jeux suivis"));
  await waitFor(() => expect(box("Jeux suivis").checked).toBe(false));
  expect(bodies(context, "PATCH /api/me")).toEqual([{ notifyFollow: false }]);
});

test("alertes : l'heure est envoyée en nombre", async () => {
  const context = await settings({ "PATCH /api/me": ok(profile({ notifyHour: 7 })) }, { endpoint: ENDPOINT });
  await waitFor(() => expect(hour().matches(":disabled")).toBe(false));
  await context.user.selectOptions(hour(), "7");
  await waitFor(() => expect(hour().value).toBe("7"));
  expect(bodies(context, "PATCH /api/me")).toEqual([{ notifyHour: 7 }]);
});

test("alertes : erreur 400 affichée, l'ancienne valeur revient", async () => {
  const context = await settings({ "PATCH /api/me": fail("invalid_request", 400) }, { endpoint: ENDPOINT });
  await waitFor(() => expect(hour().matches(":disabled")).toBe(false));
  await context.user.selectOptions(hour(), "7");
  expect((await alerts().findByRole("alert")).textContent).toBe("La demande a été refusée.");
  expect(hour().value).toBe("18");
});

test("alertes : session expirée, retour à la connexion", async () => {
  const context = await settings({ "PATCH /api/me": expired }, { endpoint: ENDPOINT });
  await waitFor(() => expect(box("Jeux suivis").matches(":disabled")).toBe(false));
  await context.user.click(box("Jeux suivis"));
  expect(await screen.findByText(/session est terminée/)).toBeTruthy();
});

test("aide : sur ordinateur, le navigateur doit rester lancé ; Activer maintenant active, Fermer ne fait rien", async () => {
  const context = await settings();
  await context.user.click(await screen.findByRole("button", { name: "Aide pour les notifications" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Recevoir les notifications" }));
  expect(dialog.getByText(/Le navigateur doit rester lancé/)).toBeTruthy();
  await context.user.click(dialog.getByRole("button", { name: "Fermer" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(context.device.calls).not.toContain("enable");
  await context.user.click(screen.getByRole("button", { name: "Aide pour les notifications" }));
  await context.user.click(screen.getByRole("button", { name: "Activer maintenant" }));
  await waitFor(() => expect(context.device.calls).toContain("enable"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("aide : sur iPhone sans installation, les étapes d'installation et pas de bouton d'activation", async () => {
  const context = await settings({}, { support: "unsupported", platform: { platform: "ios", installed: false } });
  await context.user.click(await screen.findByRole("button", { name: "Aide pour les notifications" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/Sur l'écran d'accueil/)).toBeTruthy();
  expect(dialog.queryByRole("button", { name: "Activer maintenant" })).toBeNull();
});

test("aide : sur Android, le navigateur doit rester actif en arrière-plan ; Échap ferme", async () => {
  const context = await settings({}, { platform: { platform: "android", installed: false } });
  await context.user.click(await screen.findByRole("button", { name: "Aide pour les notifications" }));
  expect(await screen.findByText(/laissez-le actif en arrière-plan/)).toBeTruthy();
  await context.user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});

const SESSIONS = (other = "on") => ({ devices: [
  { id: 1, name: "Firefox · Linux", current: true, notifications: "on", createdAt: "2026-12-01T09:00:00Z", lastSeenAt: "2026-12-03T10:00:00Z" },
  { id: 2, name: null, current: false, notifications: other, createdAt: "2026-12-02T09:00:00Z", lastSeenAt: null },
] });

test("appareils connectés : nom, état et appareil courant ; l'appareil courant n'a pas « Déconnecter »", async () => {
  await settings({ "GET /api/sessions": ok(SESSIONS("none")) });
  const items = within(await screen.findByRole("list")).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(items[0]!.textContent).toContain("Firefox · Linux");
  expect(items[0]!.textContent).toContain("Cet appareil");
  expect(items[0]!.textContent).toContain("Notifications activées");
  expect(within(items[0]!).queryByRole("button", { name: "Déconnecter" })).toBeNull();
  expect(items[1]!.textContent).toContain("Appareil sans nom");
  expect(items[1]!.textContent).toContain("Notifications non activées");
  expect(within(items[1]!).queryByRole("button", { name: /notifications/ })).toBeNull();
  expect(within(items[1]!).getByRole("button", { name: "Déconnecter" })).toBeTruthy();
});

test("appareils connectés : désactiver puis réactiver les notifications d'un appareil", async () => {
  const context = await settings({
    "GET /api/sessions": [ok(SESSIONS("on")), ok(SESSIONS("off")), ok(SESSIONS("on"))],
    "PATCH /api/sessions/2": ok({ ok: true }),
  });
  const second = () => within(within(screen.getByRole("list")).getAllByRole("listitem")[1]!);
  await screen.findByRole("list");
  await context.user.click(second().getByRole("button", { name: "Désactiver les notifications" }));
  await waitFor(() => expect(second().getByText("Notifications désactivées")).toBeTruthy());
  await context.user.click(second().getByRole("button", { name: "Réactiver les notifications" }));
  await waitFor(() => expect(second().getByText("Notifications activées")).toBeTruthy());
  expect(bodies(context, "PATCH /api/sessions/2")).toEqual([{ enabled: false }, { enabled: true }]);
});

test("appareils connectés : déconnecter demande confirmation, annulable, puis recharge la liste", async () => {
  const context = await settings({
    "GET /api/sessions": [ok(SESSIONS()), ok({ devices: [SESSIONS().devices[0]] })],
    "DELETE /api/sessions/2": ok({ ok: true }),
  });
  await screen.findByRole("list");
  const second = () => within(within(screen.getByRole("list")).getAllByRole("listitem")[1]!);
  await context.user.click(second().getByRole("button", { name: "Déconnecter" }));
  expect(second().getByText(/Cet appareil devra se reconnecter avec Steam/)).toBeTruthy();
  await context.user.click(second().getByRole("button", { name: "Annuler" }));
  expect(context.api.calls.some((c) => c.route === "DELETE /api/sessions/2")).toBe(false);
  await context.user.click(second().getByRole("button", { name: "Déconnecter" }));
  await context.user.click(second().getByRole("button", { name: "Déconnecter" }));
  expect(await screen.findByText("Appareil déconnecté.")).toBeTruthy();
  await waitFor(() => expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(1));
});

test("appareils connectés : un échec est dit, la liste reste", async () => {
  const context = await settings({ "GET /api/sessions": ok(SESSIONS()), "PATCH /api/sessions/2": fail("internal", 500) });
  await screen.findByRole("list");
  await context.user.click(within(within(screen.getByRole("list")).getAllByRole("listitem")[1]!)
    .getByRole("button", { name: "Désactiver les notifications" }));
  expect(await screen.findByText(/Le changement a échoué/)).toBeTruthy();
  expect(within(screen.getByRole("list")).getAllByRole("listitem")).toHaveLength(2);
});

test("l'appareil annonce son nom au serveur à l'ouverture", async () => {
  const context = await settings();
  await waitFor(() => expect(bodies(context, "PUT /api/session/device")).toEqual([{ deviceName: "Firefox · Linux" }]));
});
