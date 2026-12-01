import type { Game, Locale } from "../../../server/src/api.ts";
import { formatPrice } from "../format.ts";
import type { Translate } from "../i18n/index.ts";

export function PriceBlock({ game, locale, t }: { game: Game; locale: Locale; t: Translate }) {
  return (
    <div className={game.endedAt ? "price price-off" : "price"}>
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
