/**
 * Pays d'une adresse IP, d'après une base locale (db-ip « Lite », format MMDB) : aucun appel réseau, aucune clé.
 * Sans fichier ou pour une adresse inconnue, le résultat est `null` ; aucune fonction ne lève.
 */
import { Reader, type ReaderModel } from "@maxmind/geoip2-node";

export interface GeoLookup {
  /** Code pays ISO 3166-1 alpha-2 en majuscules, ou `null`. */
  country(ip: string): string | null;
}

export const NO_GEO: GeoLookup = { country: () => null };

export async function openGeo(path: string | null, log: (line: string) => void = () => {}): Promise<GeoLookup> {
  if (path === null) return NO_GEO;
  let reader: ReaderModel;
  try {
    reader = await Reader.open(path);
  } catch {
    log("géolocalisation indisponible : fichier illisible, le pays par défaut reste celui de la langue");
    return NO_GEO;
  }
  return {
    country(ip) {
      try {
        const code = reader.country(ip).country?.isoCode;
        return typeof code === "string" && /^[A-Z]{2}$/.test(code) ? code : null;
      } catch {
        return null;
      }
    },
  };
}
