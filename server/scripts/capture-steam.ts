/**
 * Enregistre de vraies réponses de Steam dans test/fixtures/real/.
 *
 * Les clés et le SteamID sont lus dans les variables d'environnement
 * STEAM_SERVER_KEY, STEAM_TEST_ID et, pour le cas privé, STEAM_TEST_KEY.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { SteamError } from "../src/steam/errors.ts";
import { SteamHttp, type JsonGetter } from "../src/steam/http.ts";

const API = "https://api.steampowered.com";
const DEALS_URL = `${API}/IStoreQueryService/Query/v1/`;
const LIBRARY_URL = `${API}/IPlayerService/GetOwnedGames/v1/`;
const ITEMS_URL = `${API}/IStoreBrowseService/GetItems/v1/`;
const USAGE = "Usage : node scripts/capture-steam.ts --case public|private --dlc-appid <id>";
const DATA_REQUEST = {
  include_assets: true,
  include_reviews: true,
  include_tag_count: 20,
  include_basic_info: true,
  include_all_purchase_options: true,
};

class SecretFound extends Error {}

/** Réduit une bibliothèque à cinq jeux ; toute autre réponse reste telle quelle. */
export function anonymize(data: Record<string, unknown>): Record<string, unknown> {
  const response = data["response"] as { games?: unknown } | undefined;
  if (!Array.isArray(response?.games)) return data;
  const games = response.games.slice(0, 5).map((game: Record<string, unknown>) =>
    Object.fromEntries(
      ["appid", "name", "playtime_forever"].filter((k) => k in game).map((k) => [k, game[k]]),
    ),
  );
  return { response: { game_count: games.length, games } };
}

function showsGames(data: Record<string, unknown>): boolean {
  const games = (data["response"] as { games?: unknown } | undefined)?.games;
  return Array.isArray(games) && games.length > 0;
}

export function save(path: string, data: unknown, secrets: string[]): void {
  const text = JSON.stringify(data, null, 2);
  const found = secrets.some(
    (secret) =>
      secret !== "" &&
      // JavaScript arrondit un grand nombre comme le SteamID : chercher aussi cette forme.
      (text.includes(secret) || (/^\d+$/.test(secret) && text.includes(String(Number(secret))))),
  );
  if (found) throw new SecretFound(`${basename(path)} contient une clé ou le SteamID : rien n'est écrit`);
  writeFileSync(path, `${text}\n`, "utf8");
}

const context = (country: string) => ({ language: "french", country_code: country });

function dealsParams(key: string, country: string, minDiscount: number): Record<string, string> {
  const query = {
    query: {
      start: 0,
      count: 50,
      sort: 21,
      filters: {
        released_only: true,
        type_filters: { include_games: true },
        price_filters: { min_discount_percent: minDiscount },
      },
    },
    context: context(country),
    data_request: DATA_REQUEST,
  };
  return { key, input_json: JSON.stringify(query) };
}

// La forme de la réponse n'est pas encore vérifiée : deux emplacements possibles.
function appIds(deals: Record<string, unknown> | null): number[] {
  const response = deals?.["response"] as { store_items?: unknown; ids?: unknown } | undefined;
  const entries = [response?.store_items, response?.ids].find((e) => Array.isArray(e) && e.length > 0);
  if (!Array.isArray(entries)) return [];
  return entries.map((e) => e?.appid).filter((id): id is number => typeof id === "number");
}

function readOptions(argv: string[]): { caseName: "public" | "private"; dlcAppid: number } | null {
  try {
    const { values } = parseArgs({
      args: argv,
      options: { case: { type: "string" }, "dlc-appid": { type: "string" } },
    });
    const caseName = values.case;
    const dlc = values["dlc-appid"];
    if (caseName !== "public" && caseName !== "private") return null;
    if (!dlc || !/^[1-9]\d*$/.test(dlc)) return null;
    return { caseName, dlcAppid: Number(dlc) };
  } catch {
    return null;
  }
}

export async function runCapture(options: {
  argv: string[];
  env: Record<string, string | undefined>;
  http: JsonGetter;
  outDir: string;
  log: (line: string) => void;
}): Promise<number> {
  const { env, http, outDir, log } = options;
  const chosen = readOptions(options.argv);
  if (!chosen) {
    log(USAGE);
    return 2;
  }
  const value = (name: string) => (env[name] ?? "").trim();
  const needed = ["STEAM_SERVER_KEY", "STEAM_TEST_ID"];
  if (chosen.caseName === "private") needed.push("STEAM_TEST_KEY");
  const missing = needed.filter((name) => value(name) === "");
  if (missing.length > 0) {
    log(`Variables d'environnement manquantes : ${missing.join(", ")}`);
    return 2;
  }
  const serverKey = value("STEAM_SERVER_KEY");
  const steamid = value("STEAM_TEST_ID");
  const testKey = value("STEAM_TEST_KEY");
  if (!/^\d{17}$/.test(steamid)) {
    log("STEAM_TEST_ID doit être le SteamID64 du second compte : 17 chiffres, sans autre caractère.");
    return 2;
  }
  if (chosen.caseName === "private" && testKey === serverKey) {
    log("STEAM_TEST_KEY doit être la clé du second compte, différente de STEAM_SERVER_KEY.");
    return 2;
  }
  mkdirSync(outDir, { recursive: true });
  let failures = 0;
  let suspect = false;

  // Le fichier reste écrit : une réponse inattendue qui persiste est un constat de l'essai.
  function warn(name: string, advice: string): void {
    suspect = true;
    log(`ATTENTION ${name} : ${advice} Ne commitez pas encore : attendez quelques minutes puis relancez.`);
  }

  function fail(name: string, reason: string): null {
    failures++;
    log(`ÉCHEC ${name} : ${reason}`);
    return null;
  }

  async function capture(name: string, url: string, params: Record<string, string>) {
    try {
      const data = anonymize(await http.getJson(url, params));
      save(join(outDir, name), data, [serverKey, steamid, testKey]);
      log(`écrit ${name}`);
      return data;
    } catch (error) {
      if (error instanceof SteamError || error instanceof SecretFound) return fail(name, error.message);
      throw error;
    }
  }

  const library = (name: string, key: string) =>
    capture(name, LIBRARY_URL, {
      key,
      steamid,
      include_appinfo: "1",
      include_played_free_games: "1",
      format: "json",
    });

  if (chosen.caseName === "public") {
    const deals = await capture("deals_FR.json", DEALS_URL, dealsParams(serverKey, "FR", 50));
    await capture("deals_US.json", DEALS_URL, dealsParams(serverKey, "US", 50));
    await capture("deals_FR_70.json", DEALS_URL, dealsParams(serverKey, "FR", 70));
    const owned = await library("library_public.json", serverKey);
    if (owned && !showsGames(owned)) {
      warn("library_public.json", "aucun jeu lu ; vérifiez que « Détails des jeux » est Public.");
    }
    const games = appIds(deals).slice(0, 5);
    if (games.length < 5) {
      fail("items_FR.json", "cinq identifiants introuvables dans deals_FR.json");
    } else {
      const request = {
        ids: [...games, chosen.dlcAppid].map((appid) => ({ appid })),
        context: context("FR"),
        data_request: DATA_REQUEST,
      };
      await capture("items_FR.json", ITEMS_URL, { key: serverKey, input_json: JSON.stringify(request) });
    }
  } else {
    const hidden = await library("library_private_server_key.json", serverKey);
    if (hidden && showsGames(hidden)) {
      warn("library_private_server_key.json", "des jeux sont visibles, le profil semble encore public.");
    }
    await library("library_private_own_key.json", testKey);
  }

  if (failures > 0) {
    log(`${failures} capture(s) en échec.`);
    return 1;
  }
  return suspect ? 1 : 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await runCapture({
      argv: process.argv.slice(2),
      env: process.env,
      http: new SteamHttp(),
      outDir: fileURLToPath(new URL("../test/fixtures/real/", import.meta.url)),
      log: (line) => console.log(line),
    });
  } catch (error) {
    if (!(error instanceof SteamError)) throw error;
    console.log(error.message);
    process.exitCode = 2;
  }
}
