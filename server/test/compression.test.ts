import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { request } from "node:http";
import { gunzipSync } from "node:zlib";
import type pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { testApp } from "./helpers/app.ts";

// Aucune base : la page, un fichier d'assets et le flux d'un visiteur n'en lisent pas.
const pool = { query: async () => ({ rows: [] }) } as unknown as pg.Pool;
const root = mkdtempSync(join(tmpdir(), "soldes-compress-"));
const BIG_JS = `export const x = ${JSON.stringify("jeu en promotion ".repeat(2000))};\n`;
let base = "";
let close = async () => {};

beforeAll(async () => {
  mkdirSync(join(root, "assets"));
  writeFileSync(join(root, "index.html"), "<!doctype html><title>t</title>");
  writeFileSync(join(root, "assets", "app-abc.js"), BIG_JS);
  const { app, deps } = await testApp(pool, { webRoot: root });
  await app.listen({ port: 0, host: "127.0.0.1" });
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  close = async () => { deps.events.closeAll(); app.server.closeAllConnections(); await app.close(); };
});
afterAll(async () => { await close(); rmSync(root, { recursive: true, force: true }); });

/** Lecture brute : aucune décompression automatique du client. */
const get = (path: string, encoding: string) => new Promise<{ headers: Record<string, string | string[] | undefined>; body: Buffer }>((resolve, reject) => {
  request(`${base}${path}`, { headers: { "accept-encoding": encoding } }, (res) => {
    const chunks: Buffer[] = [];
    res.on("data", (c: Buffer) => chunks.push(c));
    res.on("end", () => resolve({ headers: res.headers, body: Buffer.concat(chunks) }));
  }).on("error", reject).end();
});

test("un gros fichier JS est compressé en gzip, et décompressé il est identique", async () => {
  const res = await get("/assets/app-abc.js", "gzip");
  expect(res.headers["content-encoding"]).toBe("gzip");
  const body = res.body;
  expect(body.length).toBeLessThan(BIG_JS.length / 10);
  expect(gunzipSync(body).toString()).toBe(BIG_JS);
  expect(res.headers["cache-control"]).toContain("immutable");
});

test("sans Accept-Encoding, la réponse reste brute", async () => {
  const res = await get("/assets/app-abc.js", "identity");
  expect(res.headers["content-encoding"]).toBeUndefined();
  expect(res.body.toString()).toBe(BIG_JS);
});

test("une petite réponse n'est pas compressée", async () => {
  const res = await get("/api/health", "gzip");
  expect(res.headers["content-encoding"]).toBeUndefined();
});

test("le flux /api/events n'est jamais compressé et part tout de suite", async () => {
  const abort = new AbortController();
  const res = await fetch(`${base}/api/events`, { headers: { "accept-encoding": "gzip, zstd", origin: "https://soldes.exemple.test" }, signal: abort.signal });
  expect(res.headers.get("content-type")).toContain("text/event-stream");
  expect(res.headers.get("content-encoding")).toBeNull();
  const reader = res.body!.getReader();
  const first = await Promise.race([reader.read(), new Promise<null>((r) => setTimeout(() => r(null), 2000))]);
  expect(first).not.toBeNull();
  expect(new TextDecoder().decode(first!.value)).toContain("event: hello");
  abort.abort();
});
