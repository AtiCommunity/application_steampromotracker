import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { shellPlugin } from "./build/shell.ts";

export default defineConfig({
  plugins: [react(), shellPlugin()],
  test: { environment: "jsdom", include: ["test/**/*.test.{ts,tsx}"], restoreMocks: true },
});
