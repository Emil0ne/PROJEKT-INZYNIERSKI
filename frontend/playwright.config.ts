import { defineConfig } from '@playwright/test';

/**
 * Testy e2e i responsywności (Playwright).
 *
 *   npm run test:e2e                      – wszystkie szerokości (375 / 768 / 1280 px)
 *   npm run test:e2e -- --project=telefon-375
 *
 * Aplikacja startuje w trybie demo (bez backendu) na porcie 5174 – plik `.env.e2e` wyłącza
 * VITE_API_URL niezależnie od lokalnego `.env.local`. Drugi serwer (port 5175, `.env.e2eapi`) ma
 * włączony backend – odpowiedzi API podstawia test (e2e/ai-plan.spec.ts). Lokalnie testy używają zainstalowanego
 * Chrome; w CI (zmienna CI) – przeglądarki Playwrighta (`npx playwright install chromium`).
 * Zrzuty ekranu do raportu trafiają do `e2e-screenshots/<szerokość>/`.
 */
const PORT = 5174;
const BASE_URL = `http://localhost:${PORT}`;
/** Aplikacja zbudowana z włączonym backendem (zapytania /api/* przechwytuje test). */
const API_MODE_PORT = 5175;

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    trace: 'retain-on-failure',
    channel: process.env.CI ? undefined : 'chrome',
  },
  projects: [
    { name: 'telefon-375', use: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: 'tablet-768', use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: 'desktop-1280', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [
    {
      command: `npm run dev -- --mode e2e --port ${PORT} --strictPort`,
      url: BASE_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `npm run dev -- --mode e2eapi --port ${API_MODE_PORT} --strictPort`,
      url: `http://localhost:${API_MODE_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      // Vite przekazuje tu ostrzeżenia z konsoli przeglądarki („backend niedostępny – dane demo”),
      // które w tych testach są oczekiwane i zasłaniałyby wynik
      stderr: 'ignore',
    },
  ],
});
