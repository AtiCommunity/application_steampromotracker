/** Politique de contenu du site. Sans aucun import : le faux serveur des essais de navigateur l'utilise aussi. */
// Seules les images des jeux viennent d'ailleurs (adresse écrite dans steam/details.ts).
export const CONTENT_POLICY = "default-src 'self'; img-src 'self' https://shared.akamai.steamstatic.com; "
  + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
