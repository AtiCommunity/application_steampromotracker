import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { Scheduler } from "../src/collect/scheduler.ts";
import { sendDigests } from "../src/push/digest.ts";
import type { PushSender, PushTarget } from "../src/push/send.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });
beforeEach(async () => { await db.pool.query("TRUNCATE accounts, catalog_games, catalog_runs, game_infos, game_names CASCADE"); });

// 2026-12-01 : heure d'hiver, Paris = UTC+1.
const NOON = new Date("2026-12-01T11:00:00Z"); // 12 h à Paris
const MORNING = new Date("2026-12-01T06:00:00Z"); // 7 h à Paris

async function account(steamid: string, locale = "fr", hour = 9) {
  const { rows } = await db.pool.query(
    "INSERT INTO accounts (steamid, locale, notify_hour) VALUES ($1, $2, $3) RETURNING id", [steamid, locale, hour]);
  return rows[0].id as number;
}
async function subscribe(id: number, endpoint: string) {
  const hash = Buffer.from(`${id}-${endpoint}`.padEnd(32, "x").slice(0, 32));
  await db.pool.query("INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES ($1, $2, $3, $4)",
    [hash, id, NOON, new Date("2027-01-01")]);
  await db.pool.query(
    "INSERT INTO push_subscriptions (account_id, session_hash, endpoint, p256dh, auth, created_at) VALUES ($1, $2, $3, 'p', 'a', $4)",
    [id, hash, endpoint, NOON]);
}
// Le catalogue de la semaine, où l'alerte est encore valable ; une alerte est un suivi, sauf mention contraire.
async function catalog(appid: number) {
  let { rows: [run] } = await db.pool.query("SELECT id FROM catalog_runs LIMIT 1");
  if (!run) ({ rows: [run] } = await db.pool.query(
    "INSERT INTO catalog_runs (country, week_start, collected_at) VALUES ('FR', '2026-11-30', $1) RETURNING id", [NOON]));
  await db.pool.query(
    `INSERT INTO catalog_games (country, week_start, appid, name, search_name, discount_pct, best_discount_pct, final_cents,
       original_cents, formatted_price, first_run_id, last_run_id, first_seen_at)
     VALUES ('FR', '2026-11-30', $1, $2, $2, 50, 50, 400, 800, '4,00€', $3, $3, $4) ON CONFLICT DO NOTHING`,
    [appid, `Jeu ${appid}`, run.id, NOON]);
  // Les rubriques du site lisent aussi les infos du jeu.
  await db.pool.query(
    "INSERT INTO game_infos (appid, tag_ids, review_percent, review_count, quality, is_game, read_at) VALUES ($1, '{}', 90, 500, 0.8, true, $2) ON CONFLICT DO NOTHING",
    [appid, NOON]);
}
async function alert(id: number, appid: number, kind = "follow", name = `Jeu ${appid}`, created = NOON) {
  await catalog(appid);
  if (kind === "follow") {
    await db.pool.query("INSERT INTO game_marks (account_id, appid, mark, name, created_at) VALUES ($1, $2, 'follow', $3, $4) ON CONFLICT DO NOTHING",
      [id, appid, name, NOON]);
  } else if (kind === "wishlist") {
    await db.pool.query(
      `INSERT INTO wishlists (account_id, appids, read_at) VALUES ($1, ARRAY[$2::int], $3)
       ON CONFLICT (account_id) DO UPDATE SET appids = wishlists.appids || $2::int`, [id, appid, NOON]);
    await db.pool.query("UPDATE accounts SET notify_wishlist = true WHERE id = $1", [id]);
  } else {
    await db.pool.query("UPDATE accounts SET notify_taste = true WHERE id = $1", [id]);
  }
  await db.pool.query(
    "INSERT INTO alerts (account_id, appid, kind, week_start, discount_pct, name, created_at) VALUES ($1, $2, $3, '2026-11-30', 50, $4, $5)",
    [id, appid, kind, name, created]);
}

function fake(result: Record<string, "sent" | "gone" | "failed"> = {}) {
  const calls: [PushTarget, { title: string; body: string; url: string }][] = [];
  const push: PushSender = { send: async (t, p) => (calls.push([t, JSON.parse(p)]), result[t.endpoint] ?? "sent") };
  return { push, calls };
}
const run = (push: PushSender, now = NOON) => sendDigests({ pool: db.pool, push, now: () => now });
const unsent = async () => Number((await db.pool.query("SELECT count(*) FROM alerts WHERE sent_at IS NULL")).rows[0].count);
const digestAt = async (id: number) => (await db.pool.query("SELECT last_digest_at FROM accounts WHERE id = $1", [id])).rows[0].last_digest_at;
const A = "https://fcm.googleapis.com/a";

test("avant l'heure choisie : rien ; après : un message pour toutes les alertes", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await alert(id, 1); await alert(id, 2, "wishlist");
  const { push, calls } = fake();
  expect(await run(push, MORNING)).toEqual({ accounts: 0, sent: 0 });
  expect(calls).toHaveLength(0);
  expect(await run(push)).toEqual({ accounts: 1, sent: 1 });
  expect(calls).toHaveLength(1);
  expect(calls[0]![1]).toEqual({ title: "Steam Promo Tracker", body: "❤️ Liste de souhaits : Jeu 2 −50 %\n⭐ Suivis : Jeu 1 −50 %", url: "/?categorie=mes-envies" });
  expect(await unsent()).toBe(0);
  expect(await digestAt(id)).toEqual(NOON);
});

test("deuxième tour le même jour : rien", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await alert(id, 1);
  const { push, calls } = fake();
  await run(push);
  await alert(id, 2);
  await run(push, new Date("2026-12-01T15:00:00Z"));
  expect(calls).toHaveLength(1);
  expect(await unsent()).toBe(1);
});

test("deux tours simultanés : un seul envoi", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await alert(id, 1);
  const { push, calls } = fake();
  await Promise.all([run(push), run(push)]);
  expect(calls).toHaveLength(1);
});

test("un jeu suivi, en envies et dans les goûts n'est compté qu'une fois", async () => {
  const id = await account("1");
  await subscribe(id, A);
  for (const kind of ["follow", "wishlist", "taste"]) await alert(id, 1, kind, "Hades");
  await alert(id, 2, "taste", "Celeste");
  const { push, calls } = fake();
  await run(push);
  expect(calls[0]![1].body).toBe("🎯 Pour vous : Hades −50 %, Celeste −50 %");
  expect(await unsent()).toBe(0);
});

test("sans abonnement : rien envoyé, alertes gardées", async () => {
  const id = await account("1");
  await alert(id, 1);
  const { push, calls } = fake();
  expect(await run(push)).toEqual({ accounts: 0, sent: 0 });
  expect(calls).toHaveLength(0);
  expect(await unsent()).toBe(1);
  expect(await digestAt(id)).toBeNull();
});

test("abonnement gone supprimé ; l'autre reçoit et les alertes sont envoyées", async () => {
  const id = await account("1");
  await subscribe(id, "https://fcm.googleapis.com/gone");
  await subscribe(id, "https://fcm.googleapis.com/ok");
  await alert(id, 1);
  await run(fake({ "https://fcm.googleapis.com/gone": "gone" }).push);
  const { rows } = await db.pool.query("SELECT endpoint FROM push_subscriptions");
  expect(rows.map((r) => r.endpoint)).toEqual(["https://fcm.googleapis.com/ok"]);
  expect(await unsent()).toBe(0);
});

test("seul abonnement gone : supprimé, alertes gardées", async () => {
  const id = await account("1");
  await subscribe(id, "https://fcm.googleapis.com/gone");
  await alert(id, 1);
  await run(fake({ "https://fcm.googleapis.com/gone": "gone" }).push);
  expect((await db.pool.query("SELECT 1 FROM push_subscriptions")).rowCount).toBe(0);
  expect(await unsent()).toBe(1);
  expect(await digestAt(id)).toBeNull();
});

test("tous failed : alertes intactes, last_digest_at inchangé, essai noté, pause d'une heure", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await alert(id, 1);
  const failing = fake({ [A]: "failed" });
  expect(await run(failing.push)).toEqual({ accounts: 0, sent: 0 });
  expect(await unsent()).toBe(1);
  expect(await digestAt(id)).toBeNull();
  expect((await db.pool.query("SELECT digest_attempt_at FROM accounts")).rows[0].digest_attempt_at).toEqual(NOON);
  expect((await db.pool.query("SELECT 1 FROM push_subscriptions")).rowCount).toBe(1);
  expect(failing.calls).toHaveLength(1);
  expect(await run(failing.push, new Date(NOON.getTime() + 59 * 60_000))).toEqual({ accounts: 0, sent: 0 });
  expect(failing.calls).toHaveLength(1);
  expect(await run(fake().push, new Date(NOON.getTime() + 3_600_000))).toEqual({ accounts: 1, sent: 1 });
});

describe("alertes périmées entre le classement et l'envoi", () => {
  const stale = async (change: (id: number) => Promise<unknown>) => {
    const id = await account("1");
    await subscribe(id, A);
    await alert(id, 1, "follow", "Périmé");
    await alert(id, 2, "follow", "Valable");
    await change(id);
    const { push, calls } = fake();
    expect(await run(push)).toEqual({ accounts: 1, sent: 1 });
    expect(calls[0]![1].body).toBe("⭐ Suivis : Valable −50 %");
    expect(await unsent()).toBe(0);
  };
  const alone = async (kind: string, change: (id: number) => Promise<unknown>) => {
    const id = await account("1");
    await subscribe(id, A);
    await alert(id, 1, kind);
    await change(id);
    const { push, calls } = fake();
    expect(await run(push)).toEqual({ accounts: 0, sent: 0 });
    expect(calls).toHaveLength(0);
    expect(await unsent()).toBe(0);
    expect(await digestAt(id)).toBeNull();
  };
  test("masqué après coup", () => stale((id) => db.pool.query("UPDATE game_marks SET mark = 'hide' WHERE account_id = $1 AND appid = 1", [id])));
  test("plus suivi", () => stale((id) => db.pool.query("DELETE FROM game_marks WHERE account_id = $1 AND appid = 1", [id])));
  test("promo finie", () => stale(() => db.pool.query("UPDATE catalog_games SET ended_at = now() WHERE appid = 1")));
  test("contenu adulte, filtre actif : alerte périmée", () => stale(async () => {
    await db.pool.query("INSERT INTO game_infos (appid, tag_ids, review_count, quality, is_game, read_at) VALUES (1, '{12095}', 0, 0, true, now()) ON CONFLICT (appid) DO UPDATE SET tag_ids = '{12095}'");
  }));
  test("contenu adulte, filtre coupé : alerte envoyée", async () => {
    const id = await account("1");
    await subscribe(id, A);
    await alert(id, 1, "follow", "Adulte");
    await db.pool.query("INSERT INTO game_infos (appid, tag_ids, review_count, quality, is_game, read_at) VALUES (1, '{12095}', 0, 0, true, now()) ON CONFLICT (appid) DO UPDATE SET tag_ids = '{12095}'");
    await db.pool.query("UPDATE accounts SET hide_adult = false WHERE id = $1", [id]);
    expect(await run(fake().push)).toEqual({ accounts: 1, sent: 1 });
  });
  test("type suivis coupé : rien à envoyer", () => alone("follow", (id) => db.pool.query("UPDATE accounts SET notify_follow = false WHERE id = $1", [id])));
  test("type envies coupé : rien à envoyer", () => alone("wishlist", (id) => db.pool.query("UPDATE accounts SET notify_wishlist = false WHERE id = $1", [id])));
  test("type goûts coupé : rien à envoyer", () => alone("taste", (id) => db.pool.query("UPDATE accounts SET notify_taste = false WHERE id = $1", [id])));
  test("retiré de la liste de souhaits : rien à envoyer", () => alone("wishlist", (id) => db.pool.query("DELETE FROM wishlists WHERE account_id = $1", [id])));
  test("seule alerte masquée : rien à envoyer", () => alone("taste", (id) => db.pool.query(
    "INSERT INTO game_marks (account_id, appid, mark, name, created_at) VALUES ($1, 1, 'hide', 'x', now())", [id])));
});

describe("rubriques du site", () => {
  test("désactivées par défaut : sans alerte, rien n'est envoyé", async () => {
    const id = await account("1");
    await subscribe(id, A);
    for (const appid of [1, 2, 3]) await catalog(appid);
    const { push, calls } = fake();
    expect(await run(push)).toEqual({ accounts: 0, sent: 0 });
    expect(calls).toHaveLength(0);
  });

  test("activées : un message avec les rubriques, sans alerte", async () => {
    const id = await account("1");
    await subscribe(id, A);
    for (const appid of [1, 2, 3, 4]) await catalog(appid);
    await db.pool.query("UPDATE accounts SET notify_site = true WHERE id = $1", [id]);
    const { push, calls } = fake();
    expect(await run(push)).toEqual({ accounts: 1, sent: 1 });
    const body = calls[0]![1].body;
    expect(body).toMatch(/^🆕 Nouveautés : Jeu \d −50 %, Jeu \d −50 %, \+2$/m);
    expect(calls[0]![1].url).toBe("/?categorie=nouveautes");
    // Un seul message par jour.
    expect(await run(push, new Date(NOON.getTime() + 3_600_000))).toEqual({ accounts: 0, sent: 0 });
  });

  test("un jeu déjà dans une rubrique personnelle n'est pas répété", async () => {
    const id = await account("1");
    await subscribe(id, A);
    await alert(id, 1, "follow");
    await catalog(2);
    await db.pool.query("UPDATE accounts SET notify_site = true WHERE id = $1", [id]);
    const { push, calls } = fake();
    await run(push);
    const lines = calls[0]![1].body.split("\n");
    expect(lines[0]).toBe("⭐ Suivis : Jeu 1 −50 %");
    expect(lines.filter((l) => l.includes("Jeu 1 "))).toHaveLength(1);
    expect(lines.some((l) => l.startsWith("🆕 Nouveautés : Jeu 2 −50 %"))).toBe(true);
  });
});

test("alertes envoyées : seules celles d'avant la semaine précédente sont purgées", async () => {
  const id = await account("1");
  const sentAlert = (appid: number, week: string) => db.pool.query(
    "INSERT INTO alerts (account_id, appid, kind, week_start, discount_pct, name, created_at, sent_at) VALUES ($1, $2, 'follow', $3, 50, 'x', $4, $4)",
    [id, appid, week, NOON]);
  await sentAlert(1, "2026-11-30"); await sentAlert(2, "2026-11-23"); await sentAlert(3, "2026-11-16");
  await run(fake().push);
  expect((await db.pool.query("SELECT appid FROM alerts ORDER BY appid")).rows).toEqual([{ appid: 1 }, { appid: 2 }]);
});

test("compte sans abonnement : pas candidat, ses alertes restent", async () => {
  const id = await account("1");
  await alert(id, 1);
  expect(await run(fake().push)).toEqual({ accounts: 0, sent: 0 });
  expect(await unsent()).toBe(1);
});

test("message en anglais pour un compte en", async () => {
  const id = await account("1", "en");
  await subscribe(id, A);
  await alert(id, 1, "taste", "Hades");
  const { push, calls } = fake();
  await run(push);
  expect(calls[0]![1]).toEqual({ title: "Steam Promo Tracker", body: "🎯 For you: Hades −50%", url: "/?categorie=pour-vous" });
});

test("deux noms puis « +N » ; url envies sans suivis", async () => {
  const id = await account("1");
  await subscribe(id, A);
  for (let i = 1; i <= 5; i++) await alert(id, i, "wishlist");
  const { push, calls } = fake();
  await run(push);
  expect(calls[0]![1].body).toBe("❤️ Liste de souhaits : Jeu 1 −50 %, Jeu 2 −50 %, +3");
  expect(calls[0]![1].url).toBe("/?categorie=mes-envies");
});

test("session expirée : son appareil ne reçoit rien, l'alerte attend", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await db.pool.query("UPDATE sessions SET expires_at = $1", [new Date(NOON.getTime() - 1000)]);
  await alert(id, 1);
  const { push, calls } = fake();
  expect(await run(push)).toEqual({ accounts: 0, sent: 0 });
  expect(calls).toHaveLength(0);
  expect(await unsent()).toBe(1);
});

test("un appareil en échec garde son message et le reçoit à la reprise, les autres pas deux fois", async () => {
  const id = await account("1");
  const B = "https://fcm.googleapis.com/b";
  await subscribe(id, A);
  await subscribe(id, B);
  await alert(id, 1);
  expect(await run(fake({ [B]: "failed" }).push)).toEqual({ accounts: 1, sent: 1 });
  expect(await unsent()).toBe(0);
  const queued = (await db.pool.query("SELECT endpoint, retry_payload IS NOT NULL AS queued FROM push_subscriptions ORDER BY id")).rows;
  expect(queued).toEqual([{ endpoint: A, queued: false }, { endpoint: B, queued: true }]);
  const early = fake();
  await run(early.push, new Date(NOON.getTime() + 30 * 60_000));
  expect(early.calls).toHaveLength(0);
  const later = fake();
  await run(later.push, new Date(NOON.getTime() + 3_600_000));
  expect(later.calls.map(([t]) => t.endpoint)).toEqual([B]);
  expect(later.calls[0]![1].body).toBe("⭐ Suivis : Jeu 1 −50 %");
  expect((await db.pool.query("SELECT 1 FROM push_subscriptions WHERE retry_payload IS NOT NULL")).rowCount).toBe(0);
});

test("reprise : abandonnée au bout de 24 h, appareil disparu retiré", async () => {
  const id = await account("1");
  const [B, C] = ["https://fcm.googleapis.com/b", "https://fcm.googleapis.com/c"];
  await subscribe(id, A);
  await subscribe(id, B);
  await subscribe(id, C);
  await alert(id, 1);
  await run(fake({ [B]: "failed", [C]: "failed" }).push);
  const hour = (n: number) => new Date(NOON.getTime() + n * 3_600_000);
  await run(fake({ [B]: "failed", [C]: "gone" }).push, hour(1));
  expect((await db.pool.query("SELECT endpoint FROM push_subscriptions ORDER BY id")).rows.map((r) => r.endpoint)).toEqual([A, B]);
  const still = fake({ [B]: "failed" });
  await run(still.push, hour(2));
  expect(still.calls).toHaveLength(1);
  await run(fake({ [B]: "failed" }).push, hour(25));
  expect((await db.pool.query("SELECT 1 FROM push_subscriptions WHERE retry_payload IS NOT NULL")).rowCount).toBe(0);
});

test("tous les appareils sont servis en même temps", async () => {
  const id = await account("1");
  for (const name of ["a", "b", "c"]) await subscribe(id, `https://fcm.googleapis.com/${name}`);
  await alert(id, 1);
  let active = 0;
  let peak = 0;
  const push: PushSender = {
    send: async () => { active++; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 20)); active--; return "sent"; },
  };
  expect(await run(push)).toEqual({ accounts: 1, sent: 3 });
  expect(peak).toBe(3);
});

test("alertes non envoyées de plus de 7 jours supprimées", async () => {
  const id = await account("1");
  await alert(id, 1, "follow", "Vieux", new Date("2026-11-20T10:00:00Z"));
  await alert(id, 2, "follow", "Récent", new Date("2026-11-29T10:00:00Z"));
  await run(fake().push, MORNING);
  expect((await db.pool.query("SELECT name FROM alerts")).rows).toEqual([{ name: "Récent" }]);
});

test("un compte n'est jamais notifié des alertes d'un autre", async () => {
  const a = await account("1"); const b = await account("2");
  await subscribe(a, A); await subscribe(b, "https://fcm.googleapis.com/b");
  await alert(a, 1, "follow", "PourA"); await alert(b, 2, "follow", "PourB");
  const { push, calls } = fake();
  await run(push);
  expect(Object.fromEntries(calls.map(([t, p]) => [t.endpoint, p.body])))
    .toEqual({ [A]: "⭐ Suivis : PourA −50 %", "https://fcm.googleapis.com/b": "⭐ Suivis : PourB −50 %" });
});

test("le planificateur appelle digests à chaque tour, même si elle échoue", async () => {
  let calls = 0;
  const logs: string[] = [];
  const scheduler = new Scheduler({
    pool: db.pool, now: () => NOON, log: (l) => logs.push(l), collect: async () => {},
    digests: async () => { calls++; throw new Error("boom"); },
  });
  await scheduler.tick(); await scheduler.tick();
  expect(calls).toBe(2);
  expect(logs.some((l) => l.includes("résumés"))).toBe(true);
});

const sendsAt = async (iso: string, lastDigest: string | null = null) => {
  const id = await account("9", "fr", 9);
  await subscribe(id, A);
  await alert(id, 1);
  if (lastDigest) await db.pool.query("UPDATE accounts SET last_digest_at = $2 WHERE id = $1", [id, lastDigest]);
  const { push, calls } = fake();
  await run(push, new Date(iso));
  return calls.length === 1;
};

test.each([
  ["hiver : 8 h à Paris, trop tôt", "2026-12-01T07:30:00Z", false],
  ["hiver : 9 h à Paris, envoie", "2026-12-01T08:30:00Z", true],
  ["hiver : exactement l'heure choisie", "2026-12-01T08:00:00Z", true],
  ["été : 8 h à Paris, trop tôt", "2026-07-01T06:30:00Z", false],
  ["été : 9 h à Paris, envoie", "2026-07-01T07:30:00Z", true],
])("fuseau de Paris, %s", async (_name, iso, expected) => {
  expect(await sendsAt(iso)).toBe(expected);
});

test.each([
  ["moins de 20 h après", "2026-11-30T20:01:00Z", false],
  ["exactement 20 h après : rien", "2026-11-30T19:00:00Z", false],
  ["plus de 20 h après : envoie", "2026-11-30T18:59:00Z", true],
])("seuil de 20 h, %s", async (_name, last, expected) => {
  // maintenant : 2026-12-01T15:00Z (16 h à Paris)
  expect(await sendsAt("2026-12-01T15:00:00Z", last)).toBe(expected);
});

test("un jeu suivi, en envies et goûts : groupe goûts, url goûts, toutes les lignes envoyées", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await alert(id, 5, "taste", "Taste");
  for (const kind of ["follow", "wishlist", "taste"]) await alert(id, 1, kind, "Hades");
  const { push, calls } = fake();
  await run(push);
  expect(calls[0]![1].url).toBe("/?categorie=pour-vous");
  expect(calls[0]![1].body).toBe("🎯 Pour vous : Hades −50 %, Taste −50 %");
  expect((await db.pool.query("SELECT count(*) FROM alerts WHERE sent_at = $1", [NOON])).rows[0].count).toBe(4);
});

test("plus de 3 jeux avec doublons : « +N » compte chaque jeu une fois", async () => {
  const id = await account("1");
  await subscribe(id, A);
  for (let i = 1; i <= 5; i++) { await alert(id, i, "follow"); await alert(id, i, "wishlist"); await alert(id, i, "taste"); }
  const { push, calls } = fake();
  await run(push);
  expect(calls[0]![1].body).toBe("🎯 Pour vous : Jeu 1 −50 %, Jeu 2 −50 %, +3");
  expect(await unsent()).toBe(0);
});

test("un compte en échec n'empêche pas le suivant", async () => {
  const a = await account("1"); const b = await account("2");
  await subscribe(a, A); await subscribe(b, "https://fcm.googleapis.com/b");
  await alert(a, 1); await alert(b, 2);
  const logs: string[] = [];
  const push: PushSender = { send: async (t) => { if (t.endpoint === A) throw new Error("secret"); return "sent"; } };
  expect(await sendDigests({ pool: db.pool, push, now: () => NOON, log: (l) => logs.push(l) })).toEqual({ accounts: 1, sent: 1 });
  expect(await unsent()).toBe(1);
  expect(logs).toHaveLength(1);
  expect(logs[0]).toContain("Error");
  expect(logs[0]).not.toContain("secret");
});

test("un compte désactivé ne reçoit rien", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await alert(id, 1);
  await db.pool.query("UPDATE accounts SET disabled_at = $2 WHERE id = $1", [id, NOON]);
  const { push, calls } = fake();
  expect(await run(push)).toEqual({ accounts: 0, sent: 0 });
  expect(calls).toHaveLength(0);
  expect(await unsent()).toBe(1);
});

test("un appareil désactivé ne reçoit rien, les autres si", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await subscribe(id, "https://fcm.googleapis.com/b");
  await db.pool.query("UPDATE push_subscriptions SET enabled = false WHERE endpoint = $1", [A]);
  await alert(id, 1);
  const { push, calls } = fake();
  expect(await run(push)).toEqual({ accounts: 1, sent: 1 });
  expect(calls.map(([target]) => target.endpoint)).toEqual(["https://fcm.googleapis.com/b"]);
});

test("tous les appareils désactivés : pas d'envoi, l'alerte attend", async () => {
  const id = await account("1");
  await subscribe(id, A);
  await db.pool.query("UPDATE push_subscriptions SET enabled = false");
  await alert(id, 1);
  const { push, calls } = fake();
  expect(await run(push)).toEqual({ accounts: 0, sent: 0 });
  expect(calls).toHaveLength(0);
  expect(await unsent()).toBe(1);
});

test("le résumé est écrit dans la langue du compte, avec le nom du jeu dans cette langue quand il est connu", async () => {
  const id = await account("1", "de");
  await subscribe(id, A);
  await alert(id, 1); await alert(id, 2);
  await db.pool.query("INSERT INTO game_names (appid, language, name, read_at) VALUES (1, 'german', 'Spiel Eins', $1)", [NOON]);
  const { push, calls } = fake();
  await run(push);
  expect(calls[0]![1].body).toBe("⭐ Gefolgt: Spiel Eins −50\u00a0%, Jeu 2 −50\u00a0%");
});
