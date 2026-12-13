import type { Game, Locale } from "../../../server/src/api.ts";
import { isEnded, nowMs } from "../data/clock.ts";
import { formatPrice } from "../format.ts";
import type { Translate } from "../i18n/index.ts";

/** Les prix longs (quatre chiffres, devises à symbole large) rétrécissent pour garder le bloc de la même largeur partout. */
const lengthClass = (price: string) => (price.length >= 14 ? " price-xlong price-xxlong" : price.length >= 10 ? " price-xlong" : price.length >= 8 ? " price-long" : "");

/** Un jeu à −100 % : gratuit le temps de la promo. Une promo finie n'est plus mise en valeur. */
export const isFree = (game: Game) => game.discountPct >= 100 && !isEnded(game, nowMs());

/** Ruban dans le coin haut droit d'une carte (`.tile`) ; `onArt` : étiquette dans le coin de l'image (les cartes en ligne ont ♥ et ⋯ à droite). */
export function FreeRibbon({ game, t, onArt = false }: { game: Game; t: Translate; onArt?: boolean }) {
  return isFree(game) ? <span className={onArt ? "ribbon-free ribbon-art" : "ribbon-free"} aria-hidden="true">{t("game.free")}</span> : null;
}

export function PriceBlock({ game, locale, t }: { game: Game; locale: Locale; t: Translate }) {
  return (
    <div className={`${isEnded(game, nowMs()) ? "price price-off" : "price"}${isFree(game) ? " price-free" : ""}${lengthClass(game.formattedPrice)}`}>
      <strong>{t("price.discount", { pct: game.discountPct })}</strong>
      <span className="price-values">
        <span className="sr-only">{t("price.original")} </span>
        <s>{formatPrice(game.originalCents, game.country, locale)}</s>
        <span className="sr-only"> {t("price.final")} </span>
        <em>{game.formattedPrice}</em>
      </span>
    </div>
  );
}
