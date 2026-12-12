import type { FastifyInstance } from "fastify";
import type { Deps } from "../app.ts";
import { loadTagNames } from "../catalog/tags.ts";
import { loadOnSale, loadInfos } from "../catalog/store.ts";
import { COUNTRIES } from "../catalog/constants.ts";
import { loadDesires } from "../collect/desires-store.ts";
import { announce } from "../events/announce.ts";
import { requireAccount } from "../security/guard.ts";
import type { InterestsResponse, InterestTag } from "../api.ts";
import { toLocale } from "../locales.ts";
import type { OwnedGame } from "../steam/models.ts";

const MAX_PINS = 10;
const DETECTED = 8;
const MAX_ID = 2_147_483_647;

const choiceBody = {
  type: "object", required: ["choice"], additionalProperties: false,
  properties: { choice: { type: "string", enum: ["pin", "drop"] } },
};

function parseTag(value: string): number | null {
  if (!/^\d{1,10}$/.test(value)) return null;
  const id = Number(value);
  return id >= 1 && id <= MAX_ID ? id : null;
}

/** Les envies du moment du compte : ce que le classement a détecté, et ses épinglages et retraits d'étiquettes. */
export function interestsRoutes(app: FastifyInstance, deps: Deps): void {
  const { pool } = deps;
  const signedIn = requireAccount(deps);

  async function read(accountId: number): Promise<InterestsResponse> {
    const { rows: [account] } = await pool.query("SELECT country, locale FROM accounts WHERE id = $1", [accountId]);
    const locale = toLocale(account.locale);
    const { rows: choices } = await pool.query("SELECT tag_id, choice FROM account_tag_choices WHERE account_id = $1", [accountId]);
    const { rows: [run] } = await pool.query(
      "SELECT to_char(max(week_start), 'YYYY-MM-DD') AS week FROM catalog_runs WHERE country = $1", [account.country]);
    const { rows: [lib] } = await pool.query("SELECT games FROM libraries WHERE account_id = $1", [accountId]);
    const owned = (lib?.games ?? []) as OwnedGame[];
    const catalog = run?.week && account.country in COUNTRIES ? await loadOnSale(pool, account.country, run.week) : [];
    const infos = [...(await loadInfos(pool, owned.map((g) => g.appid))).values()];
    const { desires } = await loadDesires(pool, { accountId, now: deps.now(), catalog, owned, ownedInfos: infos, wishlist: null });
    const pinned = choices.filter((c) => c.choice === "pin").map((c) => c.tag_id as number);
    const dropped = choices.filter((c) => c.choice === "drop").map((c) => c.tag_id as number);
    const detected = [...desires].filter(([tag]) => !pinned.includes(tag)).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, DETECTED);
    const names = await loadTagNames(pool, locale, [...detected.map(([tag]) => tag), ...pinned, ...dropped]);
    const tag = (tagId: number, weight: number): InterestTag[] => names.has(tagId) ? [{ tagId, name: names.get(tagId)!, weight }] : [];
    return {
      detected: detected.flatMap(([tagId, weight]) => tag(tagId, weight)),
      pinned: pinned.flatMap((tagId) => tag(tagId, 1)),
      dropped: dropped.flatMap((tagId) => tag(tagId, 0)),
    };
  }

  app.get("/api/me/interests", { preHandler: signedIn }, async (request) => read(request.account!.id));

  app.put<{ Params: { tag: string }; Body: { choice: "pin" | "drop" } }>(
    "/api/me/interests/:tag", { preHandler: signedIn, schema: { body: choiceBody } }, async (request, reply) => {
      const tag = parseTag(request.params.tag);
      if (tag === null) return reply.code(400).send({ error: "invalid_request" });
      const id = request.account!.id;
      const { choice } = request.body;
      const { rows: [known] } = await pool.query("SELECT 1 FROM tags WHERE id = $1 LIMIT 1", [tag]);
      if (!known) return reply.code(404).send({ error: "not_found" });
      if (choice === "pin") {
        // Le verrou du compte sérialise les épinglages : la limite ne se dépasse pas par deux requêtes à la fois.
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          await client.query("SELECT id FROM accounts WHERE id = $1 FOR UPDATE", [id]);
          const { rows: [count] } = await client.query(
            "SELECT count(*)::int AS n FROM account_tag_choices WHERE account_id = $1 AND choice = 'pin' AND tag_id <> $2", [id, tag]);
          if (count.n >= MAX_PINS) { await client.query("ROLLBACK"); return reply.code(409).send({ error: "too_many" }); }
          await client.query(
            `INSERT INTO account_tag_choices (account_id, tag_id, choice) VALUES ($1, $2, 'pin')
             ON CONFLICT (account_id, tag_id) DO UPDATE SET choice = 'pin'`, [id, tag]);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      } else {
        await pool.query(
          `INSERT INTO account_tag_choices (account_id, tag_id, choice) VALUES ($1, $2, 'drop')
           ON CONFLICT (account_id, tag_id) DO UPDATE SET choice = 'drop'`, [id, tag]);
      }
      deps.rescoreSoon(id);
      announce(deps.events, request, "interests");
      return read(id);
    });

  app.delete<{ Params: { tag: string } }>("/api/me/interests/:tag", { preHandler: signedIn }, async (request, reply) => {
    const tag = parseTag(request.params.tag);
    if (tag === null) return reply.code(400).send({ error: "invalid_request" });
    const id = request.account!.id;
    await pool.query("DELETE FROM account_tag_choices WHERE account_id = $1 AND tag_id = $2", [id, tag]);
    deps.rescoreSoon(id);
    announce(deps.events, request, "interests");
    return read(id);
  });
}
