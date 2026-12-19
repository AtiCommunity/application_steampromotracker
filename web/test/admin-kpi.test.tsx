import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CountUp, Sparkline } from "../src/components/AdminCharts.tsx";

describe("KPI animés de la page des statistiques", () => {
  it("le chiffre finit sur sa valeur", async () => {
    render(<p data-testid="n"><CountUp value={42} duration={30} /></p>);
    await waitFor(() => expect(screen.getByTestId("n").textContent).toBe("42"));
  });
  it("pas de mini-courbe sans tendance", () => {
    const { container } = render(<><Sparkline values={[0, 0, 0]} /><Sparkline values={[3]} /></>);
    expect(container.querySelector("svg")).toBeNull();
  });
  it("dessine une mini-courbe décorative", () => {
    const { container } = render(<Sparkline values={[1, 3, 2]} />);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector("polyline")).not.toBeNull();
  });
});
