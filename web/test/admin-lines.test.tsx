import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LineChart } from "../src/components/AdminCharts.tsx";

const days = [{ key: "d1", label: "1 déc." }, { key: "d2", label: "2 déc." }, { key: "d3", label: "3 déc." }];
const lines = [
  { key: "a", label: "Accueil", color: "red", values: [1, 5, 3] },
  { key: "b", label: "Tout", color: "blue", values: [2, 0, 4] },
];

afterEach(cleanup);
describe("courbes interactives de la page des statistiques", () => {
  it("lit un jour aux flèches du clavier", () => {
    render(<LineChart days={days} lines={lines} empty="vide" label="Pages" />);
    const chart = screen.getByRole("img", { name: "Pages" });
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(screen.getByText(/2 déc\. · Accueil 5 · Tout 0/)).toBeTruthy();
  });
  it("masque une série au clic sur sa légende", () => {
    const { container } = render(<LineChart days={days} lines={lines} empty="vide" label="Pages" />);
    expect(container.querySelectorAll("polyline")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Tout" }));
    expect(container.querySelectorAll("polyline")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Tout" }).getAttribute("aria-pressed")).toBe("false");
  });
  it("affiche le texte vide sans donnée", () => {
    render(<LineChart days={days} lines={[{ ...lines[0]!, values: [0, 0, 0] }]} empty="vide" label="Pages" />);
    expect(screen.getByText("vide")).toBeTruthy();
  });
});
