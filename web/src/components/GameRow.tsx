import { useId } from "react";
import type { Game, Locale } from "../../../server/src/api.ts";
import type { Translate } from "../i18n/index.ts";
import { GameArt } from "./GameArt.tsx";
import { MarkMenu } from "./MarkMenu.tsx";
import { PriceBlock, isFree } from "./PriceBlock.tsx";
import { LIST_TAGS, Tags } from "./Tags.tsx";
import { isEnded, useGameClock } from "../data/clock.ts";
import { StateBadge } from "./StateBadge.tsx";
import { useGameLink } from "./useGameLink.ts";

/** « rating » : classement numéroté avec le nombre d'avis ; « discount » : la remise en grand. */
export type RowVariant = "plain" | "rating" | "discount";

export function GameRow({ game, variant, position, owned = false, locale, t, selected = false, onOpen }: {
  /** Le jeu est dans la bibliothèque du compte (liste « Possédés »). */
  owned?: boolean;
  game: Game; variant: RowVariant; position?: number; locale: Locale; t: Translate; selected?: boolean;
  onOpen(appid: number): void;
}) {
  const link = useGameLink(game.appid, onOpen);
  const nameId = useId();
  const ended = isEnded(game, useGameClock(game));
  return (
    <li>
      <a className={`${isFree(game) ? "tile-free " : ""}${ended ? "tile-ended " : ""}tile tile-row tile-row-${variant}${position !== undefined ? " tile-row-numbered" : ""}`} {...link} aria-current={selected ? "true" : undefined}>
        {position !== undefined && <span className="row-position">{position}</span>}
        <GameArt src={game.imageUrl} name={game.name} />
        <StateBadge game={game} t={t} />
        <div className="row-body">
          <h3 id={nameId} title={game.name}>{isFree(game) && <span className="pill-free">{t("game.free")}</span>}{game.name}{owned && <span className="pill-owned">{t("game.owned")}</span>}</h3>
          <p className="tile-meta">
            <span>{game.reviewPercent === null ? t("game.noReviews") : t("game.reviews", { pct: game.reviewPercent })}</span>
            {variant === "rating" && game.reviewPercent !== null &&
              <span className="row-count">{t("game.reviewCount", { count: game.reviewCount.toLocaleString(locale) })}</span>}
          </p>
          <Tags tags={game.tags} t={t} limit={LIST_TAGS} />
        </div>
        <PriceBlock game={game} locale={locale} t={t} />
      </a>
      <MarkMenu game={game} t={t} describedBy={nameId} />
    </li>
  );
}
