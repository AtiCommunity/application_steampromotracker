import { expect, test } from "vitest";
import { createPushDevice } from "../src/device/push.ts";
import { ENDPOINT, fakePushEnv, pushApi } from "./helpers/push-env.ts";

test("la disponibilité est jugée sur les capacités de l'appareil", () => {
  const { env } = fakePushEnv();
  expect(createPushDevice(env).support()).toBe("ok");
  expect(createPushDevice({ ...env, isSecureContext: false }).support()).toBe("insecure");
  expect(createPushDevice({ ...env, serviceWorker: null }).support()).toBe("unsupported");
  expect(createPushDevice({ ...env, hasPushManager: false }).support()).toBe("unsupported");
  expect(createPushDevice({ ...env, notification: null }).support()).toBe("unsupported");
  expect(createPushDevice(fakePushEnv({ permission: "denied" }).env).support()).toBe("denied");
});

test("l'autorisation est demandée avant tout autre appel", async () => {
  const { env, log } = fakePushEnv();
  const { api } = pushApi(log);
  const result = await createPushDevice(env).enable(api);
  expect(result).toEqual({ ok: true, endpoint: ENDPOINT });
  expect(log).toEqual(["requestPermission", "GET /api/push/public-key", "register /sw.js", "subscribe",
    "PUT /api/push/subscription"]);
});

test("autorisation refusée : rien d'autre n'est tenté", async () => {
  const { env, log } = fakePushEnv({ answer: "denied" });
  expect(await createPushDevice(env).enable(pushApi(log).api)).toEqual({ ok: false, reason: "permission" });
  expect(log).toEqual(["requestPermission"]);
});

test("un abonnement créé avec une autre clé de serveur est remplacé", async () => {
  const { env, log } = fakePushEnv({ existing: true, otherServerKey: true });
  expect((await createPushDevice(env).enable(pushApi(log).api)).ok).toBe(true);
  expect(log.filter((l) => l.includes("subscribe"))).toEqual(["subscribe", "unsubscribe", "subscribe"]);
});

test("le corps envoyé ne contient que endpoint, p256dh et auth", async () => {
  const { env, log } = fakePushEnv();
  const { api, bodies } = pushApi(log);
  await createPushDevice(env).enable(api);
  expect(bodies.at(-1)).toEqual({ endpoint: ENDPOINT, keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) } });
});

test("service refusé par le serveur : l'abonnement local est retiré", async () => {
  const { env, log, subscribed } = fakePushEnv();
  const { api } = pushApi(log, {
    "PUT /api/push/subscription": { ok: false, error: "unsupported_push_service", status: 400 },
  });
  expect(await createPushDevice(env).enable(api)).toEqual({ ok: false, reason: "unsupported_push_service" });
  expect(subscribed()).toBe(false);
});

test("clé publique illisible : échec sans abonnement", async () => {
  const { env, log } = fakePushEnv();
  const { api } = pushApi(log, { "GET /api/push/public-key": { ok: false, error: "offline", status: 0 } });
  expect(await createPushDevice(env).enable(api)).toEqual({ ok: false, reason: "failed" });
  expect(log).not.toContain("subscribe");
});

test("un abonnement déjà présent sur l'appareil (page d'essai) est rattaché sans nouvelle demande", async () => {
  const { env, log } = fakePushEnv({ existing: true, permission: "granted" });
  expect(await createPushDevice(env).sync(pushApi(log).api)).toBe(ENDPOINT);
  expect(log).toEqual(["PUT /api/push/subscription"]);
});

test("sync ne fait rien sans autorisation, sans abonnement ou en cas de panne", async () => {
  for (const options of [{ existing: true }, { permission: "granted" as const }, { permission: "granted" as const, failing: true }]) {
    const { env, log } = fakePushEnv(options);
    expect(await createPushDevice(env).sync(pushApi(log).api)).toBeNull();
    expect(log).toEqual([]);
  }
});

test("sync : refus du serveur, l'appareil n'est pas annoncé abonné", async () => {
  const { env, log } = fakePushEnv({ existing: true, permission: "granted" });
  const { api } = pushApi(log, { "PUT /api/push/subscription": { ok: false, error: "offline", status: 0 } });
  expect(await createPushDevice(env).sync(api)).toBeNull();
});

test("désactiver prévient le serveur puis désabonne l'appareil", async () => {
  const { env, log, subscribed } = fakePushEnv({ existing: true, permission: "granted" });
  const { api, bodies } = pushApi(log);
  expect(await createPushDevice(env).disable(api)).toBe(true);
  expect(log).toEqual(["DELETE /api/push/subscription", "unsubscribe"]);
  expect(bodies).toEqual([{ endpoint: ENDPOINT }]);
  expect(subscribed()).toBe(false);
});

test("désactiver sans réseau ne change rien", async () => {
  const { env, log, subscribed } = fakePushEnv({ existing: true, permission: "granted" });
  const { api } = pushApi(log, { "DELETE /api/push/subscription": { ok: false, error: "offline", status: 0 } });
  expect(await createPushDevice(env).disable(api)).toBe(false);
  expect(subscribed()).toBe(true);
});

test("forget désabonne l'appareil et ne lève jamais", async () => {
  const { env, subscribed } = fakePushEnv({ existing: true });
  await createPushDevice(env).forget();
  expect(subscribed()).toBe(false);
  await expect(createPushDevice(fakePushEnv({ failing: true }).env).forget()).resolves.toBeUndefined();
  await expect(createPushDevice({ ...env, serviceWorker: null }).forget()).resolves.toBeUndefined();
});

test("le nom de l'appareil est envoyé ; la synchronisation est un rafraîchissement, l'activation non", async () => {
  const { env, log } = fakePushEnv({ existing: true, permission: "granted" });
  const { api, bodies } = pushApi(log);
  const device = createPushDevice({ ...env, deviceName: "Firefox · Linux" });
  await device.sync(api);
  await device.enable(api);
  const puts = bodies.filter((b) => (b as { endpoint?: string } | undefined)?.endpoint === ENDPOINT);
  expect(puts[0]).toMatchObject({ deviceName: "Firefox · Linux", refresh: true });
  expect(puts[1]).toMatchObject({ deviceName: "Firefox · Linux" });
  expect(puts[1]).not.toHaveProperty("refresh");
});

test("restore : réabonne sans demander quand l'autorisation est déjà accordée, sinon ne fait rien", async () => {
  const granted = fakePushEnv({ permission: "granted" });
  expect(await createPushDevice(granted.env).restore(pushApi(granted.log).api)).toBe(ENDPOINT);
  expect(granted.log).toContain("subscribe");
  const fresh = fakePushEnv();
  expect(await createPushDevice(fresh.env).restore(pushApi(fresh.log).api)).toBeNull();
  expect(fresh.log).toEqual([]);
});

test("permission() reflète le navigateur, describeDevice() nomme l'appareil", async () => {
  const { describeDevice } = await import("../src/device/push.ts");
  expect(createPushDevice(fakePushEnv({ permission: "denied" }).env).permission()).toBe("denied");
  expect(createPushDevice({ ...fakePushEnv().env, notification: null }).permission()).toBeNull();
  expect(describeDevice("Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0")).toBe("Firefox · Linux");
  expect(describeDevice("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36")).toBe("Chrome · Android");
  expect(describeDevice("")).toBe("Appareil");
});
