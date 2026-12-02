import type { Locale } from "../../../server/src/api.ts";
import type { WeekNotice } from "../data/notices.ts";
import { formatDate } from "../format.ts";
import type { Translate } from "../i18n/index.ts";
import { Link } from "./Link.tsx";

export function Notices({ notices, locale, t }: { notices: WeekNotice[]; locale: Locale; t: Translate }) {
  return <>{notices.map((notice) => {
    if (notice.kind === "pending") return <p key={notice.kind} className="notice" role="status">{t("week.pending")}</p>;
    if (notice.kind === "personal_key_invalid") {
      return <p key={notice.kind} className="notice notice-error">{t("week.keyInvalid")}</p>;
    }
    if (notice.kind === "library_stale") {
      return <p key={notice.kind} className="notice notice-error">{t("week.libraryStale", { date: formatDate(notice.readAt, locale) })}</p>;
    }
    const reason = t(`failure.${notice.reason}`);
    return (
      <div key={notice.kind} className="notice notice-error">
        <p>{notice.lastSuccessAt
          ? t("week.failedWithList", { reason, date: formatDate(notice.lastSuccessAt, locale) })
          : t("week.failedWithoutList", { reason })}</p>
        {notice.reason === "library_inaccessible" && (
          <p>{t("week.libraryHelp")} <Link to={{ name: "settings" }}>{t("week.libraryHelpLink")}</Link>.</p>
        )}
      </div>
    );
  })}</>;
}
