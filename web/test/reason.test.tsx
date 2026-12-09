import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { GameRow } from "../src/components/GameRow.tsx";
import { GameTile } from "../src/components/GameTile.tsx";
import { translator } from "../src/i18n/index.ts";
import { game } from "./helpers/data.ts";

afterEach(cleanup);

test("la raison s'affiche sur la carte et sur la ligne, en français et en anglais", () => {
  const withReason = game({ reason: { kind: "played", appid: 7, name: "Mon jeu" } });
  render(<ul><GameTile game={withReason} locale="fr" t={translator("fr")} onOpen={() => {}} /></ul>);
  expect(screen.getByText("Parce que vous avez joué à Mon jeu")).toBeTruthy();
  cleanup();
  render(<ul><GameTile game={withReason} locale="en" t={translator("en")} onOpen={() => {}} /></ul>);
  expect(screen.getByText("Because you played Mon jeu")).toBeTruthy();
  cleanup();
  render(<ul><GameRow game={{ ...withReason, reason: { kind: "wishlist", appid: 8, name: "Rêve" } }} locale="fr" t={translator("fr")} variant="rating" onOpen={() => {}} /></ul>);
  expect(screen.getByText("Dans votre liste de souhaits : Rêve")).toBeTruthy();
});

test("sans raison, aucune ligne", () => {
  const { container } = render(<ul><GameTile game={game()} locale="fr" t={translator("fr")} onOpen={() => {}} /></ul>);
  expect(container.querySelector(".reason")).toBeNull();
});
