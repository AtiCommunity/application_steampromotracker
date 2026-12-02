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
