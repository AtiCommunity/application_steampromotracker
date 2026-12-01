/** Classement d'un compte à partir du catalogue partagé : les appels à Steam d'abord, puis une seule écriture. */
import type pg from "pg";
import type { FailureReason } from "../api.ts";
import { transaction } from "../db/pool.ts";
import { keyContext } from "../security/contexts.ts";
import { decryptSecret } from "../security/secrets.ts";
import { selectCategories, selectGames } from "../selection/rank.ts";
import { loadInfos, loadOnSale, missingInfos, saveInfos } from "../catalog/store.ts";
import { fetchGameInfo } from "../steam/details.ts";
import { SteamError, SteamFormatError, SteamKeyRejected } from "../steam/errors.ts";
import type { JsonGetter } from "../steam/http.ts";
import { resolveLibrary } from "../steam/library.ts";
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";
import { COUNTRIES, SELECTION_MIN_DISCOUNT, type Country } from "../catalog/constants.ts";
import type { CatalogCollector } from "./catalog-collector.ts";

export type { FailureReason };

export type CollectResult =
  | { status: "ok"; collectionId: number }
  | { status: "failed"; reason: FailureReason }
  | { status: "skipped" };

export interface ClassifyDeps {
  pool: pg.Pool;
  http: JsonGetter;
  serverKey: string;
  encryptionKey: Buffer;
  catalog: CatalogCollector;
  now(): Date;
}

interface Account {
  id: number;
  steamid: string;
  country: Country;
  personal_key: Buffer | null;
}

class LibraryInaccessible extends Error {}

function reasonOf(error: unknown): FailureReason {
  if (error instanceof LibraryInaccessible) return "library_inaccessible";
  if (error instanceof SteamKeyRejected) return "steam_key_rejected";
  if (error instanceof SteamFormatError) return "steam_format";
  return error instanceof SteamError ? "steam_unavailable" : "internal";
}

/** La bibliothèque lue aujourd'hui, ou à défaut la dernière lue, signalée comme ancienne. */
async function readLibrary(deps: ClassifyDeps, account: Account) {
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

/** Les étiquettes des jeux possédés : celles déjà stockées, et seulement les absentes demandées à Steam. */
async function ownedInfosOf(deps: ClassifyDeps, account: Account, owned: readonly OwnedGame[]): Promise<GameInfo[]> {
  const appids = owned.map((g) => g.appid);
  const missing = await missingInfos(deps.pool, appids);
  if (missing.length > 0) {
    const fetched = await fetchGameInfo(deps.http, deps.serverKey, missing,
      { country: account.country, language: COUNTRIES[account.country] });
    await saveInfos(deps.pool, fetched.values(), deps.now());
  }
  return [...(await loadInfos(deps.pool, appids)).values()];
}

/** Une ligne par jeu : « Pour vous » dans son ordre, puis les venus des seuls classements. */
function categorized(selected: CatalogEntry[], topRated: CatalogEntry[], topDiscount: CatalogEntry[]) {
  const ids = (entries: CatalogEntry[]) => new Set(entries.map((e) => e.deal.appid));
  const [mine, rated, discounted] = [ids(selected), ids(topRated), ids(topDiscount)];
  const all = new Map([...selected, ...topRated, ...topDiscount].map((e) => [e.deal.appid, e]));
  return [...all.values()].map((entry) => ({
    appid: entry.deal.appid,
    forYou: mine.has(entry.deal.appid),
    topRated: rated.has(entry.deal.appid),
    topDiscount: discounted.has(entry.deal.appid),
  }));
}

async function classify(deps: ClassifyDeps, account: Account): Promise<CollectResult> {
  const { country } = account;
  const run = await deps.catalog.ensure(country);
  const catalog = await loadOnSale(deps.pool, country, run.weekStart);
  if (catalog.length === 0) throw new SteamFormatError("aucune promo reçue");
  const library = await readLibrary(deps, account);
  const ownedInfos = await ownedInfosOf(deps, account, library.games);
  const { games: selected, byTaste } = selectGames({
    catalog, owned: library.games, ownedInfos, minDiscount: SELECTION_MIN_DISCOUNT,
  });
  const { topRated, topDiscount } = selectCategories(
    { catalog, owned: library.games, minDiscount: SELECTION_MIN_DISCOUNT });
  const rows = categorized(selected, topRated, topDiscount);

  return transaction<CollectResult>(deps.pool, async (client) => {
    // Verrou : le compte a pu être désactivé ou supprimé pendant les appels à Steam.
    const alive = await client.query(
      "SELECT 1 FROM accounts WHERE id = $1 AND disabled_at IS NULL FOR UPDATE", [account.id]);
    if (alive.rowCount === 0) return { status: "skipped" };
    const { rows: [created] } = await client.query(
      `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [account.id, deps.now(), run.weekStart, country, library.readAt, library.stale, byTaste]);
    if (rows.length > 0) {
      await client.query(
        `INSERT INTO collection_games (collection_id, appid, rank, for_you, top_rated, top_discount)
         SELECT $1, x.appid, x.rank, x.for_you, x.top_rated, x.top_discount
         FROM unnest($2::int[], $3::int[], $4::boolean[], $5::boolean[], $6::boolean[])
           AS x(appid, rank, for_you, top_rated, top_discount)`,
        [created.id, rows.map((r) => r.appid), rows.map((_, i) => i + 1), rows.map((r) => r.forYou),
          rows.map((r) => r.topRated), rows.map((r) => r.topDiscount)]);
    }
    if (!library.stale) {
      await client.query(
        `INSERT INTO libraries (account_id, games, read_at) VALUES ($1, $2, $3)
         ON CONFLICT (account_id) DO UPDATE SET games = EXCLUDED.games, read_at = EXCLUDED.read_at`,
        [account.id, JSON.stringify(library.games), library.readAt]);
    }
    return { status: "ok", collectionId: created.id };
  });
}

export async function classifyAccount(deps: ClassifyDeps, accountId: number): Promise<CollectResult> {
  const { rows } = await deps.pool.query(
    `SELECT id, steamid, country, personal_key FROM accounts
     WHERE id = $1 AND disabled_at IS NULL`, [accountId]);
  if (!rows[0]) return { status: "skipped" };
  try {
    return await classify(deps, rows[0]);
  } catch (error) {
    const reason = reasonOf(error);
    // Sans le nom, une panne interne serait impossible à diagnostiquer ; le message reste tu.
    if (reason === "internal") console.error(`classement du compte ${accountId} : ${(error as Error)?.name}`);
    // Rien à noter si le compte a disparu entre-temps.
    await deps.pool.query(
      "INSERT INTO collection_failures (account_id, failed_at, reason) SELECT id, $2, $3 FROM accounts WHERE id = $1",
      [accountId, deps.now(), reason]);
    return { status: "failed", reason };
  }
}
