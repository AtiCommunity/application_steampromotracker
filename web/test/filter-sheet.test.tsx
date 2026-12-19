import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { CLOSE_DRAG, FilterSheet } from "../src/components/FilterSheet.tsx";
import { translator } from "../src/i18n/index.ts";

afterEach(cleanup);
const t = translator("fr");

function sheet() {
  const onClose = vi.fn();
  render(<FilterSheet total={12} t={t} onClose={onClose}><p>Filtres</p></FilterSheet>);
  return { onClose, grip: screen.getByTestId("filter-sheet-grip") };
}
const drag = (grip: HTMLElement, from: number, to: number) => {
  fireEvent.pointerDown(grip, { clientY: from, pointerId: 1 });
  fireEvent.pointerMove(grip, { clientY: to, pointerId: 1 });
  fireEvent.pointerUp(grip, { clientY: to, pointerId: 1 });
};

test("un long glissement vers le bas sur la poignée ferme la feuille", () => {
  const { onClose, grip } = sheet();
  drag(grip, 100, 100 + CLOSE_DRAG + 10);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("un petit glissement ne ferme pas la feuille, elle revient en place", () => {
  const { onClose, grip } = sheet();
  drag(grip, 100, 120);
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog").style.transform).toBe("");
});

test("glisser vers le haut ne ferme pas la feuille", () => {
  const { onClose, grip } = sheet();
  drag(grip, 300, 100);
  expect(onClose).not.toHaveBeenCalled();
});
