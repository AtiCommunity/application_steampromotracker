/** Échec d'un appel à Steam. Le message ne contient ni URL ni clé. */
export class SteamError extends Error {
  override name = "SteamError";
}

/** Panne, délai dépassé ou limite de débit, après tous les essais. */
export class SteamUnavailable extends SteamError {
  override name = "SteamUnavailable";
}

/** Steam refuse la clé d'API. */
export class SteamKeyRejected extends SteamError {
  override name = "SteamKeyRejected";
}

/** La réponse n'a pas la forme attendue. */
export class SteamFormatError extends SteamError {
  override name = "SteamFormatError";
}
