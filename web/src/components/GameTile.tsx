import type { Game, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";
import { parseRoute, routeUrl } from "../router.ts";
import { GameArt } from "./GameArt.tsx";
import { PriceBlock } from "./PriceBlock.tsx";

export function GameTile({ game, locale, t, selected = false, onOpen }: {
  game: Game; locale: Locale; t: Translate; selected?: boolean; onOpen(appid: number): void;
}) {
  // La semaine et l'onglet ouverts font partie du lien.
  const here = parseRoute(location.pathname, location.search);
  const href = routeUrl(here.name === "week"
    ? { ...here, game: game.appid }
    : { name: "week", weekStart: null, category: null, game: game.appid });
  return (
    <li>
      <a className="tile" href={href} data-appid={game.appid} aria-current={selected ? "true" : undefined}
        onClick={(event) => {
          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onOpen(game.appid);
        }}>
        <GameArt src={game.imageUrl} name={game.name} />
        <div className="tile-body">
          <h3>{game.name}</h3>
          <p className="tile-meta">
            <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
            {game.endedAt
              ? <span className="badge badge-ended">{t("game.ended")}</span>
              : game.isNew && <span className="badge">{t("game.new")}</span>}
          </p>
        </div>
        <PriceBlock game={game} locale={locale} t={t} />
      </a>
    </li>
  );
}
