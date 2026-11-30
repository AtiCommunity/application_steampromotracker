import { randomBytes } from "node:crypto";
import type pg from "pg";
import { buildApp, type Deps } from "../../src/app.ts";
import type { Config } from "../../src/config.ts";

export const BASE = "https://soldes.exemple.test";

export const testConfig = (): Config => ({
  baseUrl: new URL(BASE),
  databaseUrl: "postgres://inutilisee",
  steamServerKey: "FAKESERVERKEY",
  encryptionKey: randomBytes(32),
  vapid: { publicKey: "PUBLIC", privateKey: "PRIVATE", subject: BASE },
  port: 3000,
});

/** Application de test : aucune dépendance ne sort de la machine. */
export async function testApp(pool: pg.Pool, over: Partial<Deps> = {}) {
  const logs: string[] = [];
  const collected: number[] = [];
  const deps: Deps = {
    config: testConfig(),
    pool,
    http: { getJson: async () => ({}) },
    fetch: async () => { throw new TypeError("réseau interdit en test"); },
    push: { send: async () => "sent" },
    collectSoon: (id) => { collected.push(id); },
    now: () => new Date(),
    logStream: { write: (line) => { logs.push(line); } },
    ...over,
  };
  return { app: await buildApp(deps), deps, logs, collected };
}
