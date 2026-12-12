// Télécharge la base db-ip « Country Lite » (licence CC BY 4.0, sans clé) pour déduire le pays d'une IP.
// Lancé à la construction de l'image ; un échec n'arrête pas la construction : le site garde alors le pays de la langue.
// Usage : node geoip.mjs <dossier>
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

const folder = process.argv[2];
const months = (() => {
  const now = new Date();
  const label = (back) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  };
  return [label(0), label(1)];
})();

await mkdir(folder, { recursive: true });
for (const month of months) {
  try {
    const response = await fetch(`https://download.db-ip.com/free/dbip-country-lite-${month}.mmdb.gz`);
    if (!response.ok || !response.body) continue;
    await pipeline(Readable.fromWeb(response.body), createGunzip(), createWriteStream(`${folder}/dbip-country-lite.mmdb`));
    console.log(`géolocalisation : base db-ip ${month} installée`);
    process.exit(0);
  } catch {
    // Mois suivant, puis abandon.
  }
}
console.log("géolocalisation : base db-ip indisponible, le pays par défaut suivra la langue du navigateur");
