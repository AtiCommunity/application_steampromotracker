import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { StateBadge, stateOf } from "../src/components/StateBadge.tsx";
import { translator } from "../src/i18n/index.ts";
import { game } from "./helpers/data.ts";

afterEach(cleanup);

const NOW = Date.parse("2026-12-05T12:00:00.000Z");
const inHours = (h: number) => new Date(NOW + h * 3_600_000).toISOString();
const state = (over: Parameters<typeof game>[0]) => stateOf(game(over), NOW);

test("moins de 24 h avant la fin : « Dernier jour »", () => {
  expect(state({ endsAt: inHours(23.9) })).toBe("lastDay");
  expect(state({ endsAt: inHours(0.1) })).toBe("lastDay");
});

test("entre 24 h et 3 jours avant la fin : « Se termine bientôt »", () => {
  expect(state({ endsAt: inHours(24) })).toBe("endingSoon");
  expect(state({ endsAt: inHours(71.9) })).toBe("endingSoon");
});

test("à 3 jours ou plus, ou sans date de fin, aucune étiquette d'échéance", () => {
  expect(state({ endsAt: inHours(72) })).toBeNull();
  expect(state({ endsAt: null })).toBeNull();
});

test("une date de fin déjà passée n'affiche rien (la collecte seule décide de « Terminée »)", () => {
  expect(state({ endsAt: inHours(-1) })).toBeNull();
});

test("priorité : Terminée, puis Dernier jour, puis Se termine bientôt, puis Nouveau", () => {
  expect(state({ endedAt: inHours(-2), endsAt: inHours(5), isNew: true })).toBe("ended");
  expect(state({ endsAt: inHours(5), isNew: true })).toBe("lastDay");
  expect(state({ endsAt: inHours(40), isNew: true })).toBe("endingSoon");
  expect(state({ endsAt: inHours(100), isNew: true })).toBe("new");
  expect(state({ isNew: false })).toBeNull();
});

test.each([["fr", "Dernier jour", "Se termine bientôt"], ["en", "Last day", "Ending soon"]] as const)(
  "libellés en %s", (locale, lastDay, soon) => {
    const t = translator(locale);
    render(<StateBadge game={game({ endsAt: inHours(5) })} t={t} now={NOW} />);
    expect(screen.getByText(lastDay)).toBeTruthy();
    cleanup();
    render(<StateBadge game={game({ endsAt: inHours(48) })} t={t} now={NOW} />);
    expect(screen.getByText(soon)).toBeTruthy();
  });
