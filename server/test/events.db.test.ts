import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { BASE, testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";
import { seedUser } from "./helpers/week-data.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts CASCADE"); });

type User = Awaited<ReturnType<typeof seedUser>>;
const cookieHeader = (u: User | null) => (u ? Object.entries(u.cookies).map(([k, v]) => `${k}=${v}`).join("; ") : "");

async function setup() {
  const { app, deps } = await testApp(db.pool);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const opened: AbortController[] = [];
  /** Ouvre un flux et rend un lecteur de messages. */
  const stream = async (who: User | null, query = "") => {
    const abort = new AbortController(); opened.push(abort);
    const res = await fetch(`${base}/api/events${query}`, { headers: { cookie: cookieHeader(who), origin: BASE }, signal: abort.signal });
    const reader = res.body!.getReader(); const decoder = new TextDecoder(); let text = "";
    const until = async (needle: string, tries = 30) => {
      for (let i = 0; i < tries && !text.includes(needle); i++) {
        const next = await Promise.race([reader.read(), new Promise<null>((r) => setTimeout(() => r(null), 50))]);
        if (next && !next.done) text += decoder.decode(next.value);
      }
      return text.includes(needle);
    };
    return { res, until, text: () => text, close: () => abort.abort() };
  };
  const close = async () => { opened.forEach((a) => a.abort()); deps.events.closeAll(); app.server.closeAllConnections(); await app.close(); };
  return { app, deps, stream, close };
}

test("le flux envoie hello avec serverTime puis un collected publié pour ce compte", async () => {
  const user = await seedUser(db.pool, "76561198000000001"); const { deps, stream, close } = await setup();
  const s = await stream(user);
  expect(s.res.headers.get("content-type")).toContain("text/event-stream");
  expect(s.res.headers.get("cache-control")).toContain("no-cache");
  expect(await s.until("event: hello")).toBe(true);
  expect(s.text()).toMatch(/"serverTime":"\d{4}-/);
  deps.events.publish({ type: "collected" }, user.id);
  expect(await s.until("event: collected")).toBe(true);
  await close();
});

test("un visiteur reçoit un collected global mais pas celui d'un compte", async () => {
  const user = await seedUser(db.pool, "76561198000000001"); const { deps, stream, close } = await setup();
  const v = await stream(null);
  await v.until("event: hello");
  deps.events.publish({ type: "collected" }, user.id);
  deps.events.publish({ type: "collected" });
  await v.until("event: collected"); await v.until("never", 4);
  expect(v.text().match(/event: collected/g)?.length).toBe(1);
  await close();
});

test("un signal d'un autre compte n'arrive pas", async () => {
  const a = await seedUser(db.pool, "76561198000000001"); const b = await seedUser(db.pool, "76561198000000002");
  const { deps, stream, close } = await setup();
  const sa = await stream(a); await sa.until("event: hello");
  deps.events.publish({ type: "collected" }, b.id);
  expect(await sa.until("event: collected", 4)).toBe(false);
  await close();
});

test("la fermeture du client désabonne", async () => {
  const user = await seedUser(db.pool, "76561198000000001"); const { deps, stream, close } = await setup();
  const s = await stream(user); await s.until("event: hello");
  expect(deps.events.size).toBe(1);
  s.close(); 
  for (let i = 0; i < 30 && deps.events.size > 0; i++) await new Promise((r) => setTimeout(r, 50));
  expect(deps.events.size).toBe(0);
  await close();
});

test("sans session, la 11e ouverture depuis la même adresse est refusée (429) ; la fermeture libère une place", async () => {
  const { stream, close } = await setup();
  const open = [];
  for (let i = 0; i < 10; i++) { const s = await stream(null); await s.until("event: hello"); open.push(s); }
  expect((await stream(null)).res.status).toBe(429);
  open[0]!.close();
  let again = 429;
  for (let i = 0; i < 40 && again === 429; i++) { await new Promise((r) => setTimeout(r, 50)); again = (await stream(null)).res.status; }
  expect(again).toBe(200);
  await close();
});

test("une session supprimée ferme le flux du compte au battement suivant", async () => {
  const user = await seedUser(db.pool, "76561198000000001");
  const { app, deps } = await testApp(db.pool, { livePingMs: 50 });
  await app.listen({ port: 0, host: "127.0.0.1" });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const abort = new AbortController();
  const res = await fetch(`${base}/api/events`, { headers: { cookie: cookieHeader(user) }, signal: abort.signal });
  const reader = res.body!.getReader();
  await reader.read();
  expect(deps.events.size).toBe(1);
  await db.pool.query("DELETE FROM sessions");
  for (let i = 0; i < 40 && deps.events.size > 0; i++) await new Promise((r) => setTimeout(r, 50));
  expect(deps.events.size).toBe(0);
  abort.abort(); deps.events.closeAll(); app.server.closeAllConnections(); await app.close();
});
