import { sendNotification } from "web-push";
import type { Config } from "../config.ts";

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushSender {
  send(subscription: PushTarget, payload: string): Promise<"sent" | "gone" | "failed">;
}

type Send = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  options: { vapidDetails: Config["vapid"]; TTL: number; timeout: number },
) => Promise<unknown>;

export function webPushSender(vapid: Config["vapid"], send: Send = sendNotification): PushSender {
  return {
    async send({ endpoint, p256dh, auth }, payload) {
      try {
        // TTL : une alerte non remise est abandonnée après 24 h.
        await send({ endpoint, keys: { p256dh, auth } }, payload, { vapidDetails: vapid, TTL: 86_400, timeout: 10_000 });
        return "sent";
      } catch (error) {
        const status = (error as { statusCode?: unknown })?.statusCode;
        return status === 404 || status === 410 ? "gone" : "failed";
      }
    },
  };
}
