/** Politique de contenu du site. Sans aucun import : le faux serveur des essais de navigateur l'utilise aussi. */
// Seuls les médias des jeux viennent d'ailleurs (adresses écrites dans steam/details.ts et steam/media.ts) : images, affiches et trailers.
export const CONTENT_POLICY = "default-src 'self'; img-src 'self' https://shared.akamai.steamstatic.com https://video.akamai.steamstatic.com; "
  + "media-src https://video.akamai.steamstatic.com; "
  + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
