import type { FailureReason, Profile, WeeksResponse } from "../../../server/src/api.ts";

export type WeekNotice =
  | { kind: "pending" }
  | { kind: "failed"; reason: FailureReason; lastSuccessAt: string | null }
  | { kind: "library_stale"; readAt: string }
  | { kind: "personal_key_invalid" };

/** Ce qu'il faut dire sur l'état de la collecte. */
export function weekNotices(weeks: WeeksResponse, profile: Profile): WeekNotice[] {
  const notices: WeekNotice[] = [];
  if (weeks.lastFailure) {
    notices.push({ kind: "failed", reason: weeks.lastFailure.reason, lastSuccessAt: weeks.lastSuccessAt });
  } else if (!weeks.lastSuccessAt) notices.push({ kind: "pending" });
  if (weeks.libraryWarning) notices.push({ kind: "library_stale", readAt: weeks.libraryWarning.readAt });
  if (profile.personalKeyInvalid) notices.push({ kind: "personal_key_invalid" });
  return notices;
}
