/**
 * Le serveur envoie des requêtes à l'adresse fournie par le navigateur : seuls les
 * services de notification connus sont admis, pour qu'elle ne puisse pas viser autre chose.
 */
const HOSTS = ["fcm.googleapis.com", "updates.push.services.mozilla.com"];
const SUFFIXES = [".push.apple.com", ".notify.windows.com"];

export function isAllowedPushEndpoint(url: string): boolean {
  const target = URL.parse(url);
  if (!target || target.protocol !== "https:" || target.port !== "" || target.username || target.password) {
    return false;
  }
  return HOSTS.includes(target.hostname) || SUFFIXES.some((suffix) => target.hostname.endsWith(suffix));
}
