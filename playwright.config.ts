import { defineConfig, devices } from "@playwright/test";

// URL e chave publica do Supabase local, as mesmas do app.
try {
  process.loadEnvFile(".env.local");
} catch {
  // No CI, o workflow grava o .env.local antes.
}

/**
 * E2E contra o Supabase local (`supabase start`, com o seed) e o app em
 * http://127.0.0.1:3000. No CI, o Playwright sobe o `npm start` depois do build;
 * na maquina, reaproveita o `npm run dev` que ja estiver rodando.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: process.env.CI ? "npm start -- -H 127.0.0.1 -p 3000" : "npm run dev -- -H 127.0.0.1",
    url: "http://127.0.0.1:3000/login",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
