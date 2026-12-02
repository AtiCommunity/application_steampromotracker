/** Essais dans de vrais navigateurs, contre l'application construite et une fausse API. */
import { defineConfig, devices } from "@playwright/test";

const ENGINES = {
  chromium: {
    ...devices["Desktop Chrome"],
    // Un Chromium déjà installé, quand le téléchargement de celui de Playwright est impossible.
    launchOptions: process.env["E2E_CHROMIUM_PATH"] ? { executablePath: process.env["E2E_CHROMIUM_PATH"] } : {},
  },
  firefox: devices["Desktop Firefox"],
  webkit: devices["Desktop Safari"],
};

const wanted = (process.env["E2E_BROWSERS"] ?? "chromium,firefox,webkit").split(",").map((name) => name.trim());

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.spec.ts",
  outputDir: "test-results",
  reporter: [["list"]],
  forbidOnly: true,
  use: { baseURL: "http://127.0.0.1:4173", locale: "fr-FR" },
  projects: wanted.map((name) => {
    const engine = ENGINES[name as keyof typeof ENGINES];
    if (!engine) throw new Error(`navigateur inconnu dans E2E_BROWSERS : ${name}`);
    return { name, use: engine };
  }),
  webServer: { command: "node e2e/fake-server.ts", url: "http://127.0.0.1:4173/", reuseExistingServer: false },
});
