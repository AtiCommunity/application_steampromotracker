import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MessageKey, Translate } from "../i18n/index.ts";
import type { Route } from "../router.ts";
import { useMediaQuery } from "../useMediaQuery.ts";
import { Brand } from "./Brand.tsx";
import { Link } from "./Link.tsx";

const HOME: Route = { name: "week", weekStart: null, category: null, game: null };
const ITEMS: { to: Route; label: MessageKey }[] = [
  { to: HOME, label: "nav.home" },
  { to: { name: "history" }, label: "nav.history" },
  { to: { name: "settings" }, label: "nav.settings" },
];

/**
 * `route` à null : la barre ne porte que la marque (sans lien ni navigation).
 * `actions` : à droite de la barre (pays, langue, connexion). `visitor` : sans compte, la barre ne garde que « Accueil » et « Historique ».
 */
export function Shell({ route, t, offline, actions, visitor, children }:
  { route: Route | null; t: Translate; offline: boolean; actions?: ReactNode; visitor?: boolean; children: ReactNode }) {
  // Une semaine passée (adresse `/semaines/…`) relève de l'Historique ; l'Accueil est toujours la semaine courante.
  const section = route?.name === "week" ? (route.weekStart ? "history" : "week") : route?.name;
  const items = visitor ? ITEMS.slice(0, 2) : ITEMS;
  // Téléphone : la navigation, les sélecteurs et la connexion sont dans un panneau latéral ouvert par ☰.
  const [open, setOpen] = useState(false);
  const burger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const place = route ? `${route.name}:${"weekStart" in route ? route.weekStart : ""}:${"category" in route ? route.category : ""}` : "";
  // Un choix de page ferme le panneau.
  useEffect(() => { setOpen(false); }, [place]);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      burger.current?.focus();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  // Un écran qui s'élargit rend le panneau à la barre : il ne reste pas ouvert.
  const wide = useMediaQuery("(min-width: 700px)");
  useEffect(() => { if (wide) setOpen(false); }, [wide]);
  const close = () => { setOpen(false); burger.current?.focus(); };
  return (
    <div className={route ? "shell" : "shell shell-guest"}>
      <header className="topbar">
        <div className="topbar-in">
          {route ? (
            <>
              <Link className="brand" to={HOME}><Brand t={t} /></Link>
              <button ref={burger} type="button" className="burger" aria-expanded={open} aria-controls="menu"
                aria-label={t("menu.open")} onClick={() => setOpen(true)}>
                <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
              </button>
              <div className="menu-scrim" data-open={open || undefined} aria-hidden="true" onClick={close} />
              <div id="menu" className="menu" data-open={open || undefined}>
                <div className="menu-head">
                  <strong>{t("menu.title")}</strong>
                  <button ref={closeButton} type="button" className="menu-close" aria-label={t("menu.close")} onClick={close}>×</button>
                </div>
                {/* Sur téléphone, la connexion passe en tête du panneau (ordre visuel), la navigation puis les sélecteurs suivent. */}
                <nav className="nav" aria-label={t("nav.label")}>
                  {items.map((item) => (
                    <Link key={item.label} to={item.to} aria-current={section === item.to.name ? "page" : undefined}>
                      <span>{t(item.label)}</span>
                    </Link>
                  ))}
                </nav>
                {actions}
              </div>
            </>
          ) : (
            <p className="brand"><Brand t={t} /></p>
          )}
        </div>
      </header>
      <main className="main" inert={open}>
        {offline && <div className="page page-banner"><p className="banner" role="status">{t("banner.offline")}</p></div>}
        {children}
      </main>
      <footer className="footer" inert={open}>
        <div className="footer-in">
          <div className="footer-left">
            <div className="footer-brand"><Brand t={t} /></div>
            <p className="footer-version">{t("app.version", { version: __APP_VERSION__ })}</p>
          </div>
          <div className="footer-right">
            <p>{t("app.unaffiliated")}</p>
            <p>{t("app.dataOrigin")}</p>
            <p>{t("app.geoBy")}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
