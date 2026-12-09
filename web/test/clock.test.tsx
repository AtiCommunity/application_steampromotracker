import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { StateBadge } from "../src/components/StateBadge.tsx";
import { GameTile } from "../src/components/GameTile.tsx";
import { countdownMinutes, isEnded, nextChange, nextNowDeadline, setServerOffset } from "../src/data/clock.ts";
import { translator } from "../src/i18n/index.ts";
import { game } from "./helpers/data.ts";

const NOW = Date.parse("2026-12-05T12:00:00.000Z");
const H = 3_600_000;
const at = (ms: number) => new Date(ms).toISOString();

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); setServerOffset(0); });
afterEach(() => { cleanup(); vi.useRealTimers(); setServerOffset(0); });

test("nextChange : aucun jeu à suivre sans date de fin, déjà terminé ou fin passée", () => {
  expect(nextChange({ endsAt: null, endedAt: null }, NOW)).toBeNull();
  expect(nextChange({ endsAt: at(NOW + H), endedAt: at(NOW - H) }, NOW)).toBeNull();
  expect(nextChange({ endsAt: at(NOW - 1), endedAt: null }, NOW)).toBeNull();
});

test("nextChange : 3 jours, 24 h, 1 h avant la fin, puis chaque minute, puis la fin", () => {
  const end = NOW + 100 * H;
  const dates = { endsAt: at(end), endedAt: null };
  expect(nextChange(dates, NOW)).toBe(end - 72 * H);
  expect(nextChange(dates, end - 72 * H)).toBe(end - 24 * H);
  expect(nextChange(dates, end - 24 * H)).toBe(end - H);
  expect(nextChange(dates, end - H)).toBe(end - 59 * 60_000);
  expect(nextChange(dates, end - 30_000)).toBe(end);
});

test("nextNowDeadline prend la plus proche échéance de plusieurs jeux", () => {
  const a = { endsAt: at(NOW + 80 * H), endedAt: null }; const b = { endsAt: at(NOW + 30 * H), endedAt: null };
  expect(nextNowDeadline([a, b], NOW)).toBe(NOW + 6 * H);
  expect(nextNowDeadline([], NOW)).toBeNull();
});

test("isEnded et countdownMinutes", () => {
  expect(isEnded({ endsAt: at(NOW - 1), endedAt: null }, NOW)).toBe(true);
  expect(isEnded({ endsAt: at(NOW + 1000), endedAt: null }, NOW)).toBe(false);
  expect(countdownMinutes({ endsAt: at(NOW + 42 * 60_000 - 1000), endedAt: null }, NOW)).toBe(42);
  expect(countdownMinutes({ endsAt: at(NOW + 2 * H), endedAt: null }, NOW)).toBeNull();
});

test("une carte passe de « Dernier jour » à « Terminée » à l'instant de fin, sans autre rendu", () => {
  const t = translator("fr");
  const g = game({ endsAt: at(NOW + 5 * H) });
  render(<ul><GameTile game={g} locale="fr" t={t} onOpen={() => {}} /></ul>);
  expect(screen.getByText("Dernier jour")).toBeTruthy();
  act(() => { vi.setSystemTime(NOW + 5 * H + 1000); vi.advanceTimersByTime(5 * H + 1000); });
  expect(screen.getByText("Terminée")).toBeTruthy();
  expect(document.querySelector(".tile-ended")).not.toBeNull();
});

test("dans la dernière heure, le badge montre le temps restant", () => {
  const t = translator("fr");
  render(<StateBadge game={game({ endsAt: at(NOW + 42 * 60_000 - 1000) })} t={t} />);
  expect(screen.getByText("42 min")).toBeTruthy();
});

test("appareil en avance de 10 min : « Terminée » n'apparaît pas trop tôt (écart du serveur appliqué)", () => {
  setServerOffset(-600_000);
  vi.setSystemTime(NOW + 600_000); // l'heure de l'appareil est NOW + 10 min, celle du serveur NOW
  const t = translator("fr");
  render(<StateBadge game={game({ endsAt: at(NOW + 5 * 60_000) })} t={t} />);
  expect(screen.queryByText("Terminée")).toBeNull();
  expect(screen.getByText("5 min")).toBeTruthy();
});
