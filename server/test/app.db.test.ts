import { afterAll, beforeAll, expect, test } from "vitest";
import { ConfigError } from "../src/config.ts";
import { migrate } from "../src/db/migrate.ts";
import { testApp } from "./helpers/app.ts";
import { testDb } from "./helpers/db.ts";

let db: Awaited<ReturnType<typeof testDb>>;
beforeAll(async () => { db = await testDb(); });
afterAll(async () => { await db.close(); });

test("migrer deux fois ne change rien : les dix-sept fichiers, les tables attendues", async () => {
  await migrate(db.pool);
  const { rows } = await db.pool.query("SELECT name FROM schema_migrations");
  expect(rows.map((r) => r.name)).toEqual(["001_init.sql", "002_appareils_notifications.sql", "003_appareils_connectes.sql", "004_filtre_contenu_adulte.sql", "005_medias_jeux.sql", "006_vider_medias.sql", "007_envies_du_moment.sql", "008_raison_pour_vous.sql", "009_purger_anciens_scores.sql", "010_index_et_purges.sql", "011_recherche_trigrammes.sql", "012_resume_rubriques_du_site.sql", "013_statistiques_admin.sql", "014_appels_steam.sql", "015_pays_detecte.sql", "016_noms_jeux_par_langue.sql", "017_jeux_acquis.sql"]);
  const tables = await db.pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1");
  expect(tables.rows.map((r) => r.table_name)).toEqual([
    "account_interests", "account_scores", "account_tag_choices", "accounts", "admin_devices", "admin_links", "alerts", "catalog_games", "catalog_runs", "collection_failures", "collections",
    "game_infos", "game_marks", "game_media", "game_names", "libraries", "openid_nonces", "owned_games", "push_subscriptions", "schema_migrations", "sessions", "settings", "steam_calls", "tags",
    "usage_account_days", "usage_daily", "usage_salts", "usage_visitors", "used_languages", "wishlists"]);
});

test("une base d'une version précédente fait échouer migrate, sans rien modifier", async () => {
  const old = await testDb();
  await old.pool.query("INSERT INTO schema_migrations (name) VALUES ('002_settings.sql')");
  await expect(migrate(old.pool)).rejects.toThrow("Base d'une version précédente");
  // Seuls les messages de ConfigError sont affichés au démarrage : sans cela l'utilisateur lirait « Error ».
  await expect(migrate(old.pool)).rejects.toBeInstanceOf(ConfigError);
  expect((await old.pool.query("SELECT name FROM schema_migrations ORDER BY 1")).rows.map((r) => r.name))
    .toEqual(["001_init.sql", "002_appareils_notifications.sql", "002_settings.sql", "003_appareils_connectes.sql", "004_filtre_contenu_adulte.sql", "005_medias_jeux.sql", "006_vider_medias.sql", "007_envies_du_moment.sql", "008_raison_pour_vous.sql", "009_purger_anciens_scores.sql", "010_index_et_purges.sql", "011_recherche_trigrammes.sql", "012_resume_rubriques_du_site.sql", "013_statistiques_admin.sql", "014_appels_steam.sql", "015_pays_detecte.sql", "016_noms_jeux_par_langue.sql", "017_jeux_acquis.sql"]);
  await old.close();
});

test("le seuil 0 est refusé par la base ; les identifiants sont des nombres", async () => {
  await expect(db.pool.query("INSERT INTO accounts (steamid, min_discount) VALUES ('1', 0)")).rejects.toThrow();
  const { rows } = await db.pool.query("INSERT INTO accounts (steamid) VALUES ('2') RETURNING id, country, min_discount, locale");
  expect([typeof rows[0].id, rows[0].country, rows[0].min_discount, rows[0].locale]).toEqual(["number", "FR", 1, "fr"]);
});

test("santé", async () => {
  const { app } = await testApp(db.pool);
  const response = await app.inject("/api/health");
  expect([response.statusCode, response.json()]).toEqual([200, { ok: true }]);
});

test("santé : base injoignable", async () => {
  const other = await testDb();
  const { app } = await testApp(other.pool);
  await other.pool.end();
  expect((await app.inject("/api/health")).statusCode).toBe(503);
  await other.close();
});

test.each(["/api/health?secret=SECRET", "/inconnu?secret=SECRET"])("les journaux n'ont jamais la chaîne de requête : %s", async (url) => {
  const { app, logs } = await testApp(db.pool);
  await app.inject(url);
  expect(logs.join("")).toContain(url.split("?")[0]);
  expect(logs.join("")).not.toContain("SECRET");
});

test("erreur interne : aucun détail, ni au client ni au journal", async () => {
  const { app, logs } = await testApp(db.pool);
  app.get("/api/panne", async () => { throw new TypeError("SECRET"); });
  const response = await app.inject("/api/panne");
  expect([response.statusCode, response.json()]).toEqual([500, { error: "internal" }]);
  expect(logs.join("")).toContain("TypeError");
  expect(logs.join("")).not.toContain("SECRET");
});
