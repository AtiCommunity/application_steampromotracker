import { describe, expect, it } from "vitest";
import { DEFAULT_ADMIN, readAdminPrefs, saveAdminPrefs } from "../src/device/admin.ts";

const store = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } as Storage; };
const TABS = ["overview", "activity"]; const PERIODS = ["7", "30", "90"];

describe("réglages de la page des statistiques", () => {
  it("rend les valeurs par défaut sans rien de gardé", () => expect(readAdminPrefs(TABS, PERIODS, store())).toEqual(DEFAULT_ADMIN));
  it("retrouve ce qui a été gardé", () => {
    const s = store(); saveAdminPrefs({ days: "7", tab: "activity" }, s);
    expect(readAdminPrefs(TABS, PERIODS, s)).toEqual({ days: "7", tab: "activity" });
  });
  it("ignore une valeur inconnue ou illisible", () => {
    const s = store(); s.setItem("admin:reglages", JSON.stringify({ days: "999", tab: "x" }));
    expect(readAdminPrefs(TABS, PERIODS, s)).toEqual(DEFAULT_ADMIN);
    s.setItem("admin:reglages", "{pas du json");
    expect(readAdminPrefs(TABS, PERIODS, s)).toEqual(DEFAULT_ADMIN);
  });
  it("ne lève pas sans stockage", () => { expect(readAdminPrefs(TABS, PERIODS, null)).toEqual(DEFAULT_ADMIN); saveAdminPrefs(DEFAULT_ADMIN, null); });
});
