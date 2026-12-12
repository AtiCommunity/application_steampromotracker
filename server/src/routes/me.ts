import type { FastifyInstance } from "fastify";
import type pg from "pg";
import type { Profile } from "../api.ts";
import { LOCALE_CODES } from "../locales.ts";
import { deleteAccount } from "../accounts/accounts.ts";
import type { Deps } from "../app.ts";
import { COUNTRIES } from "../catalog/constants.ts";
import { keyContext } from "../security/contexts.ts";
import { announce } from "../events/announce.ts";
import { requireAccount } from "../security/guard.ts";
import { encryptSecret } from "../security/secrets.ts";
import { COOKIE_OPTIONS, SESSION_COOKIE } from "../security/sessions.ts";

const patchBody = {
  type: "object",
  minProperties: 1,
  additionalProperties: false,
  properties: {
    country: { type: "string", enum: Object.keys(COUNTRIES) },
    minDiscount: { type: "integer", minimum: 1, maximum: 100 },
    locale: { type: "string", enum: [...LOCALE_CODES] },
    notifyFollow: { type: "boolean" },
    notifyWishlist: { type: "boolean" },
    notifyTaste: { type: "boolean" },
    notifySite: { type: "boolean" },
    notifyHour: { type: "integer", minimum: 0, maximum: 23 },
    hideAdult: { type: "boolean" },
  },
};

const keyBody = {
  type: "object",
  required: ["key"],
  additionalProperties: false,
  properties: { key: { type: "string", maxLength: 100 } },
};

interface Patch {
  country?: string;
  minDiscount?: number;
  locale?: string;
  notifyFollow?: boolean;
  notifyWishlist?: boolean;
  notifyTaste?: boolean;
  notifySite?: boolean;
  notifyHour?: number;
  hideAdult?: boolean;
}

/** Le profil d'un compte, tel que `/api/me` et `/api/home` le rendent. */
export async function readProfile(pool: pg.Pool, id: number): Promise<Profile> {
  const { rows } = await pool.query(
    `SELECT steamid, persona_name AS "personaName", country, detected_country AS "detectedCountry", min_discount AS "minDiscount", locale,
            notify_follow AS "notifyFollow", notify_wishlist AS "notifyWishlist", notify_taste AS "notifyTaste", notify_site AS "notifySite",
            notify_hour AS "notifyHour", hide_adult AS "hideAdult",
            personal_key IS NOT NULL AS "hasPersonalKey", personal_key_invalid AS "personalKeyInvalid"
     FROM accounts WHERE id = $1`, [id]);
  return rows[0];
}

export function meRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool, config } = deps;
  const signedIn = requireAccount(deps);

  const profile = (id: number) => readProfile(pool, id);

  app.get("/api/me", { preHandler: signedIn }, async (request) => profile(request.account!.id));

  app.patch<{ Body: Patch }>("/api/me", { preHandler: signedIn, schema: { body: patchBody } }, async (request) => {
    const { country = null, minDiscount = null, locale = null, notifyFollow = null, notifyWishlist = null,
      notifyTaste = null, notifySite = null, notifyHour = null, hideAdult = null } = request.body;
    await pool.query(
      `UPDATE accounts SET country = COALESCE($2, country), min_discount = COALESCE($3, min_discount),
       locale = COALESCE($4, locale), notify_follow = COALESCE($5, notify_follow),
       notify_wishlist = COALESCE($6, notify_wishlist), notify_taste = COALESCE($7, notify_taste),
       notify_hour = COALESCE($8, notify_hour), hide_adult = COALESCE($9, hide_adult),
       notify_site = COALESCE($10, notify_site) WHERE id = $1`,
      [request.account!.id, country, minDiscount, locale, notifyFollow, notifyWishlist, notifyTaste, notifyHour, hideAdult, notifySite]);
    announce(deps.events, request, "profile");
    return profile(request.account!.id);
  });

  app.put<{ Body: { key: string } }>(
    "/api/me/steam-key",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } }, preHandler: signedIn, schema: { body: keyBody } },
    async (request, reply) => {
      const key = request.body.key.replace(/\s/g, "");
      if (!/^[0-9a-fA-F]{32}$/.test(key)) return reply.code(400).send({ error: "invalid_key_format" });
      const { id } = request.account!;
      await pool.query("UPDATE accounts SET personal_key = $2, personal_key_invalid = false WHERE id = $1",
        [id, encryptSecret(key, config.encryptionKey, keyContext(id))]);
      // Un compte sans aucune liste attend sans doute cette clé pour sa première collecte.
      const { rowCount } = await pool.query("SELECT 1 FROM collections WHERE account_id = $1 LIMIT 1", [id]);
      if (rowCount === 0) deps.collectSoon(id);
      return profile(id);
    });

  app.delete("/api/me/steam-key", { preHandler: signedIn }, async (request) => {
    await pool.query("UPDATE accounts SET personal_key = NULL, personal_key_invalid = false WHERE id = $1",
      [request.account!.id]);
    return profile(request.account!.id);
  });

  app.delete("/api/me", { preHandler: signedIn }, async (request, reply) => {
    await deleteAccount(pool, request.account!.id);
    reply.clearCookie(SESSION_COOKIE, COOKIE_OPTIONS);
    return { ok: true };
  });
}
