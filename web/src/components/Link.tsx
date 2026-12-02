import type { AnchorHTMLAttributes } from "react";
import { go, routeUrl, type Route } from "../router.ts";

/** Un vrai lien (ouvrable dans un nouvel onglet) ; l'appui simple reste dans l'application. */
export function Link({ to, onClick, ...rest }: { to: Route } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <a {...rest} href={routeUrl(to)} onClick={(event) => {
      onClick?.(event);
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      go(to);
    }} />
  );
}
