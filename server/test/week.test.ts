import { expect, test } from "vitest";
import { lastDue, parisDate, weekStart } from "../src/selection/week.ts";

test.each([["2026-11-30", "2026-11-30"], ["2026-12-06", "2026-11-30"], ["2027-01-01", "2026-12-28"]])(
  "le lundi de %s est %s", (day, monday) => expect(weekStart(day)).toBe(monday));

test("le jour est celui de Paris", () => {
  expect(parisDate(new Date("2026-11-30T23:30:00Z"))).toBe("2026-12-01");
});

test.each([
  ["2026-12-01T03:59:00Z", "2026-11-30T04:00:00.000Z"],
  ["2026-12-01T04:00:00Z", "2026-12-01T04:00:00.000Z"],
  ["2026-07-01T10:00:00Z", "2026-07-01T03:00:00.000Z"],
  ["2027-03-28T10:00:00Z", "2027-03-28T03:00:00.000Z"],
  ["2026-10-25T10:00:00Z", "2026-10-25T04:00:00.000Z"],
  ["2027-03-28T02:59:00Z", "2027-03-27T04:00:00.000Z"],
])("dernier 5 h de Paris passé à %s : %s", (now, due) => {
  expect(lastDue(new Date(now)).toISOString()).toBe(due);
});

test.each([
  // Décalage de 2 h 40 : le créneau est 7 h 40 (heure de Paris), le jour même ou la veille.
  ["2026-12-01T06:39:00Z", "2026-11-30T06:40:00.000Z"],
  ["2026-12-01T06:40:00Z", "2026-12-01T06:40:00.000Z"],
])("dernier créneau décalé de 2 h 40 passé à %s : %s", (now, due) => {
  expect(lastDue(new Date(now), 160 * 60_000).toISOString()).toBe(due);
});

test("un décalage qui passe minuit reste le créneau du jour précédent", () => {
  // 5 h + 21 h 20 = 2 h 20 le lendemain : à 10 h le 2 décembre, le dernier créneau est celui du 2, 2 h 20 (Paris).
  expect(lastDue(new Date("2026-12-02T09:00:00Z"), 1280 * 60_000).toISOString()).toBe("2026-12-02T01:20:00.000Z");
  expect(lastDue(new Date("2026-12-02T01:00:00Z"), 1280 * 60_000).toISOString()).toBe("2026-12-01T01:20:00.000Z");
});
