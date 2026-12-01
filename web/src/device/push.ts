/** Notifications de cet appareil. La disponibilité est jugée sur les capacités, jamais sur le nom du navigateur. */
import type { Api } from "../api/client.ts";

export type PushSupport = "ok" | "insecure" | "unsupported" | "denied";

export interface PushEnv {
  isSecureContext: boolean;
  serviceWorker: ServiceWorkerContainer | null;
  hasPushManager: boolean;
  notification: {
    readonly permission: NotificationPermission;
    requestPermission(): Promise<NotificationPermission>;
  } | null;
}

export type EnableResult =
  | { ok: true; endpoint: string }
  | { ok: false; reason: "permission" | "unsupported_push_service" | "failed" };

export interface PushDevice {
  support(): PushSupport;
  sync(api: Api): Promise<string | null>;
  enable(api: Api): Promise<EnableResult>;
  disable(api: Api): Promise<boolean>;
  forget(): Promise<void>;
}

const keyBytes = (key: string) =>
  Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

export function createPushDevice(env: PushEnv): PushDevice {
  async function existing(): Promise<PushSubscription | null> {
    const registration = await env.serviceWorker?.getRegistration();
    return (await registration?.pushManager.getSubscription()) ?? null;
  }

  function send(api: Api, subscription: PushSubscription) {
    const { endpoint, keys } = subscription.toJSON();
    // Le serveur refuse toute propriété en plus, comme expirationTime.
    return api("PUT", "/api/push/subscription", { endpoint, keys: { p256dh: keys?.["p256dh"], auth: keys?.["auth"] } });
  }

  async function forget(): Promise<void> {
    try {
      await (await existing())?.unsubscribe();
    } catch {
      // Rien de plus à faire sur cet appareil.
    }
  }

  function support(): PushSupport {
    if (!env.isSecureContext) return "insecure";
    if (!env.serviceWorker || !env.hasPushManager || !env.notification) return "unsupported";
    return env.notification.permission === "denied" ? "denied" : "ok";
  }

  return {
    support,
    forget,

    async sync(api) {
      if (support() !== "ok" || env.notification!.permission !== "granted") return null;
      try {
        const subscription = await existing();
        if (!subscription) return null;
        return (await send(api, subscription)).ok ? subscription.endpoint : null;
      } catch {
        return null;
      }
    },

    async enable(api) {
      try {
        // Demandée dès l'appui : certains navigateurs refusent une demande différée.
        if ((await env.notification!.requestPermission()) !== "granted") return { ok: false, reason: "permission" };
        const publicKey = await api<{ publicKey: string }>("GET", "/api/push/public-key");
        if (!publicKey.ok) return { ok: false, reason: "failed" };
        await env.serviceWorker!.register("/sw.js");
        const registration = await env.serviceWorker!.ready;
        const options = { userVisibleOnly: true, applicationServerKey: keyBytes(publicKey.data.publicKey) };
        let subscription: PushSubscription;
        try {
          subscription = await registration.pushManager.subscribe(options);
        } catch (error) {
          const old = await registration.pushManager.getSubscription();
          if (!old) throw error;
          // Abonnement créé avec une autre clé de serveur.
          await old.unsubscribe();
          subscription = await registration.pushManager.subscribe(options);
        }
        const saved = await send(api, subscription);
        if (saved.ok) return { ok: true, endpoint: subscription.endpoint };
        await subscription.unsubscribe();
        return { ok: false, reason: saved.error === "unsupported_push_service" ? saved.error : "failed" };
      } catch {
        return { ok: false, reason: "failed" };
      }
    },

    async disable(api) {
      try {
        const subscription = await existing();
        if (!subscription) return true;
        const removed = await api("DELETE", "/api/push/subscription", { endpoint: subscription.endpoint });
        if (!removed.ok) return false;
        await subscription.unsubscribe();
        return true;
      } catch {
        return false;
      }
    },
  };
}

export function browserPushEnv(): PushEnv {
  return {
    isSecureContext: window.isSecureContext,
    serviceWorker: "serviceWorker" in navigator ? navigator.serviceWorker : null,
    hasPushManager: "PushManager" in window,
    notification: "Notification" in window ? Notification : null,
  };
}
