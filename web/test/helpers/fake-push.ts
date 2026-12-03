import type { PlatformInfo } from "../../src/device/platform.ts";
import type { PushDevice, PushSupport, EnableResult } from "../../src/device/push.ts";

/** Faux appareil : note les appels ; chaque réponse est réglable. */
export function fakePush(over: { support?: PushSupport; endpoint?: string | null; platform?: PlatformInfo; enable?: EnableResult; disable?: boolean } = {}) {
  const calls: string[] = [];
  const push: PushDevice = {
    support: () => over.support ?? "ok",
    name: () => "Firefox · Linux",
    platform: () => over.platform ?? { platform: "desktop", installed: false },
    sync: async () => { calls.push("sync"); return over.endpoint ?? null; },
    enable: async () => { calls.push("enable"); return over.enable ?? { ok: true, endpoint: "https://push.test/1" }; },
    disable: async () => { calls.push("disable"); return over.disable ?? true; },
    forget: async () => { calls.push("forget"); },
  };
  return { push, calls };
}
