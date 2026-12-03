/** Un résumé par jour et par compte : tous les jeux en promo d'un coup, à l'heure choisie (heure de Paris). */
import type pg from "pg";
import type { Locale } from "../api.ts";
import { digestMessage, type DigestGroups } from "./message.ts";
import type { PushSender } from "./send.ts";

const MIN_GAP_MS = 20 * 3_600_000;
const MAX_AGE_MS = 7 * 86_400_000;
const RETRY_GAP_MS = 3_600_000;
const KINDS = ["follow", "wishlist", "taste"] as const;

export function parisHour(date: Date): number {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(date).find((p) => p.type === "hour")?.value;
  return Number(hour);
}

/**
 * L'état ACTUEL d'une alerte (al) et de son compte (a) : les alertes sont préparées au classement et envoyées plus tard.
 * Ni masquée, promo non finie, type toujours voulu et toujours vrai (suivi, ou dans la liste de souhaits).
 */
const STILL_VALID = `
  NOT EXISTS (SELECT 1 FROM game_marks m WHERE m.account_id = al.account_id AND m.appid = al.appid AND m.mark = 'hide')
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
    `SELECT DISTINCT account_id FROM alerts
     WHERE sent_at IS NULL AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.account_id = alerts.account_id AND p.enabled)
     ORDER BY account_id`);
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
      `SELECT locale, notify_hour, last_digest_at, digest_attempt_at FROM accounts
       WHERE id = $1 AND disabled_at IS NULL FOR UPDATE SKIP LOCKED`, [accountId]);
    const current = now();
    if (!account || parisHour(current) < account.notify_hour
      || (account.last_digest_at && current.getTime() - new Date(account.last_digest_at).getTime() <= MIN_GAP_MS)
      || (account.digest_attempt_at && current.getTime() - new Date(account.digest_attempt_at).getTime() < RETRY_GAP_MS)) {
      await client.query("ROLLBACK");
      return 0;
    }
    const { rows: subs } = await client.query(
      "SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE account_id = $1 AND enabled ORDER BY id", [accountId]);
    // Les alertes devenues sans objet sont closes (pas supprimées : la ligne évite de les refaire au classement).
    await client.query(
      `UPDATE alerts al SET sent_at = $2 FROM accounts a
       WHERE a.id = al.account_id AND al.account_id = $1 AND al.sent_at IS NULL AND NOT (${STILL_VALID})`,
      [accountId, current]);
    const { rows: alerts } = await client.query(
      `SELECT appid, kind, name FROM alerts WHERE account_id = $1 AND sent_at IS NULL
       ORDER BY discount_pct DESC, appid`, [accountId]);
    if (subs.length === 0 || alerts.length === 0) {
      await client.query("COMMIT"); // les alertes closes comme périmées sont gardées
      return 0;
    }
    // Un jeu présent dans plusieurs groupes n'est compté que dans le plus prioritaire.
    const groups: DigestGroups = { follow: [], wishlist: [], taste: [] };
    const placed = new Set<number>();
    for (const kind of KINDS) {
      for (const a of alerts) {
        if (a.kind === kind && !placed.has(a.appid)) { placed.add(a.appid); groups[kind].push(a.name); }
      }
    }
    const payload = digestMessage(account.locale === "en" ? "en" as Locale : "fr", groups);
    let ok = 0;
    for (const sub of subs) {
      const result = await push.send({ endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, payload);
      if (result === "sent") ok++;
      else if (result === "gone") await client.query("DELETE FROM push_subscriptions WHERE id = $1 AND account_id = $2", [sub.id, accountId]);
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
