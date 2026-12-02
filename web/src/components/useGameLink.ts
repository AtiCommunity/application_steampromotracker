import type { MouseEvent } from "react";
import { parseRoute, routeUrl } from "../router.ts";

/** Les attributs du lien vers la fiche d'un jeu : un vrai lien, dont l'appui simple reste dans l'application. */
export function useGameLink(appid: number, onOpen: (appid: number) => void) {
  // La semaine et l'onglet ouverts font partie du lien.
  const here = parseRoute(location.pathname, location.search);
  return {
    href: routeUrl(here.name === "week"
      ? { ...here, game: appid }
      : { name: "week", weekStart: null, category: null, game: appid }),
    "data-appid": appid,
    onClick(event: MouseEvent<HTMLAnchorElement>) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      // Safari ne donne pas le focus à un lien cliqué ; la fiche doit savoir d'où l'on vient.
      event.currentTarget.focus();
      onOpen(appid);
    },
  };
}
