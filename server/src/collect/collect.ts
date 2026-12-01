/** Collecte d'un compte : tous les appels à Steam d'abord, puis une seule écriture. */
import type pg from "pg";
import type { FailureReason } from "../api.ts";
import { transaction } from "../db/pool.ts";
import { keyContext } from "../security/contexts.ts";
import { decryptSecret } from "../security/secrets.ts";
import { selectCategories, selectGames } from "../selection/rank.ts";
import { parisDate, weekStart } from "../selection/week.ts";
import { fetchGameInfo } from "../steam/details.ts";
import { SteamError, SteamFormatError, SteamKeyRejected } from "../steam/errors.ts";
import type { JsonGetter } from "../steam/http.ts";
import { resolveLibrary } from "../steam/library.ts";
import type { CatalogEntry, OwnedGame } from "../steam/models.ts";
import { fetchOfferStatuses } from "../steam/offers.ts";
import { COUNTRIES, type CatalogCache, type Country } from "./catalog-cache.ts";

export type { FailureReason };

export type CollectResult =
  | { status: "ok"; collectionId: number }
  | { status: "failed"; reason: FailureReason }
  | { status: "skipped" };

export interface CollectDeps {
  pool: pg.Pool;
  http: JsonGetter;
  serverKey: string;
  encryptionKey: Buffer;
  catalog: CatalogCache;
  now(): Date;
}

interface Account {
  id: number;
  steamid: string;
  country: Country;
  min_discount: number;
  personal_key: Buffer | null;
}

const VERIFY_DAYS = 28;

class LibraryInaccessible extends Error {}

function reasonOf(error: unknown): FailureReason {
  if (error instanceof LibraryInaccessible) return "library_inaccessible";
  if (error instanceof SteamKeyRejected) return "steam_key_rejected";
  if (error instanceof SteamFormatError) return "steam_format";
  return error instanceof SteamError ? "steam_unavailable" : "internal";
}

/** La bibliothèque lue aujourd'hui, ou à défaut la dernière lue, signalée comme ancienne. */
async function readLibrary(deps: CollectDeps, account: Account) {
  let personalKey: string | null = null;
  if (account.personal_key) {
    try {
      personalKey = decryptSecret(account.personal_key, deps.encryptionKey, keyContext(account.id));
    } catch {
      // La clé de chiffrement est vérifiée au démarrage : c'est la donnée stockée qui est en cause.
      console.error(`compte ${account.id} : clé personnelle stockée indéchiffrable, clé du serveur utilisée`);
    }
  }
  const result = await resolveLibrary(deps.http, deps.serverKey, personalKey, account.steamid);
  if (personalKey !== null) {
    // La condition évite de juger une clé remplacée pendant la collecte.
    await deps.pool.query("UPDATE accounts SET personal_key_invalid = $3 WHERE id = $1 AND personal_key = $2",
      [account.id, account.personal_key, result.personalKeyInvalid]);
  }
  if (result.games) return { games: result.games, readAt: deps.now(), stale: false };
  const { rows } = await deps.pool.query("SELECT games, read_at FROM libraries WHERE account_id = $1", [account.id]);
  if (!rows[0]) throw new LibraryInaccessible();
  return { games: rows[0].games as OwnedGame[], readAt: rows[0].read_at as Date, stale: true };
}

/**
 * Jeux relevés récemment, sortis du catalogue, dont Steam montre que la promo est finie.
 * Les relevés d'un autre pays ne sont pas jugés sur les prix de celui-ci.
 */
async function endedOffers(deps: CollectDeps, account: Account, catalog: CatalogEntry[], since: Date) {
  const { rows } = await deps.pool.query(
    `SELECT DISTINCT g.appid FROM collection_games g JOIN collections c ON c.id = g.collection_id
     WHERE c.account_id = $1 AND c.country = $2 AND c.collected_at >= $3 AND g.ended_at IS NULL`,
    [account.id, account.country, since]);
  const discounted = new Set(catalog.map((e) => e.deal.appid));
  const missing: number[] = rows.map((r) => r.appid).filter((appid) => !discounted.has(appid));
  const statuses = await fetchOfferStatuses(deps.http, deps.serverKey, missing,
    { country: account.country, language: COUNTRIES[account.country] });
  return missing.filter((appid) => statuses.get(appid) === "ended");
}

/** Une ligne par jeu : « Pour vous » dans son ordre, puis les venus des seuls classements. */
function categorized(selected: CatalogEntry[], topRated: CatalogEntry[], topDiscount: CatalogEntry[]) {
  const ids = (entries: CatalogEntry[]) => new Set(entries.map((e) => e.deal.appid));
  const [mine, rated, discounted] = [ids(selected), ids(topRated), ids(topDiscount)];
  const all = new Map([...selected, ...topRated, ...topDiscount].map((e) => [e.deal.appid, e]));
  return [...all.values()].map((entry) => ({
    ...entry,
    forYou: mine.has(entry.deal.appid),
    topRated: rated.has(entry.deal.appid),
    topDiscount: discounted.has(entry.deal.appid),
  }));
}

async function collect(deps: CollectDeps, account: Account): Promise<CollectResult> {
  const { country } = account;
  const catalog = await deps.catalog.get(country);
  if (catalog.length === 0) throw new SteamFormatError("aucune promo reçue");
  const library = await readLibrary(deps, account);
  const ownedInfos = await fetchGameInfo(deps.http, deps.serverKey, library.games.map((g) => g.appid),
    { country, language: COUNTRIES[country] });
  const selected = selectGames({
    catalog, owned: library.games, ownedInfos: [...ownedInfos.values()], minDiscount: account.min_discount,
  });
  const { topRated, topDiscount } = selectCategories(
    { catalog, owned: library.games, minDiscount: account.min_discount });
  const rows = categorized(selected, topRated, topDiscount);
  const since = new Date(deps.now().getTime() - VERIFY_DAYS * 86_400_000);
  const ended = await endedOffers(deps, account, catalog, since);

  return transaction<CollectResult>(deps.pool, async (client) => {
    const now = deps.now();
    // Verrou : le compte a pu être désactivé ou supprimé pendant les appels à Steam.
    const alive = await client.query(
      "SELECT 1 FROM accounts WHERE id = $1 AND disabled_at IS NULL FOR UPDATE", [account.id]);
    if (alive.rowCount === 0) return { status: "skipped" };

    const previous = await client.query(
      "SELECT id, ranked FROM collections WHERE account_id = $1 ORDER BY collected_at DESC, id DESC LIMIT 1", [account.id]);
    const seen = new Set<number>();
    if (previous.rows[0]) {
      const games = await client.query(
        "SELECT appid FROM collection_games WHERE collection_id = $1", [previous.rows[0].id]);
      for (const row of games.rows) seen.add(row.appid);
    }

    const { rows: [created] } = await client.query(
      `INSERT INTO collections (account_id, collected_at, week_start, country, min_discount,
         library_read_at, library_stale, ranked) VALUES ($1, $2, $3, $4, $5, $6, $7, true) RETURNING id`,
      [account.id, now, weekStart(parisDate(now)), country, account.min_discount, library.readAt, library.stale]);
    for (const [index, { deal, info, forYou, topRated, topDiscount }] of rows.entries()) {
      // Après une collecte sans classement, presque tous les jeux des classements paraîtraient nouveaux.
      const isNew = previous.rows[0] !== undefined && !seen.has(deal.appid) && (forYou || previous.rows[0].ranked);
      await client.query(
        `INSERT INTO collection_games (collection_id, appid, rank, name, discount_pct, final_cents,
           original_cents, formatted_price, ends_at, image_url, review_percent, review_count, is_new,
           for_you, top_rated, top_discount)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [created.id, deal.appid, index + 1, deal.name, deal.discountPct, deal.finalCents, deal.originalCents,
          deal.formattedPrice, deal.endsAt, info.imageUrl, info.reviewPercent, info.reviewCount, isNew,
          forYou, topRated, topDiscount]);
    }
    if (!library.stale) {
      await client.query(
        `INSERT INTO libraries (account_id, games, read_at) VALUES ($1, $2, $3)
         ON CONFLICT (account_id) DO UPDATE SET games = EXCLUDED.games, read_at = EXCLUDED.read_at`,
        [account.id, JSON.stringify(library.games), library.readAt]);
    }
    await client.query(
      `UPDATE collection_games g SET ended_at = $1 FROM collections c
       WHERE c.id = g.collection_id AND c.account_id = $2 AND c.country = $3 AND c.collected_at >= $4
         AND g.appid = ANY($5::int[]) AND g.ended_at IS NULL`,
      [now, account.id, country, since, ended]);
    return { status: "ok", collectionId: created.id };
  });
}

export async function collectForAccount(deps: CollectDeps, accountId: number): Promise<CollectResult> {
  const { rows } = await deps.pool.query(
    `SELECT id, steamid, country, min_discount, personal_key FROM accounts
     WHERE id = $1 AND disabled_at IS NULL`, [accountId]);
  if (!rows[0]) return { status: "skipped" };
  try {
    return await collect(deps, rows[0]);
  } catch (error) {
    const reason = reasonOf(error);
    // Sans le nom, une panne interne serait impossible à diagnostiquer ; le message reste tu.
    if (reason === "internal") console.error(`collecte du compte ${accountId} : ${(error as Error)?.name}`);
    // Rien à noter si le compte a disparu entre-temps.
    await deps.pool.query(
      "INSERT INTO collection_failures (account_id, failed_at, reason) SELECT id, $2, $3 FROM accounts WHERE id = $1",
      [accountId, deps.now(), reason]);
    return { status: "failed", reason };
  }
}
