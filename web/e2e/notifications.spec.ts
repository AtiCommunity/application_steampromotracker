/**
 * L'abonnement et l'autorisation sont simulés : ces essais vérifient l'écran, pas la réception.
 * Recevoir une vraie notification reste un essai à la main.
 */
import { expect, test } from "@playwright/test";
import { localImages, noSideScroll, SIZES, signedIn, watchProblems, openMenu } from "./helpers.ts";

test.beforeEach(async ({ context, baseURL }) => {
  await localImages(context);
  await signedIn(context, baseURL!);
});

test("avec les notifications : activer, tester, désactiver", async ({ page }) => {
  const problems = await watchProblems(page);
  await page.addInitScript(() => {
    let permission = "default";
    let subscription: unknown = null;
    const manager = {
      getSubscription: async () => subscription,
      subscribe: async () => (subscription = {
        endpoint: "https://fcm.googleapis.com/fcm/send/essai",
        toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/essai", keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } }),
        unsubscribe: async () => { subscription = null; return true; },
      }),
    };
    if (!("PushManager" in window)) Object.assign(window, { PushManager: class {} });
    Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", { configurable: true, get: () => manager });
    Object.defineProperty(window, "Notification", { configurable: true, value: {
      get permission() { return permission; },
      requestPermission: async () => (permission = "granted"),
    } });
  });
  await page.goto("/parametres");
  await page.getByRole("button", { name: "Activer les notifications", exact: true }).click();
  await page.getByRole("dialog", { name: "Recevoir les notifications" }).getByRole("button", { name: "Activer maintenant" }).click();
  await page.getByRole("button", { name: "Envoyer une notification de test" }).click();
  await expect(page.getByText("Notification de test envoyée.")).toBeVisible();
  await page.getByRole("button", { name: "Désactiver sur cet appareil" }).click();
  await expect(page.getByRole("button", { name: "Activer les notifications", exact: true })).toBeVisible();
  expect(problems).toEqual([]);
});

test("sans les notifications : une explication, et le reste fonctionne", async ({ page }) => {
  const problems = await watchProblems(page);
  await page.addInitScript(() => { delete (window as { PushManager?: unknown }).PushManager; });
  await page.goto("/parametres");
  await expect(page.getByText(/Ce navigateur ne propose pas les notifications web/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Activer les notifications", exact: true })).toHaveCount(0);
  await openMenu(page);
  await page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name: "Semaine" }).click();
  await expect(page.getByRole("region", { name: "Pour vous" })).toBeVisible();
  expect(problems).toEqual([]);
});

const SUBSCRIBED = () => {
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/essai",
    toJSON: () => ({ endpoint: "https://fcm.googleapis.com/fcm/send/essai", keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) } }),
    unsubscribe: async () => true,
  };
  if (!("PushManager" in window)) Object.assign(window, { PushManager: class {} });
  Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", {
    configurable: true, get: () => ({ getSubscription: async () => subscription, subscribe: async () => subscription }),
  });
  Object.defineProperty(window, "Notification", { configurable: true, value: { permission: "granted", requestPermission: async () => "granted" } });
};

for (const size of SIZES.filter((s) => s.width !== 640)) {
  test(`alertes : types et heure enregistrés, sans défilement horizontal à ${size.width} px`, async ({ page }) => {
    const problems = await watchProblems(page);
    await page.setViewportSize(size);
    await page.addInitScript(SUBSCRIBED);
    await page.goto("/parametres");
    const area = page.getByRole("region", { name: "Notifications sur cet appareil" });
    await expect(area.getByText(/un seul résumé par jour/i)).toBeVisible();
    await expect(area.getByRole("combobox", { name: "Heure du résumé (heure de Paris)" })).toBeEnabled();
    await area.getByRole("checkbox", { name: "Jeux proches de vos goûts" }).click();
    await expect(area.getByRole("checkbox", { name: "Jeux proches de vos goûts" })).toBeChecked();
    await area.getByRole("combobox", { name: "Heure du résumé (heure de Paris)" }).selectOption("7");
    await expect(area.getByRole("status")).toBeVisible();
    await page.reload();
    await expect(area.getByRole("checkbox", { name: "Jeux proches de vos goûts" })).toBeChecked();
    await expect(area.getByRole("combobox", { name: "Heure du résumé (heure de Paris)" })).toHaveValue("7");
    await noSideScroll(page);
    expect(problems).toEqual([]);
  });
}
