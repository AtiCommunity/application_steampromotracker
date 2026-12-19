import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CLOSE_DRAG, FilterSheet } from "../src/components/FilterSheet.tsx";
import { translator } from "../src/i18n/index.ts";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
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
  vi.advanceTimersByTime(250);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("un petit glissement ne ferme pas la feuille, elle revient en place", () => {
  const { onClose, grip } = sheet();
  drag(grip, 100, 120);
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog").style.transform).toBe("translateY(0px)");
  // Relâchée, la feuille revient en place par une transition, sans rejouer l'animation d'entrée.
  expect(screen.getByRole("dialog").style.animationName).toBe("none");
  expect(screen.getByRole("dialog").style.transition).toContain("transform");
});

test("glisser vers le haut ne ferme pas la feuille", () => {
  const { onClose, grip } = sheet();
  drag(grip, 300, 100);
  expect(onClose).not.toHaveBeenCalled();
});

// --- Doigt : depuis la poignée, ou depuis le contenu tout en haut ---

/** Un geste de doigt : les ordonnées visitées, et sa durée totale en ms. */
const touch = (target: HTMLElement, steps: number[], ms = 160) => {
  fireEvent.touchStart(target, { touches: [{ clientY: steps[0] }] });
  for (const y of steps.slice(1)) fireEvent.touchMove(target, { touches: [{ clientY: y }] });
  vi.advanceTimersByTime(ms);
  fireEvent.touchEnd(target, { changedTouches: [{ clientY: steps.at(-1) }] });
};

test("doigt : un long glissement vers le bas depuis le contenu tout en haut ferme la feuille", () => {
  const { onClose } = sheet();
  touch(screen.getByText("Filtres"), [100, 140, 220]);
  vi.advanceTimersByTime(250);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("doigt : le contenu défilé n'est pas pris pour un glissement de la feuille", () => {
  const { onClose } = sheet();
  const body = screen.getByText("Filtres").parentElement!;
  Object.defineProperty(body, "scrollTop", { value: 40, configurable: true });
  touch(screen.getByText("Filtres"), [100, 140, 260]);
  expect(onClose).not.toHaveBeenCalled();
});

test("doigt : un petit glissement lent revient en place, un geste vif ferme", () => {
  const { onClose } = sheet();
  touch(screen.getByText("Filtres"), [100, 120, 140], 600);
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog").style.transform).toBe("translateY(0px)");
  touch(screen.getByText("Filtres"), [100, 140, 180], 40);
  vi.advanceTimersByTime(250);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("doigt : depuis la poignée, même contenu défilé, un glissement ferme", () => {
  const { onClose, grip } = sheet();
  const body = screen.getByText("Filtres").parentElement!;
  Object.defineProperty(body, "scrollTop", { value: 40, configurable: true });
  touch(grip, [100, 150, 230]);
  vi.advanceTimersByTime(250);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("la feuille ouverte retient le « tirer pour actualiser » de la page, et le rend en se fermant", () => {
  sheet();
  expect(document.documentElement.style.overscrollBehaviorY).toBe("contain");
  cleanup();
  expect(document.documentElement.style.overscrollBehaviorY).toBe("");
});

test("la feuille ne se ferme qu'au-delà de la moitié de sa hauteur, sauf geste vif", () => {
  const { onClose, grip } = sheet();
  vi.spyOn(screen.getByRole("dialog"), "offsetHeight", "get").mockReturnValue(400);
  const slow = (to: number) => {
    fireEvent.pointerDown(grip, { clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(grip, { clientY: to, pointerId: 1 });
    vi.advanceTimersByTime(800);
    fireEvent.pointerUp(grip, { clientY: to, pointerId: 1 });
  };
  slow(100 + 150); // 150 px sur 400 : revient en place
  expect(onClose).not.toHaveBeenCalled();
  slow(100 + 210); // plus de la moitié : se ferme
  vi.advanceTimersByTime(250);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("doigt : des filtres remontés jusqu'en haut en un seul geste ne ferment pas la feuille", () => {
  const { onClose } = sheet();
  const target = screen.getByText("Filtres");
  const body = target.parentElement!;
  let top = 40;
  Object.defineProperty(body, "scrollTop", { get: () => top, configurable: true });
  fireEvent.touchStart(target, { touches: [{ clientY: 100 }] });
  fireEvent.touchMove(target, { touches: [{ clientY: 140 }] });
  top = 0; // le défilement a atteint le haut en cours de geste
  fireEvent.touchMove(target, { touches: [{ clientY: 400 }] });
  vi.advanceTimersByTime(800);
  fireEvent.touchEnd(target, { changedTouches: [{ clientY: 400 }] });
  expect(onClose).not.toHaveBeenCalled();
});

test("à la fermeture au glissement, la feuille descend et le fond s'estompe avant de disparaître", () => {
  const { onClose, grip } = sheet();
  drag(grip, 100, 100 + CLOSE_DRAG + 10);
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog").style.transform).toBe("translateY(100%)");
  expect(document.querySelector(".filter-backdrop-leaving")).not.toBeNull();
  vi.advanceTimersByTime(250);
  expect(onClose).toHaveBeenCalledTimes(1);
});
