import type { Game, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";
import { GameArt } from "./GameArt.tsx";
import { FEATURE_TAGS, LIST_TAGS, Tags } from "./Tags.tsx";
import { FreeRibbon, PriceBlock, isFree } from "./PriceBlock.tsx";
import { Reason } from "./Reason.tsx";
import { isEnded, useGameClock } from "../data/clock.ts";
import { OwnedMarks } from "./OwnedMarks.tsx";
import { StateBadge } from "./StateBadge.tsx";
import { useGameLink } from "./useGameLink.ts";

export function GameTile({ game, locale, t, selected = false, className, onOpen }: {
  game: Game; locale: Locale; t: Translate; selected?: boolean; className?: string; onOpen(appid: number): void;
}) {
  const link = useGameLink(game.appid, onOpen);
  const ended = isEnded(game, useGameClock(game));
  return (
    <li className={className}>
      <a className={`${isFree(game) ? "tile tile-free" : "tile"}${ended ? " tile-ended" : ""}`} {...link} aria-current={selected ? "true" : undefined}>
        <GameArt src={game.imageUrl} name={game.name} />
        <StateBadge game={game} t={t} />
        <FreeRibbon game={game} t={t} />
        <div className="tile-body">
          <h3>{game.name}<OwnedMarks game={game} t={t} /></h3>
          <p className="tile-meta">
            <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
          </p>
          {className?.includes("feature") && <Reason game={game} t={t} />}
          <Tags tags={game.tags} t={t} limit={className?.includes("feature") ? FEATURE_TAGS : LIST_TAGS} />
        </div>
        <PriceBlock game={game} locale={locale} t={t} />
      </a>
    </li>
  );
}
