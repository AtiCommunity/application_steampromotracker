/** Commandes d'administration : docker compose exec server node src/admin.ts <commande>. */
import { randomBytes } from "node:crypto";
import type pg from "pg";
import { generateVAPIDKeys } from "web-push";
import { disableAccount, enableAccount, listAccounts } from "./accounts/accounts.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool } from "./db/pool.ts";
import { describeError } from "./describe-error.ts";
import { testMessage } from "./push/message.ts";
import { webPushSender, type PushSender } from "./push/send.ts";
import { loadInfos, loadOnSale } from "./catalog/store.ts";
import { loadDesires } from "./collect/desires-store.ts";
import { scoreGames } from "./selection/rank.ts";
import type { Country } from "./api.ts";
import type { OwnedGame } from "./steam/models.ts";
import { resetEncryptionKey } from "./security/key-check.ts";
import { randomToken } from "./security/secrets.ts";
import { LOW_PRIORITY_SHARE, parseDailyLimit, SteamBudget } from "./steam/budget.ts";
import { createAdminLink, LINK_DAYS } from "./stats/access.ts";

const USAGE = `Usage : node src/admin.ts <commande>
  admin:link   (lien d'accès aux statistiques, à usage unique, valable 10 jours)
  account:list   account:disable <id>   account:enable <id>
  diagnose:foryou   (les 50 premiers jeux de « Pour vous » : taille et recouvrement entre comptes, sans appel à Steam)
  diagnose:foryou <id du compte>   (les 20 premiers jeux recalculés, avec chaque composante du score et la raison, sans appel à Steam)
  steam:calls   (appels à Steam des 7 derniers jours, par usage, et plafond du jour)
  push:test <id du compte>   (notification de test à tous ses appareils)
  key:reset --confirm   (ENCRYPTION_KEY perdue : efface les clés personnelles)
  secrets      (lignes à ajouter à .env : ne les affichez pas, redirigez-les)`;

const ID = /^[1-9]\d{0,14}$/;
export function secretLines(): string[] {
  const vapid = generateVAPIDKeys();
  return [
    `ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`,
    `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
    `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
    `POSTGRES_PASSWORD=${randomToken()}`,
  ];
}

async function sendTestToAccount(pool: pg.Pool, push: PushSender, id: number, log: (line: string) => void) {
  const { rows } = await pool.query(
    `SELECT s.id, s.endpoint, s.p256dh, s.auth, a.locale FROM push_subscriptions s JOIN accounts a ON a.id = s.account_id
     WHERE s.account_id = $1 AND a.disabled_at IS NULL ORDER BY s.id`, [id]);
  if (rows.length === 0) {
    log("Aucun appareil abonné pour ce compte.");
    return 1;
  }
  const counts = { sent: 0, failed: 0, gone: 0 };
  for (const { id: subscription, locale, ...target } of rows) {
    const result = await push.send(target, testMessage(locale === "en" ? "en" : "fr"));
    counts[result]++;
    if (result === "gone") await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription]);
  }
  log(`Envoyées : ${counts.sent}, en échec : ${counts.failed}, abonnements morts supprimés : ${counts.gone}.`);
  return counts.sent === rows.length ? 0 : 1;
}

/** Lit seulement la base : jamais de nom, de SteamID ni d'appel à Steam. */
async function diagnoseForYou(pool: pg.Pool, log: (line: string) => void) {
  const { rows } = await pool.query(
    `SELECT a.id, coalesce(jsonb_array_length(l.games), 0)::int AS owned,
       coalesce((SELECT count(*) FROM jsonb_array_elements(l.games) g
                 WHERE (g->>'playtimeMinutes')::numeric > 0), 0)::int AS played,
       c.week_start, c.taste
     FROM accounts a
     LEFT JOIN libraries l ON l.account_id = a.id
     LEFT JOIN LATERAL (SELECT week_start, taste FROM collections WHERE account_id = a.id ORDER BY collected_at DESC, id DESC LIMIT 1) c ON true
     WHERE a.disabled_at IS NULL ORDER BY a.id`);
  const lists = new Map<number, Set<number>>();
  for (const r of rows) {
    if (r.week_start === null) {
      log(`compte ${r.id} : aucune liste`);
      continue;
    }
    const games = await pool.query(
      "SELECT appid FROM account_scores WHERE account_id = $1 AND week_start = $2 ORDER BY score DESC, appid LIMIT 50",
      [r.id, r.week_start]);
    const set = new Set<number>(games.rows.map((g) => Number(g.appid)));
    lists.set(r.id, set);
    log(`compte ${r.id} : ${r.owned} jeux possédés, ${r.played} avec du temps de jeu, « Pour vous » (les 50 premiers) : ${set.size} jeux, goûts : ${r.taste ? "oui" : "non"}`);
  }
  const ids = [...lists.keys()];
  for (const [i, a] of ids.entries()) {
    for (const b of ids.slice(i + 1)) {
      const [x, y] = [lists.get(a)!, lists.get(b)!];
      const common = [...x].filter((appid) => y.has(appid)).length;
      log(`comptes ${a} et ${b} : ${common} jeux communs sur ${Math.min(x.size, y.size)}`);
    }
  }
}

const DETAIL_SIZE = 20;
const fixed = (n: number) => n.toFixed(3);

/**
 * Recalcule « Pour vous » d'un compte à partir de ce que la base garde (bibliothèque, marques, catalogue de la
 * dernière semaine classée) et montre chaque composante du score : de quoi régler les poids. Sans appel à Steam ;
 * les jeux ne sont désignés que par leur identifiant.
 */
async function diagnoseAccount(pool: pg.Pool, id: number, log: (line: string) => void, now: Date): Promise<number> {
  const { rows: [account] } = await pool.query("SELECT country FROM accounts WHERE id = $1", [id]);
  const { rows: [library] } = await pool.query("SELECT games FROM libraries WHERE account_id = $1", [id]);
  const { rows: [last] } = await pool.query(
    "SELECT to_char(week_start, 'YYYY-MM-DD') AS week FROM collections WHERE account_id = $1 ORDER BY collected_at DESC, id DESC LIMIT 1", [id]);
  if (!account || !library || !last) {
    log("Compte inconnu, ou sans bibliothèque ni liste déjà classée.");
    return 1;
  }
  const owned = library.games as OwnedGame[];
  const catalog = await loadOnSale(pool, account.country as Country, last.week);
  const ownedInfos = [...(await loadInfos(pool, owned.map((g) => g.appid))).values()];
  const desired = await loadDesires(pool, { accountId: id, now, catalog, owned, ownedInfos, wishlist: null });
  const { scores, byTaste, reasons, parts } = scoreGames({
    catalog, owned, ownedInfos, desires: desired.desires, drops: desired.drops, follows: desired.follows,
    wishlist: desired.wishlist, hidden: desired.hidden, knownInfos: desired.knownInfos, now });
  log(`compte ${id} : semaine ${last.week}, ${catalog.length} jeux en promo, ${owned.length} possédés, goûts : ${byTaste ? "oui" : "non"}`);
  const top = [...scores].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, DETAIL_SIZE);
  for (const [rank, [appid, score]] of top.entries()) {
    const p = parts.get(appid);
    const reason = reasons.get(appid);
    log(`${rank + 1}. jeu ${appid} score ${fixed(score)}` + (p
      ? ` voisinage ${fixed(p.neighbours)} envies ${fixed(p.desires)} négatif ${fixed(p.negative)} réputation ${fixed(p.reputation)} remise ${fixed(p.discount)}`
      : "") + (reason ? ` raison ${reason.kind}${reason.appid === null ? "" : ` ${reason.appid}`}` : " sans raison"));
  }
  return 0;
}

export async function runAdmin(options: {
  argv: string[];
  /** Adresse (sans « / » final) sur laquelle s'ouvre le lien d'accès aux statistiques. */
  linkBase?: string;
  pool: pg.Pool | null;
  log: (line: string) => void;
  now: () => Date;
  push?: PushSender | undefined;
}): Promise<number> {
  const { log, now } = options;
  const usage = () => (log(USAGE), 2);
  const [command, ...rest] = options.argv;
  if (command === "secrets" && rest.length === 0) {
    secretLines().forEach(log);
    return 0;
  }
  const pool = options.pool;
  if (!pool) return usage();

  if (command === "account:list" && rest.length === 0) {
    for (const a of await listAccounts(pool)) {
      log(`${a.id}  ${a.persona_name ?? "(sans nom)"}  SteamID ${a.steamid}, ${a.disabled_at ? "désactivé" : "actif"}`);
    }
    return 0;
  }

  if (command === "diagnose:foryou" && rest.length === 0) {
    await diagnoseForYou(pool, log);
    return 0;
  }

  if (command === "diagnose:foryou" && rest.length === 1 && ID.test(rest[0]!)) {
    return diagnoseAccount(pool, Number(rest[0]), log, now());
  }

  if (command === "steam:calls" && rest.length === 0) {
    const budget = new SteamBudget({ pool, now, dailyLimit: parseDailyLimit(process.env["STEAM_DAILY_CALLS"]) });
    log(`Plafond par jour : ${budget.limit} appels (usages secondaires : ${Math.floor(budget.limit * LOW_PRIORITY_SHARE)}).`);
    for (const row of await budget.history()) log(`${row.day}  ${row.kind} : ${row.calls}`);
    return 0;
  }

  if (command === "push:test" && rest.length === 1 && ID.test(rest[0]!) && options.push) {
    return sendTestToAccount(pool, options.push, Number(rest[0]), log);
  }

  if (command === "admin:link" && rest.length === 0) {
    const token = await createAdminLink(pool, now());
    log(`${options.linkBase ?? "https://<votre site>/admin"}#${token}`);
    log(`Valable ${LINK_DAYS} jours, une seule fois : ouvrez-le sur l'appareil à autoriser.`);
    return 0;
  }

  if (command === "key:reset" && rest.length === 1 && rest[0] === "--confirm") {
    const erased = await resetEncryptionKey(pool);
    log(`Clés personnelles effacées, à ressaisir : ${erased}. Redémarrez le serveur.`);
    return 0;
  }

  const actions: Record<string, (id: number) => Promise<boolean>> = {
    "account:disable": (id) => disableAccount(pool, id, now()),
    "account:enable": (id) => enableAccount(pool, id),
  };
  const action = command && Object.hasOwn(actions, command) ? actions[command] : undefined;
  if (!action || rest.length !== 1 || !ID.test(rest[0]!)) return usage();
  const done = await action(Number(rest[0]));
  log(done ? "Fait." : "Rien à changer : identifiant inconnu ou état déjà atteint.");
  return done ? 0 : 1;
}

export function linkBase(env: Record<string, string | undefined>): string | undefined {
  const host = (env["ADMIN_HOST"] ?? "").trim();
  const base = (env["BASE_URL"] ?? "").trim().replace(/\/$/, "");
  return host !== "" ? `https://${host}/` : base ? `${base}/admin` : undefined;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const url = argv[0] === "secrets" ? undefined : process.env["DATABASE_URL"];
  const pool = url ? createPool(url) : null;
  try {
    if (pool) await migrate(pool);
    // La configuration complète n'est exigée que pour la commande qui envoie.
    const push = argv[0] === "push:test" ? webPushSender(loadConfig(process.env).vapid) : undefined;
    process.exitCode = await runAdmin({ argv, pool, log: (line) => console.log(line), now: () => new Date(), push, linkBase: linkBase(process.env) });
  } catch (error) {
    console.error(`Échec : ${describeError(error)}`);
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
}
