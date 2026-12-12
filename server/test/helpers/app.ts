import { randomBytes } from "node:crypto";
import type pg from "pg";
import { EventHub } from "../../src/events/hub.ts";
import { buildApp, type Deps } from "../../src/app.ts";
import type { Config } from "../../src/config.ts";
import { webRootFixture } from "./web-root.ts";

export const BASE = "https://soldes.exemple.test";

// Un dossier par fichier de test, effacé à la fin du processus.
const webRoot = webRootFixture();
process.once("exit", webRoot.remove);

export const testConfig = (): Config => ({
  baseUrl: new URL(BASE),
  adminOrigin: null,
  databaseUrl: "postgres://inutilisee",
  steamServerKey: "FAKESERVERKEY",
  demo: false,
  encryptionKey: randomBytes(32),
  vapid: { publicKey: "PUBLIC", privateKey: "PRIVATE", subject: BASE },
  port: 3000,
});

/** Application de test : aucune dépendance ne sort de la machine. */
export async function testApp(pool: pg.Pool, over: Partial<Deps> = {}) {
  const logs: string[] = [];
  const collected: number[] = [];
  const rescored: number[] = [];
  const deps: Deps = {
    config: testConfig(),
    webRoot: webRoot.path,
    pool,
    http: { getJson: async () => ({}) },
    fetch: async () => { throw new TypeError("réseau interdit en test"); },
    push: { send: async () => "sent" },
    events: new EventHub(),
    collectSoon: (id) => { collected.push(id); },
    rescoreSoon: (id) => { rescored.push(id); },
    now: () => new Date(),
    usageSync: true,
    logStream: { write: (line) => { logs.push(line); } },
    ...over,
  };
  return { app: await buildApp(deps), deps, logs, collected, rescored };
}
