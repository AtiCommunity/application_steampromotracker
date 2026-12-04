import type { Game, Locale } from "../../../server/src/api.ts";
import { formatPrice } from "../format.ts";
import type { Translate } from "../i18n/index.ts";

/** Les prix longs (quatre chiffres, devises à symbole large) rétrécissent pour garder le bloc de la même largeur partout. */
const lengthClass = (price: string) => (price.length >= 10 ? " price-xlong" : price.length >= 8 ? " price-long" : "");

export function PriceBlock({ game, locale, t }: { game: Game; locale: Locale; t: Translate }) {
  return (
    <div className={`${game.endedAt ? "price price-off" : "price"}${lengthClass(game.formattedPrice)}`}>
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
