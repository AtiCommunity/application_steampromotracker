/** Lecture et contrôle des variables d'environnement des scripts. Aucun message ne recopie une valeur. */
export type SteamEnv = { serverKey: string; steamid: string; testKey: string } | { problem: string };

export function readSteamEnv(env: Record<string, string | undefined>, options: { needTestKey: boolean }): SteamEnv {
  const value = (name: string) => (env[name] ?? "").trim();
  const needed = ["STEAM_SERVER_KEY", "STEAM_TEST_ID"];
  if (options.needTestKey) needed.push("STEAM_TEST_KEY");
  const missing = needed.filter((name) => value(name) === "");
  if (missing.length > 0) return { problem: `Variables d'environnement manquantes : ${missing.join(", ")}` };
  const steamid = value("STEAM_TEST_ID");
  if (!/^\d{17}$/.test(steamid)) {
    return { problem: "STEAM_TEST_ID doit être un SteamID64 : 17 chiffres, sans autre caractère." };
  }
  return { serverKey: value("STEAM_SERVER_KEY"), steamid, testKey: value("STEAM_TEST_KEY") };
}
