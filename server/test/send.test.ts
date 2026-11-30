import { expect, test, vi } from "vitest";
import { webPushSender } from "../src/push/send.ts";

const vapid = { publicKey: "PUBLIC", privateKey: "PRIVATE", subject: "https://soldes.exemple.test" };
const target = { endpoint: "https://fcm.googleapis.com/x", p256dh: "p", auth: "a" };

test("envoi : délai, durée de vie et clés du serveur", async () => {
  const send = vi.fn(async () => ({}));
  expect(await webPushSender(vapid, send).send(target, "message")).toBe("sent");
  expect(send).toHaveBeenCalledWith({ endpoint: target.endpoint, keys: { p256dh: "p", auth: "a" } }, "message",
    { vapidDetails: vapid, TTL: 86_400, timeout: 10_000 });
});

test.each<[unknown, string]>([
  [{ statusCode: 410 }, "gone"], [{ statusCode: 404 }, "gone"], [{ statusCode: 500 }, "failed"],
  [new TypeError("réseau"), "failed"],
])("échec %o → %s", async (error, result) => {
  const send = async () => { throw error; };
  expect(await webPushSender(vapid, send).send(target, "m")).toBe(result);
});
