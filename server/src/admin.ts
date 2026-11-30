/** Commandes d'administration : docker compose exec server node src/admin.ts <commande>. */
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import type pg from "pg";
import { generateVAPIDKeys } from "web-push";
import { disableAccount, enableAccount, listAccounts } from "./accounts/accounts.ts";
import { createInvite, listInvites, revokeInvite, type InviteRow } from "./accounts/invites.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool } from "./db/pool.ts";
import { describeError } from "./describe-error.ts";
import { TEST_MESSAGE } from "./push/message.ts";
import { webPushSender, type PushSender } from "./push/send.ts";
import { resetEncryptionKey } from "./security/key-check.ts";
import { randomToken } from "./security/secrets.ts";

const USAGE = `Usage : node src/admin.ts <commande>
  invite:create [--days 7]   invite:list   invite:revoke <id>
  account:list   account:disable <id>   account:enable <id>
  push:test <id du compte>   (notification de test à tous ses appareils)
  key:reset --confirm   (ENCRYPTION_KEY perdue : efface les clés personnelles)
  secrets      (lignes à ajouter à .env : ne les affichez pas, redirigez-les)`;

const ID = /^[1-9]\d{0,14}$/;
const day = (date: Date) => date.toISOString().slice(0, 10);

function inviteState(invite: InviteRow, now: Date): string {
  if (invite.used_at) return `utilisé le ${day(invite.used_at)} (compte ${invite.used_by ?? "supprimé"})`;
  if (invite.revoked_at) return "révoqué";
  return invite.expires_at <= now ? "expiré" : "disponible";
}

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
    `SELECT s.id, s.endpoint, s.p256dh, s.auth FROM push_subscriptions s JOIN accounts a ON a.id = s.account_id
     WHERE s.account_id = $1 AND a.disabled_at IS NULL ORDER BY s.id`, [id]);
  if (rows.length === 0) {
    log("Aucun appareil abonné pour ce compte.");
    return 1;
  }
  const counts = { sent: 0, failed: 0, gone: 0 };
  for (const { id: subscription, ...target } of rows) {
    const result = await push.send(target, TEST_MESSAGE);
    counts[result]++;
    if (result === "gone") await pool.query("DELETE FROM push_subscriptions WHERE id = $1", [subscription]);
  }
  log(`Envoyées : ${counts.sent}, en échec : ${counts.failed}, abonnements morts supprimés : ${counts.gone}.`);
  return counts.sent === rows.length ? 0 : 1;
}

export async function runAdmin(options: {
  argv: string[];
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

  if (command === "invite:create") {
    let days: number;
    try {
      days = Number(parseArgs({ args: rest, options: { days: { type: "string" } } }).values.days ?? "7");
    } catch {
      return usage();
    }
    if (!Number.isInteger(days) || days < 1 || days > 365) return usage();
    const { id, code } = await createInvite(pool, { days }, now());
    log(`Code ${id}, valable ${days} jour(s), à usage unique. Il ne sera plus affiché :\n${code}`);
    return 0;
  }
  if (command === "invite:list" && rest.length === 0) {
    for (const i of await listInvites(pool)) {
      log(`${i.id}  créé le ${day(i.created_at)}, expire le ${day(i.expires_at)}, ${inviteState(i, now())}`);
    }
    return 0;
  }
  if (command === "account:list" && rest.length === 0) {
    for (const a of await listAccounts(pool)) {
      log(`${a.id}  ${a.persona_name ?? "(sans nom)"}  SteamID ${a.steamid}, ${a.disabled_at ? "désactivé" : "actif"}`);
    }
    return 0;
  }

  if (command === "push:test" && rest.length === 1 && ID.test(rest[0]!) && options.push) {
    return sendTestToAccount(pool, options.push, Number(rest[0]), log);
  }

  if (command === "key:reset" && rest.length === 1 && rest[0] === "--confirm") {
    const erased = await resetEncryptionKey(pool);
    log(`Clés personnelles effacées, à ressaisir : ${erased}. Redémarrez le serveur.`);
    return 0;
  }

  const actions: Record<string, (id: number) => Promise<boolean>> = {
    "invite:revoke": (id) => revokeInvite(pool, id, now()),
    "account:disable": (id) => disableAccount(pool, id, now()),
    "account:enable": (id) => enableAccount(pool, id),
  };
  const action = command && Object.hasOwn(actions, command) ? actions[command] : undefined;
  if (!action || rest.length !== 1 || !ID.test(rest[0]!)) return usage();
  const done = await action(Number(rest[0]));
  log(done ? "Fait." : "Rien à changer : identifiant inconnu ou état déjà atteint.");
  return done ? 0 : 1;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const url = argv[0] === "secrets" ? undefined : process.env["DATABASE_URL"];
  const pool = url ? createPool(url) : null;
  try {
    if (pool) await migrate(pool);
    // La configuration complète n'est exigée que pour la commande qui envoie.
    const push = argv[0] === "push:test" ? webPushSender(loadConfig(process.env).vapid) : undefined;
    process.exitCode = await runAdmin({ argv, pool, log: (line) => console.log(line), now: () => new Date(), push });
  } catch (error) {
    console.error(`Échec : ${describeError(error)}`);
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
}
