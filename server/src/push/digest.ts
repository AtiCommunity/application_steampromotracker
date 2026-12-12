/** Un résumé par jour et par compte : tous les jeux en promo d'un coup, à l'heure choisie (heure de Paris). */
import type pg from "pg";
import { adultClause } from "../selection/adult.ts";
import { loadGameNames } from "../catalog/game-names.ts";
import { toLocale } from "../locales.ts";
import { listCatalog } from "../routes/weeks.ts";
import { DIGEST_ORDER, SITE_ORDER, digestMessage, type DigestGroups } from "./message.ts";
import type { PushSender } from "./send.ts";

const MIN_GAP_MS = 20 * 3_600_000;
const MAX_AGE_MS = 7 * 86_400_000;
/** Jeux lus par rubrique du site : de quoi en écarter ceux déjà placés plus haut. */
const SITE_FETCH = 10;
const RETRY_GAP_MS = 3_600_000;
/** Un appareil dont l'envoi a échoué garde son message prêt : repris toutes les heures, abandonné après 24 h (le TTL du service). */
const RETRY_WINDOW_MS = 86_400_000;
/** Une session expirée n'ouvre plus rien : son appareil ne reçoit plus rien non plus. */
const liveSession = (param: number) =>
  `EXISTS (SELECT 1 FROM sessions s WHERE s.token_hash = p.session_hash AND s.expires_at > $${param})`;

export function parisHour(date: Date): number {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(date).find((p) => p.type === "hour")?.value;
  return Number(hour);
}

/**
 * L'état ACTUEL d'une alerte (al) et de son compte (a) : les alertes sont préparées au classement et envoyées plus tard.
 * Ni masquée, ni de contenu adulte (filtre du compte), promo non finie, type toujours voulu et toujours vrai (suivi, ou dans la liste de souhaits).
 */
const STILL_VALID = `
  NOT EXISTS (SELECT 1 FROM game_marks m WHERE m.account_id = al.account_id AND m.appid = al.appid AND m.mark = 'hide')
  AND NOT EXISTS (SELECT 1 FROM game_infos i WHERE i.appid = al.appid AND ${adultClause()})
  AND EXISTS (SELECT 1 FROM catalog_games cg WHERE cg.country = a.country AND cg.week_start = al.week_start
    AND cg.appid = al.appid AND cg.ended_at IS NULL)
  AND CASE al.kind
    WHEN 'follow' THEN a.notify_follow AND EXISTS (SELECT 1 FROM game_marks m
      WHERE m.account_id = al.account_id AND m.appid = al.appid AND m.mark = 'follow')
    WHEN 'wishlist' THEN a.notify_wishlist
      AND al.appid = ANY(COALESCE((SELECT w.appids FROM wishlists w WHERE w.account_id = al.account_id), '{}'))
    WHEN 'taste' THEN a.notify_taste
    ELSE false END`;

export interface DigestDeps {
  pool: pg.Pool;
  push: PushSender;
  now(): Date;
  log?(line: string): void;
}

export async function sendDigests({ pool, push, now, log }: DigestDeps): Promise<{ accounts: number; sent: number }> {
  const start = now();
  await pool.query("DELETE FROM alerts WHERE sent_at IS NULL AND created_at < $1", [new Date(start.getTime() - MAX_AGE_MS)]);
  // Les alertes envoyées ne servent plus qu'à ne pas refaire celles de la semaine en cours : on garde celle-ci.
  await pool.query(
    "DELETE FROM alerts WHERE sent_at IS NOT NULL AND week_start < (date_trunc('week', ($1::timestamptz AT TIME ZONE 'Europe/Paris'))::date - 7)",
    [start]);
  const { rows: candidates } = await pool.query(
    `SELECT DISTINCT c.account_id FROM (
       SELECT account_id FROM alerts WHERE sent_at IS NULL
       UNION SELECT id FROM accounts WHERE notify_site AND disabled_at IS NULL) c
     WHERE EXISTS (SELECT 1 FROM push_subscriptions p
       WHERE p.account_id = c.account_id AND p.enabled AND ${liveSession(1)})
     ORDER BY c.account_id`, [start]);
  await retryFailed({ pool, push, now });
  let accounts = 0;
  let sent = 0;
  for (const { account_id: id } of candidates) {
    try {
      const delivered = await digestOne({ pool, push, now }, id as number);
      if (delivered) { accounts++; sent += delivered; }
    } catch (error) {
      // Un compte en échec ne doit pas empêcher les suivants.
      log?.(`résumé du compte ${id} en échec (${error instanceof Error ? error.name : "erreur inconnue"})`);
    }
  }
  return { accounts, sent };
}

/**
 * Renvoie le nombre d'envois réussis. La ligne du compte est verrouillée : deux tours ne peuvent pas envoyer en double.
 * Le verrou est tenu pendant les envois (borné par abonnements × 10 s). Les envois sont « au moins une fois » :
 * un arrêt entre l'envoi et le COMMIT peut provoquer un nouvel envoi au tour suivant.
 */
async function digestOne({ pool, push, now }: DigestDeps, accountId: number): Promise<number> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [account] } = await client.query(
      `SELECT locale, notify_hour, notify_site, min_discount, last_digest_at, digest_attempt_at FROM accounts
       WHERE id = $1 AND disabled_at IS NULL FOR UPDATE SKIP LOCKED`, [accountId]);
    const current = now();
    if (!account || parisHour(current) < account.notify_hour
      || (account.last_digest_at && current.getTime() - new Date(account.last_digest_at).getTime() <= MIN_GAP_MS)
      || (account.digest_attempt_at && current.getTime() - new Date(account.digest_attempt_at).getTime() < RETRY_GAP_MS)) {
      await client.query("ROLLBACK");
      return 0;
    }
    const { rows: subs } = await client.query(
      `SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subscriptions p
       WHERE p.account_id = $1 AND p.enabled AND ${liveSession(2)} ORDER BY p.id`, [accountId, current]);
    // Les alertes devenues sans objet sont closes (pas supprimées : la ligne évite de les refaire au classement).
    await client.query(
      `UPDATE alerts al SET sent_at = $2 FROM accounts a
       WHERE a.id = al.account_id AND al.account_id = $1 AND al.sent_at IS NULL AND NOT (${STILL_VALID})`,
      [accountId, current]);
    const { rows: alerts } = await client.query(
      `SELECT appid, kind, name, discount_pct FROM alerts WHERE account_id = $1 AND sent_at IS NULL
       ORDER BY discount_pct DESC, appid`, [accountId]);
    if (subs.length === 0) {
      await client.query("COMMIT"); // les alertes closes comme périmées sont gardées
      return 0;
    }
    // Un jeu présent dans plusieurs groupes n'est compté que dans le plus prioritaire.
    const groups: DigestGroups = { taste: [], wishlist: [], follow: [] };
    const placed = new Set<number>();
    // Les noms des alertes sont ceux du catalogue au moment de l'alerte : on prend celui de la langue du compte quand il est connu.
    const localNames = await loadGameNames(pool, toLocale(account.locale), alerts.map((a) => a.appid as number));
    for (const kind of DIGEST_ORDER) {
      for (const a of alerts) {
        if (a.kind === kind && !placed.has(a.appid)) {
          placed.add(a.appid);
          groups[kind].push({ name: localNames.get(a.appid) ?? a.name, discount: a.discount_pct });
        }
      }
    }
    const site = account.notify_site ? await siteGroups(pool, accountId, current, account.min_discount as number, placed) : undefined;
    if (alerts.length === 0 && !site) {
      await client.query("COMMIT");
      return 0;
    }
    if (site) groups.site = site;
    const payload = digestMessage(toLocale(account.locale), groups);
    // Tous les appareils en même temps : un appareil lent ne retarde pas les autres.
    const results = await Promise.all(subs.map((sub) =>
      push.send({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, payload)));
    let ok = 0;
    for (const [i, result] of results.entries()) {
      const sub = subs[i]!;
      if (result === "sent") ok++;
      else if (result === "gone") await client.query("DELETE FROM push_subscriptions WHERE id = $1 AND account_id = $2", [sub.id, accountId]);
    }
    if (ok > 0) {
      // Les alertes sont closes : l'appareil qui a échoué garde le message pour une reprise.
      for (const [i, result] of results.entries()) {
        if (result !== "failed") continue;
        await client.query(
          "UPDATE push_subscriptions SET retry_payload = $2, retry_at = $3, retry_until = $4 WHERE id = $1",
          [subs[i]!.id, payload, new Date(current.getTime() + RETRY_GAP_MS), new Date(current.getTime() + RETRY_WINDOW_MS)]);
      }
    }
    if (ok === 0) {
      // Seules les suppressions d'abonnements gone sont gardées, avec l'essai : pas de nouvel essai avant une heure.
      await client.query("UPDATE accounts SET digest_attempt_at = $2 WHERE id = $1", [accountId, current]);
      await client.query("COMMIT");
      return 0;
    }
    await client.query("UPDATE alerts SET sent_at = $2 WHERE account_id = $1 AND sent_at IS NULL", [accountId, current]);
    await client.query("UPDATE accounts SET last_digest_at = $2, digest_attempt_at = NULL WHERE id = $1", [accountId, current]);
    await client.query("COMMIT");
    return ok;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

/** Renvoie le message déjà prêt aux appareils dont l'envoi a échoué : toutes les heures, jusqu'à l'échéance. */
async function retryFailed({ pool, push, now }: Pick<DigestDeps, "pool" | "push" | "now">): Promise<void> {
  const current = now();
  const { rows } = await pool.query(
    `SELECT p.id, p.endpoint, p.p256dh, p.auth, p.retry_payload, p.retry_until FROM push_subscriptions p
     WHERE p.retry_payload IS NOT NULL AND p.retry_at <= $1 AND p.enabled AND ${liveSession(1)}
     ORDER BY p.id`, [current]);
  await Promise.all(rows.map(async (row) => {
    const result = await push.send({ endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth }, row.retry_payload);
    if (result === "gone") {
      await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [row.id]);
    } else if (result === "sent" || current >= new Date(row.retry_until)) {
      await pool.query("UPDATE push_subscriptions SET retry_payload = NULL, retry_at = NULL, retry_until = NULL WHERE id = $1", [row.id]);
    } else {
      await pool.query("UPDATE push_subscriptions SET retry_at = $2 WHERE id = $1", [row.id, new Date(current.getTime() + RETRY_GAP_MS)]);
    }
  }));
}

/** Les rubriques du site de la semaine en cours : jusqu'à deux jeux nommés par rubrique, sans répéter un jeu déjà placé. */
async function siteGroups(pool: pg.Pool, accountId: number, current: Date, minDiscount: number,
  placed: Set<number>): Promise<NonNullable<DigestGroups["site"]> | undefined> {
  const { rows: [{ day }] } = await pool.query(
    "SELECT (date_trunc('week', ($1::timestamptz AT TIME ZONE 'Europe/Paris')))::date::text AS day", [current]);
  const site: NonNullable<DigestGroups["site"]> = {};
  for (const kind of SITE_ORDER) {
    const { total, games } = await listCatalog(pool, { kind: "account", id: accountId }, day as string, minDiscount, kind,
      { limit: SITE_FETCH, activeOnly: true });
    const fresh = games.filter((game) => !placed.has(game.appid));
    if (fresh.length === 0) continue;
    for (const game of fresh.slice(0, 2)) placed.add(game.appid);
    site[kind] = {
      games: fresh.slice(0, 2).map((game) => ({ name: game.name, discount: game.discountPct })),
      total: Math.max(0, (total ?? games.length) - (games.length - fresh.length)),
    };
  }
  return Object.keys(site).length > 0 ? site : undefined;
}
