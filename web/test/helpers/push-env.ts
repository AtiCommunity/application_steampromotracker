import type { PushEnv } from "../../src/device/push.ts";
import type { Api, ApiResult } from "../../src/api/client.ts";

export interface FakeOptions {
  permission?: NotificationPermission;
  answer?: NotificationPermission;
  existing?: boolean;
  otherServerKey?: boolean;
  failing?: boolean;
}

export const ENDPOINT = "https://updates.push.services.mozilla.com/wpush/v2/abc";

/** Faux navigateur : chaque appel est noté, dans l'ordre. */
export function fakePushEnv(options: FakeOptions = {}) {
  const log: string[] = [];
  let permission = options.permission ?? "default";
  let mismatched = options.otherServerKey ?? false;
  let current: PushSubscription | null = null;
  const make = (): PushSubscription => ({
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) } }),
    unsubscribe: async () => { log.push("unsubscribe"); current = null; return true; },
  }) as unknown as PushSubscription;
  if (options.existing) current = make();
  const registration = {
    pushManager: {
      getSubscription: async () => current,
      subscribe: async () => {
        log.push("subscribe");
        if (mismatched) { mismatched = false; throw new DOMException("autre clé", "InvalidStateError"); }
        return (current = make());
      },
    },
  };
  const boom = () => { throw new Error("en panne"); };
  const env: PushEnv = {
    isSecureContext: true,
    hasPushManager: true,
    notification: {
      get permission() { return permission; },
      requestPermission: async () => { log.push("requestPermission"); return (permission = options.answer ?? "granted"); },
    },
    serviceWorker: {
      register: async (url: string) => { log.push(`register ${url}`); return registration; },
      ready: Promise.resolve(registration),
      getRegistration: options.failing ? boom : async () => registration,
    } as unknown as ServiceWorkerContainer,
  };
  return { env, log, subscribed: () => current !== null };
}

/** API minimale pour les notifications : note les appels dans le même journal. */
export function pushApi(log: string[], answers: Partial<Record<string, ApiResult<unknown>>> = {}) {
  const bodies: unknown[] = [];
  const api: Api = async <T>(method: string, url: string, body?: unknown) => {
    log.push(`${method} ${url}`);
    bodies.push(body);
    const fallback = url === "/api/push/public-key" ? { publicKey: "BPk" } : { ok: true };
    return (answers[`${method} ${url}`] ?? { ok: true, data: fallback }) as ApiResult<T>;
  };
  return { api, bodies };
}
