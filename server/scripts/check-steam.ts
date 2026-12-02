/**
 * Rapport de l'essai Steam sur les données en direct.
 *
 * Variables : STEAM_SERVER_KEY, STEAM_TEST_ID et, facultative, STEAM_TEST_KEY.
 */
import { parseArgs } from "node:util";
import { fetchDeals } from "../src/steam/deals.ts";
import { fetchGameInfo } from "../src/steam/details.ts";
import { SteamError } from "../src/steam/errors.ts";
import { SteamHttp, type JsonGetter } from "../src/steam/http.ts";
import { resolveLibrary } from "../src/steam/library.ts";
import type { Deal, GameInfo, LibraryResult } from "../src/steam/models.ts";
import { readSteamEnv } from "./steam-env.ts";

const USAGE = "Usage : node scripts/check-steam.ts [--country FR] [--min-discount 50 à 100]";

export type Summary = Record<
  "deals" | "belowThreshold" | "ownedInDeals" | "candidates" | "withTags" | "withReviews" | "withImage",
  number
>;

function candidatesOf(deals: readonly Deal[], library: LibraryResult, infos: ReadonlyMap<number, GameInfo>) {
  if (library.games === null) return [];
  const owned = new Set(library.games.map((g) => g.appid));
  return deals.flatMap((deal) => {
    const info = infos.get(deal.appid);
    return !owned.has(deal.appid) && info?.isGame ? [{ deal, info }] : [];
  });
}

export function summarize(
  deals: readonly Deal[],
  library: LibraryResult,
  infos: ReadonlyMap<number, GameInfo>,
  minDiscount: number,
): Summary {
  const owned = new Set((library.games ?? []).map((g) => g.appid));
  const candidates = candidatesOf(deals, library, infos);
  return {
    deals: deals.length,
    belowThreshold: deals.filter((d) => d.discountPct < minDiscount).length,
    ownedInDeals: deals.filter((d) => owned.has(d.appid)).length,
    candidates: candidates.length,
    withTags: candidates.filter((c) => c.info.tagIds.length > 0).length,
    withReviews: candidates.filter((c) => c.info.reviewCount > 0).length,
    withImage: candidates.filter((c) => c.info.imageUrl !== null).length,
  };
}

function readOptions(argv: string[]): { country: string; minDiscount: number } | null {
  try {
    const { values } = parseArgs({
      args: argv,
      options: { country: { type: "string" }, "min-discount": { type: "string" } },
    });
    const country = values.country ?? "FR";
    const minDiscount = Number(values["min-discount"] ?? "50");
    if (!/^[A-Z]{2}$/.test(country)) return null;
    if (!Number.isInteger(minDiscount) || minDiscount < 50 || minDiscount > 100) return null;
    return { country, minDiscount };
  } catch {
    return null;
  }
}

export async function runCheck(options: {
  argv: string[];
  env: Record<string, string | undefined>;
  http: JsonGetter;
  log: (line: string) => void;
}): Promise<number> {
  const { http, log } = options;
  const chosen = readOptions(options.argv);
  if (!chosen) {
    log(USAGE);
    return 2;
  }
  const read = readSteamEnv(options.env, { needTestKey: false });
  if ("problem" in read) {
    log(read.problem);
    return 2;
  }
  const { serverKey, steamid, testKey } = read;
  const { country, minDiscount } = chosen;
  const started = Date.now();
  try {
    const discarded = { unreadable: 0, belowThreshold: 0 };
    const deals = await fetchDeals(http, serverKey, {
      country, minDiscount, onDiscard: (reason) => discarded[reason]++ });
    const library = await resolveLibrary(http, serverKey, testKey || null, steamid);
    const dealInfos = await fetchGameInfo(http, serverKey, deals.map((d) => d.appid), { country });
    // Le seuil est appliqué par fetchDeals : le compte utile est celui de ce qu'il a écarté.
    const summary = { ...summarize(deals, library, dealInfos, minDiscount), belowThreshold: discarded.belowThreshold };

    log(`Pays ${country}, remise d'au moins ${minDiscount} %`);
    for (const [name, count] of Object.entries(summary)) log(`  ${name} : ${count}`);
    log(`Articles écartés car illisibles : ${discarded.unreadable}`);
    if (library.personalKeyInvalid) log("La clé personnelle est refusée par Steam.");
    if (library.games === null) {
      log("Bibliothèque inaccessible : aucun candidat ne peut être proposé.");
    } else {
      const owned = library.games.map((g) => g.appid);
      const ownedInfos = await fetchGameInfo(http, serverKey, owned, { country });
      const tagged = [...ownedInfos.values()].filter((i) => i.tagIds.length > 0).length;
      log(`Jeux possédés avec étiquettes : ${tagged} sur ${owned.length}`);
    }
    log("Exemples à comparer avec la boutique Steam :");
    for (const deal of deals.slice(0, 3)) {
      log(`  ${deal.appid} ${deal.name} : -${deal.discountPct} %, ${deal.formattedPrice}`);
      log(`    image : ${dealInfos.get(deal.appid)?.imageUrl ?? "aucune"}`);
    }
    log(`Durée : ${((Date.now() - started) / 1000).toFixed(1)} s`);
    return 0;
  } catch (error) {
    if (!(error instanceof SteamError)) throw error;
    log(`ÉCHEC : ${error.message}`);
    return 1;
  }
}

if (import.meta.main) {
  try {
    process.exitCode = await runCheck({
      argv: process.argv.slice(2),
      env: process.env,
      http: new SteamHttp(),
      log: (line) => console.log(line),
    });
  } catch (error) {
    if (!(error instanceof SteamError)) throw error;
    console.log(error.message);
    process.exitCode = 2;
  }
}
