import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { GameTile } from "../src/components/GameTile.tsx";
import { PriceBlock, isFree } from "../src/components/PriceBlock.tsx";
import { translator } from "../src/i18n/index.ts";
import { game } from "./helpers/data.ts";

afterEach(cleanup);
const t = translator("fr");
const free = () => game({ discountPct: 100, finalCents: 0, originalCents: 2999, formattedPrice: "0,00 €" });

test("gratuit seulement à −100 % et tant que la promo dure", () => {
  expect(isFree(free())).toBe(true);
  expect(isFree(game({ discountPct: 99 }))).toBe(false);
  expect(isFree({ ...free(), endedAt: "2026-12-01T04:00:00.000Z" })).toBe(false);
});

test("la carte d'un jeu gratuit a le ruban et la classe, sans doublon de −100 %", () => {
  const { container } = render(<ul><GameTile game={free()} locale="fr" t={t} onOpen={() => {}} /></ul>);
  expect(container.querySelector(".tile.tile-free")).not.toBeNull();
  expect(container.querySelector(".ribbon-free")?.textContent).toBe("Gratuit");
  expect(screen.getByText("-100 %")).toBeTruthy();
});

test("une carte à −50 % n'a ni ruban ni classe", () => {
  const { container } = render(<ul><GameTile game={game()} locale="fr" t={t} onOpen={() => {}} /></ul>);
  expect(container.querySelector(".tile-free, .ribbon-free")).toBeNull();
});

test("le bloc de prix d'un jeu gratuit porte price-free", () => {
  const { container } = render(<PriceBlock game={free()} locale="fr" t={t} />);
  expect(container.querySelector(".price-free")).not.toBeNull();
});
