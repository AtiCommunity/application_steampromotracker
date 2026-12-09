import type { Translate } from "../i18n/index.ts";

/** Un petit bandeau flottant (il ne décale rien) : « Nouvelles promos · Actualiser ». Il ne prend pas le focus. */
export function LiveBanner({ t, otherDevice, onRefresh, onDismiss }: {
  t: Translate; otherDevice: boolean; onRefresh(): void; onDismiss(): void;
}) {
  return (
    <div className="live-banner" role="status">
      <span>{t(otherDevice ? "live.otherDevice" : "live.newDeals")}</span>
      <button type="button" className="button" onClick={onRefresh}>{t("live.refresh")}</button>
      <button type="button" className="button button-quiet live-close" onClick={onDismiss} aria-label={t("live.dismiss")}>✕</button>
    </div>
  );
}
