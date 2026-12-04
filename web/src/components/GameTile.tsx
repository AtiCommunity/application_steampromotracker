import type { Game, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";
import { GameArt } from "./GameArt.tsx";
import { FEATURE_TAGS, LIST_TAGS, Tags } from "./Tags.tsx";
import { PriceBlock } from "./PriceBlock.tsx";
import { StateBadge } from "./StateBadge.tsx";
import { useGameLink } from "./useGameLink.ts";

export function GameTile({ game, locale, t, selected = false, className, onOpen }: {
  game: Game; locale: Locale; t: Translate; selected?: boolean; className?: string; onOpen(appid: number): void;
}) {
  const link = useGameLink(game.appid, onOpen);
  return (
    <li className={className}>
      <a className="tile" {...link} aria-current={selected ? "true" : undefined}>
        <GameArt src={game.imageUrl} name={game.name} />
        <div className="tile-body">
          <h3>{game.name}</h3>
          <p className="tile-meta">
            <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
            <StateBadge game={game} t={t} />
          </p>
          <Tags tags={game.tags} t={t} limit={className?.includes("feature") ? FEATURE_TAGS : LIST_TAGS} />
        </div>
        <PriceBlock game={game} locale={locale} t={t} />
      </a>
    </li>
  );
}
