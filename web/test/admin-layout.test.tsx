import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Admin } from "../src/views/Admin.tsx";
import type { Api } from "../src/api/client.ts";

const overview = {
  totals: { accounts: 3, newAccounts7: 1, active1: 1, active7: 2, active30: 3, visitors30: 5, pushDevices: 1, pushAccounts: 1 },
  daily: [{ day: "2026-12-17", accounts: 1, visitors: 2 }, { day: "2026-12-18", accounts: 2, visitors: 3 }],
  countries: [{ key: "FR", hits: 4 }], locales: [{ key: "fr", hits: 4 }], devices: [{ key: "pc", hits: 4 }],
  views: [{ key: "home", hits: 4 }], viewsDaily: [{ day: "2026-12-18", key: "home", hits: 4 }], status: [],
};
const api = (async (_m: string, path: string) => {
  const data = path.includes("/overview") ? overview : path.includes("/accounts") ? { accounts: [] } : {};
  return { ok: true, status: 200, data };
}) as unknown as Api;

afterEach(() => { cleanup(); localStorage.clear(); });

describe("page des statistiques : menu latéral", () => {
  it("affiche le menu et passe d'une rubrique à l'autre", async () => {
    render(<Admin api={api} language="fr" />);
    const nav = await screen.findByRole("navigation");
    expect(nav.querySelectorAll("button")).toHaveLength(7);
    expect(nav.querySelector("[aria-current=page]")?.textContent).toContain("Vue d'ensemble");
    fireEvent.click(screen.getByRole("button", { name: /Rubriques/ }));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Rubriques"));
  });
  it("garde la période choisie au rechargement", async () => {
    const first = render(<Admin api={api} language="fr" />);
    fireEvent.click(await screen.findByRole("button", { name: "7 jours" }));
    first.unmount();
    render(<Admin api={api} language="fr" />);
    expect((await screen.findByRole("button", { name: "7 jours" })).getAttribute("aria-pressed")).toBe("true");
  });
});
