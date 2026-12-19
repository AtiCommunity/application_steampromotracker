/** Classement d'un compte à partir du catalogue partagé : les appels à Steam d'abord, puis une seule écriture. */
import type pg from "pg";
import type { FailureReason } from "../api.ts";
import { transaction } from "../db/pool.ts";
import { keyContext } from "../security/contexts.ts";
import { decryptSecret } from "../security/secrets.ts";
import { scoreGames } from "../selection/rank.ts";
import { lastRun, loadInfos, loadOnSale, missingInfos, saveInfos } from "../catalog/store.ts";
import { fetchGameInfo } from "../steam/details.ts";
import { SteamError, SteamFormatError, SteamKeyRejected } from "../steam/errors.ts";
import type { JsonGetter } from "../steam/http.ts";
import { resolveLibrary } from "../steam/library.ts";
import { fetchWishlist } from "../steam/wishlist.ts";
import type { CatalogEntry, GameInfo, OwnedGame } from "../steam/models.ts";
import { COUNTRIES, type Country } from "../catalog/constants.ts";
import { queueAlerts } from "./alerts.ts";
import { loadDesires } from "./desires-store.ts";
import type { CatalogSource } from "./catalog-collector.ts";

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
  catalog: CatalogSource;
  /** Mode démo : bibliothèque et liste de souhaits fictives, sans lecture chez Steam. */
  accounts?: AccountSource;
  now(): Date;
  /** Journal des durées de chaque étape (jamais de clé ni d'identifiant Steam) ; absent : rien n'est écrit. */
  log?: (line: string) => void;
  /** Horloge monotone en millisecondes, pour mesurer les étapes. */
  monotonic?: () => number;
}

/** Ce que Steam dirait d'un compte, fourni sans Steam par le mode démo (`demo/account.ts`). */
export interface AccountSource {
  library(steamid: string): OwnedGame[];
  wishlist(steamid: string): number[];
  /** Les semaines passées du compte (dans la transaction du classement), pour que son historique ne soit pas vide. */
  backfill(client: pg.PoolClient, input: BackfillInput): Promise<void>;
}

export interface BackfillInput {
  account: { id: number; country: Country };
  currentWeek: string;
  owned: readonly OwnedGame[];
  ownedInfos: readonly GameInfo[];
  readAt: Date;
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

type WishlistState = "ok" | "stale" | "private";
type Wishlist = { appids: number[] | null; state: WishlistState };

/**
 * La liste de souhaits : jamais fatale. Une réponse « inaccessible » de Steam (privée ou vide) efface la liste
 * gardée (private) ; une panne ou une forme inconnue garde l'ancienne (stale), ou private si on n'en a pas.
 */
async function readWishlist(deps: ClassifyDeps, account: Account): Promise<{ appids: number[] | null; state: WishlistState }> {
  try {
    const appids = await fetchWishlist(deps.http, deps.serverKey, account.steamid);
    return appids ? { appids, state: "ok" } : { appids: null, state: "private" };
  } catch (error) {
    // Ni message ni cause : ils pourraient porter l'adresse, donc la clé.
    console.error(`compte ${account.id} : liste de souhaits illisible (${(error as Error)?.name})`);
  }
  const { rows } = await deps.pool.query("SELECT 1 FROM wishlists WHERE account_id = $1", [account.id]);
  return { appids: null, state: rows[0] ? "stale" : "private" };
}

/** Les étiquettes des jeux possédés : celles déjà stockées, et seulement les absentes demandées à Steam. */
async function ownedInfosOf(
  deps: ClassifyDeps, account: Account, owned: readonly OwnedGame[], timer: StepTimer,
): Promise<GameInfo[]> {
  const appids = owned.map((g) => g.appid);
  const missing = await missingInfos(deps.pool, appids);
  if (missing.length > 0) {
    let lapStart = timer.now();
    const fetched = await fetchGameInfo(deps.http, deps.serverKey, missing, {
      country: account.country, language: COUNTRIES[account.country],
      onBatch: (batch, batches, size) => {
        const end = timer.now();
        timer.say(`étiquettes lot ${batch}/${batches} (${size} jeux)`, end - lapStart);
        lapStart = end;
      } });
    const saveStart = timer.now();
    await saveInfos(deps.pool, fetched.values(), deps.now());
    timer.say(`étiquettes enregistrées (${fetched.size} jeux)`, timer.now() - saveStart);
  } else {
    timer.say("étiquettes déjà connues, aucune lecture", 0);
  }
  return [...(await loadInfos(deps.pool, appids)).values()];
}

/** Mesure et écrit la durée des étapes d'un classement : « classement du compte 3 : bibliothèque (812 jeux) 1.4 s ». */
class StepTimer {
  readonly now: () => number;
  readonly #deps: ClassifyDeps;
  readonly #accountId: number;
  constructor(deps: ClassifyDeps, accountId: number) {
    this.#deps = deps;
    this.#accountId = accountId;
    this.now = deps.monotonic ?? (() => performance.now());
  }
  say(what: string, ms: number) {
    this.#deps.log?.(`classement du compte ${this.#accountId} : ${what} ${(ms / 1000).toFixed(1)} s`);
  }
  async step<T>(name: string, run: () => Promise<T> | T, detail?: (value: T) => string): Promise<T> {
    const start = this.now();
    const value = await run();
    this.say(detail ? `${name} (${detail(value)})` : name, this.now() - start);
    return value;
  }
}

/** Une ligne par jeu : « Pour vous » dans son ordre, puis les venus des seuls classements. */
async function classify(deps: ClassifyDeps, account: Account): Promise<{ result: CollectResult; weekStart: string }> {
  const { country } = account;
  const timer = new StepTimer(deps, account.id);
  const total = timer.now();
  const { run, catalog } = await timer.step("catalogue", async () => {
    const run = await deps.catalog.ensure(country);
    return { run, catalog: await loadOnSale(deps.pool, country, run.weekStart) };
  }, (v) => `${v.catalog.length} promos`);
  if (catalog.length === 0) throw new SteamFormatError("aucune promo reçue");
  // Deux lectures indépendantes chez Steam, lancées ensemble : la liste de souhaits ne lève jamais d'erreur,
  // donc un échec de la bibliothèque ne laisse aucune lecture orpheline.
  const [library, wishlist] = await Promise.all([
    timer.step("bibliothèque", () => deps.accounts
      ? { games: deps.accounts.library(account.steamid), readAt: deps.now(), stale: false }
      : readLibrary(deps, account), (v) => `${v.games.length} jeux${v.stale ? ", ancienne" : ""}`),
    timer.step("liste de souhaits", (): Wishlist | Promise<Wishlist> => deps.accounts
      ? { appids: deps.accounts.wishlist(account.steamid), state: "ok" }
      : readWishlist(deps, account), (v) => v.appids ? `${v.appids.length} jeux` : v.state),
  ]);
  const ownedInfos = await ownedInfosOf(deps, account, library.games, timer);
  const { desires, drops, follows, wishlist: namedWishlist, hidden, knownInfos } = await timer.step("envies", () =>
    loadDesires(deps.pool, {
      accountId: account.id, now: deps.now(), catalog, owned: library.games, ownedInfos, wishlist: wishlist.appids }));
  const { scores, byTaste, reasons } = await timer.step("calcul « Pour vous »", () => scoreGames({
    catalog, owned: library.games, ownedInfos, desires, drops, follows, wishlist: namedWishlist, hidden, knownInfos,
    now: deps.now() }), (v) => `${v.scores.size} jeux`);

  const saveStart = timer.now();
  const result = await transaction<CollectResult>(deps.pool, async (client) => {
    // Verrou : le compte a pu être désactivé ou supprimé pendant les appels à Steam.
    const alive = await client.query(
      "SELECT 1 FROM accounts WHERE id = $1 AND disabled_at IS NULL FOR UPDATE", [account.id]);
    if (alive.rowCount === 0) return { status: "skipped" };
    const { rows: [created] } = await client.query(
      `INSERT INTO collections (account_id, collected_at, week_start, country, library_read_at, library_stale, taste, wishlist_state)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [account.id, deps.now(), run.weekStart, country, library.readAt, library.stale, byTaste, wishlist.state]);
    // Seul le dernier classement de la semaine en cours est gardé : ceux des semaines passées ne sont jamais relus
    // (~1,3 Mo par compte et par semaine).
    await client.query("DELETE FROM account_scores WHERE account_id = $1 AND week_start <= $2", [account.id, run.weekStart]);
    const appids = [...scores.keys()];
    if (appids.length > 0) {
      await client.query(
        `INSERT INTO account_scores (account_id, week_start, appid, score, reason_kind, reason_appid, reason_name)
         SELECT $1, $2, x.appid, x.score, x.kind, x.reason_appid, x.name
         FROM unnest($3::int[], $4::float4[], $5::text[], $6::int[], $7::text[]) AS x(appid, score, kind, reason_appid, name)`,
        [account.id, run.weekStart, appids, appids.map((appid) => scores.get(appid)),
          appids.map((appid) => reasons.get(appid)?.kind ?? null), appids.map((appid) => reasons.get(appid)?.appid ?? null),
          appids.map((appid) => reasons.get(appid)?.name ?? null)]);
    }
    await deps.accounts?.backfill(client, {
      account, currentWeek: run.weekStart, owned: library.games, ownedInfos, readAt: library.readAt });
    if (!library.stale) {
      // Steam ne donne pas la date d'achat : un jeu est « acheté cette semaine-là » s'il apparaît dans la bibliothèque après la première lecture.
      const { rows: [known] } = await client.query("SELECT EXISTS (SELECT 1 FROM owned_games WHERE account_id = $1) AS known", [account.id]);
      await client.query(
        `INSERT INTO owned_games (account_id, appid, first_seen_at, baseline)
         SELECT $1, x, $3, $4 FROM unnest($2::int[]) AS x ON CONFLICT DO NOTHING`,
        [account.id, library.games.map((g) => g.appid), library.readAt, !known.known]);
      await client.query(
        `INSERT INTO libraries (account_id, games, read_at) VALUES ($1, $2, $3)
         ON CONFLICT (account_id) DO UPDATE SET games = EXCLUDED.games, read_at = EXCLUDED.read_at`,
        [account.id, JSON.stringify(library.games), library.readAt]);
    }
    if (wishlist.appids) {
      await client.query(
        `INSERT INTO wishlists (account_id, appids, read_at) VALUES ($1, $2, $3)
         ON CONFLICT (account_id) DO UPDATE SET appids = EXCLUDED.appids, read_at = EXCLUDED.read_at`,
        [account.id, wishlist.appids, deps.now()]);
    } else if (wishlist.state === "private") {
      await client.query("DELETE FROM wishlists WHERE account_id = $1", [account.id]);
    }
    return { status: "ok", collectionId: created.id };
  });
  timer.say("enregistrement", timer.now() - saveStart);
  timer.say("total", timer.now() - total);
  return { result, weekStart: run.weekStart };
}

export async function classifyAccount(deps: ClassifyDeps, accountId: number): Promise<CollectResult> {
  const { rows } = await deps.pool.query(
    `SELECT id, steamid, country, personal_key FROM accounts
     WHERE id = $1 AND disabled_at IS NULL`, [accountId]);
  if (!rows[0]) return { status: "skipped" };
  let outcome: Awaited<ReturnType<typeof classify>>;
  try {
    outcome = await classify(deps, rows[0]);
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
  if (outcome.result.status === "ok") {
    // Après la transaction : une panne d'alerte ne défait ni ne fait échouer le classement. Seul le nom est écrit.
    try {
      await queueAlerts(deps, accountId, outcome.weekStart);
    } catch (error) {
      console.error(`alertes du compte ${accountId} : préparation impossible (${(error as Error)?.name})`);
    }
  }
  return outcome.result;
}

/**
 * Recalcule « Pour vous » d'un compte à partir de ce que le serveur a déjà : dernière bibliothèque et liste de souhaits lues,
 * catalogue de la semaine, ♥, masquages et envies du moment. Aucun appel à Steam, aucune nouvelle collecte.
 * Faux si le compte n'a pas encore été classé (rien à recalculer : la collecte s'en charge).
 */
export async function rescoreAccount(deps: Pick<ClassifyDeps, "pool" | "now" | "log">, accountId: number): Promise<boolean> {
  const { pool } = deps;
  const { rows: [account] } = await pool.query(
    "SELECT a.id, a.country, l.games, w.appids FROM accounts a JOIN libraries l ON l.account_id = a.id LEFT JOIN wishlists w ON w.account_id = a.id WHERE a.id = $1 AND a.disabled_at IS NULL",
    [accountId]);
  if (!account) return false;
  const country = account.country as Country;
  const run = await lastRun(pool, country);
  if (!run) return false;
  const { rows: [latest] } = await pool.query(
    "SELECT id FROM collections WHERE account_id = $1 AND week_start = $2 ORDER BY id DESC LIMIT 1", [accountId, run.weekStart]);
  // Pas encore classé cette semaine : la collecte du compte écrira le classement entier.
  if (!latest) return false;
  const start = performance.now();
  const catalog = await loadOnSale(pool, country, run.weekStart);
  if (catalog.length === 0) return false;
  const owned = account.games as OwnedGame[];
  const ownedInfos = [...(await loadInfos(pool, owned.map((g) => g.appid))).values()];
  const { desires, drops, follows, wishlist, hidden, knownInfos } = await loadDesires(pool, {
    accountId, now: deps.now(), catalog, owned, ownedInfos, wishlist: (account.appids as number[] | null) ?? null });
  const { scores, byTaste, reasons } = scoreGames({
    catalog, owned, ownedInfos, desires, drops, follows, wishlist, hidden, knownInfos, now: deps.now() });
  const saved = await transaction<boolean>(pool, async (client) => {
    const alive = await client.query("SELECT 1 FROM accounts WHERE id = $1 AND disabled_at IS NULL FOR UPDATE", [accountId]);
    if (alive.rowCount === 0) return false;
    await client.query("DELETE FROM account_scores WHERE account_id = $1 AND week_start <= $2", [accountId, run.weekStart]);
    const appids = [...scores.keys()];
    if (appids.length > 0) {
      await client.query(
        `INSERT INTO account_scores (account_id, week_start, appid, score, reason_kind, reason_appid, reason_name)
         SELECT $1, $2, x.appid, x.score, x.kind, x.reason_appid, x.name
         FROM unnest($3::int[], $4::float4[], $5::text[], $6::int[], $7::text[]) AS x(appid, score, kind, reason_appid, name)`,
        [accountId, run.weekStart, appids, appids.map((appid) => scores.get(appid)),
          appids.map((appid) => reasons.get(appid)?.kind ?? null), appids.map((appid) => reasons.get(appid)?.appid ?? null),
          appids.map((appid) => reasons.get(appid)?.name ?? null)]);
    }
    await client.query("UPDATE collections SET taste = $2 WHERE id = $1", [latest.id, byTaste]);
    return true;
  });
  if (saved) deps.log?.(`recalcul « Pour vous » du compte ${accountId} : ${scores.size} jeux en ${((performance.now() - start) / 1000).toFixed(1)} s`);
  return saved;
}
