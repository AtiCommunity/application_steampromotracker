import { createECDH } from "node:crypto";

/** Configuration du serveur. Aucun message ne recopie une valeur : plusieurs sont secrètes. */
export class ConfigError extends Error {
  override name = "ConfigError";
}

export interface Config {
  baseUrl: URL;
  /** Sous-domaine réservé aux statistiques (ADMIN_HOST) ; null : elles passent par l'adresse du site. */
  adminOrigin: string | null;
  databaseUrl: string;
  steamServerKey: string;
  /** Données fictives, sans aucun appel à Steam : réservé à l'instance de test (compose.test.yaml). */
  demo: boolean;
  encryptionKey: Buffer;
  vapid: { publicKey: string; privateKey: string; subject: string };
  port: number;
}

// Clé publique : 65 octets ; clé privée : 32 octets, en base64url sans « = ».
const VAPID_PUBLIC = /^[A-Za-z0-9_-]{87}$/;
const VAPID_PRIVATE = /^[A-Za-z0-9_-]{43}$/;

function isPair(publicKey: string, privateKey: string): boolean {
  try {
    const curve = createECDH("prime256v1");
    curve.setPrivateKey(Buffer.from(privateKey, "base64url"));
    return curve.getPublicKey().equals(Buffer.from(publicKey, "base64url"));
  } catch {
    return false;
  }
}
// 32 octets en base64 : 43 caractères puis « = ».
const KEY_32 = /^[A-Za-z0-9+/]{43}=$/;
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export function loadConfig(env: Record<string, string | undefined>): Config {
  const required = (name: string) => {
    const value = (env[name] ?? "").trim();
    if (value === "") throw new ConfigError(`variable d'environnement manquante : ${name}`);
    return value;
  };
  const invalid = (name: string, expected: string) => new ConfigError(`${name} est invalide : ${expected}`);
  const matching = (name: string, pattern: RegExp, expected: string) => {
    const value = required(name);
    if (!pattern.test(value)) throw invalid(name, expected);
    return value;
  };

  const rawBase = required("BASE_URL");
  const baseUrl = URL.parse(rawBase);
  const secure = baseUrl?.protocol === "https:"
    || (baseUrl?.protocol === "http:" && LOCAL_HOSTS.includes(baseUrl.hostname));
  if (!baseUrl || !secure || baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash || baseUrl.username || baseUrl.password) {
    throw invalid("BASE_URL", "attendu : https://nom-de-domaine, sans chemin (http admis pour localhost)");
  }
  const databaseUrl = matching("DATABASE_URL", /^postgres(ql)?:\/\//, "attendu : une adresse postgres://");
  const demo = (env["DEMO_DATA"] ?? "").trim() === "1";
  // En démo, la clé Steam n'est jamais utilisée : elle n'est pas exigée.
  const steamServerKey = demo ? (env["STEAM_SERVER_KEY"] ?? "").trim() : required("STEAM_SERVER_KEY");
  const encryptionKey = Buffer.from(
    matching("ENCRYPTION_KEY", KEY_32, "attendu : 32 octets en base64, produits par la commande « secrets »"),
    "base64",
  );
  const publicKey = matching("VAPID_PUBLIC_KEY", VAPID_PUBLIC, "recopiez la valeur produite par la commande « secrets »");
  const privateKey = matching("VAPID_PRIVATE_KEY", VAPID_PRIVATE, "recopiez la valeur produite par la commande « secrets »");
  if (!isPair(publicKey, privateKey)) throw invalid("VAPID_PRIVATE_KEY", "elle ne va pas avec VAPID_PUBLIC_KEY");
  const port = Number((env["PORT"] ?? "").trim() || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw invalid("PORT", "attendu : un numéro de port");
  const adminHost = (env["ADMIN_HOST"] ?? "").trim().toLowerCase();
  if (adminHost !== "" && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(adminHost)) {
    throw invalid("ADMIN_HOST", "attendu : un nom de domaine, sans https://");
  }
  const adminOrigin = adminHost === "" ? null : `https://${adminHost}`;
  return {
    baseUrl, adminOrigin, databaseUrl, steamServerKey, demo, encryptionKey, port,
    vapid: { publicKey, privateKey, subject: baseUrl.origin },
  };
}
