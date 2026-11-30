import { ConfigError } from "./config.ts";
import { SteamError } from "./steam/errors.ts";

// SQLSTATE (28P01) ou code système (ECONNREFUSED) : jamais une donnée secrète.
const CODE = /^(?:E[A-Z_]{2,30}|[0-9A-Z]{5})$/;

/** Seuls les messages écrits par ce projet sont affichés : les autres peuvent citer une adresse secrète. */
export function describeError(error: unknown): string {
  if (error instanceof ConfigError || error instanceof SteamError) return error.message;
  if (!(error instanceof Error)) return "erreur inconnue";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && CODE.test(code) ? `${error.name} ${code}` : error.name;
}
