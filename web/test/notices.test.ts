import { expect, test } from "vitest";
import { weekNotices } from "../src/data/notices.ts";
import { profile, weeks } from "./helpers/data.ts";

const failure = { at: "2026-12-01T04:00:00Z", reason: "steam_unavailable" as const };

test("tout va bien : rien à dire", () => {
  expect(weekNotices(weeks(), profile())).toEqual([]);
});

test("aucune collecte encore : en attente", () => {
  expect(weekNotices(weeks({ weeks: [], lastSuccessAt: null }), profile())).toEqual([{ kind: "pending" }]);
});

test("échec après une réussite : la date de cette réussite l'accompagne", () => {
  expect(weekNotices(weeks({ lastFailure: failure }), profile()))
    .toEqual([{ kind: "failed", reason: "steam_unavailable", lastSuccessAt: "2026-12-01T04:00:00.000Z" }]);
});

test("bibliothèque inaccessible sans aucune liste : un échec, jamais une attente", () => {
  const data = weeks({ weeks: [], lastSuccessAt: null, lastFailure: { ...failure, reason: "library_inaccessible" } });
  expect(weekNotices(data, profile())).toEqual([{ kind: "failed", reason: "library_inaccessible", lastSuccessAt: null }]);
});

test("bibliothèque ancienne et clé personnelle refusée", () => {
  const data = weeks({ libraryWarning: { readAt: "2026-11-20T04:00:00Z" } });
  expect(weekNotices(data, profile({ hasPersonalKey: true, personalKeyInvalid: true }))).toEqual([
    { kind: "library_stale", readAt: "2026-11-20T04:00:00Z" }, { kind: "personal_key_invalid" },
  ]);
});
