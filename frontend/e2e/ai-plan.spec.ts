import type { Page } from '@playwright/test';
import { expect, expectNoHorizontalOverflow, loginAsDemo, snap, test } from './fixtures';

/**
 * Plan wygenerowany przez AI – cała ścieżka z włączonym backendem.
 *
 * Aplikacja działa tu w trybie `e2eapi` (port 5175, VITE_API_URL ustawione), a odpowiedź
 * `POST /api/trips/generate` podstawia test. Pozostałe endpointy zwracają 404, więc zapis podróży
 * przechodzi w tryb demo (localStorage) – tak samo jak przy backendzie, który ma tylko /generate.
 */
test.use({ baseURL: 'http://localhost:5175' });

const AI_PLAN = {
  destination: 'Barcelona, Hiszpania',
  destinationSummary: 'Barcelona łączy architekturę Gaudíego z plażą i kuchnią katalońską.',
  // szacunek AI wyższy niż budżet z kreatora (1000 PLN)
  totalEstimatedCost: 1400,
  currency: 'PLN',
  days: [
    {
      dayNumber: 1,
      theme: 'Śladami Gaudíego',
      activities: [
        { time: '09:30', title: 'Sagrada Família', description: '', estimatedCost: 600, latitude: 41.4036, longitude: 2.1744 },
        { time: '13:00', title: 'Park Güell', description: '', estimatedCost: 500, latitude: 41.4145, longitude: 2.1527 },
        // błędy modelu: punkt (0, 0) oraz „Barcelona” w Wenezueli
        { time: '16:00', title: 'Zmyślony punkt zero', description: '', estimatedCost: 0, latitude: 0, longitude: 0 },
        { time: '18:00', title: 'Casa Batlló w złym kraju', description: '', estimatedCost: 100, latitude: 10.1364, longitude: -64.6862 },
      ],
    },
    {
      dayNumber: 2,
      theme: 'Dzielnica Gotycka',
      activities: [{ time: '10:00', title: 'Katedra w Barcelonie', description: '', estimatedCost: 0, latitude: 41.3839, longitude: 2.1763 }],
    },
  ],
  packingList: ['Krem z filtrem e2e', 'Wygodne buty e2e'],
  localInfo: {
    culture: 'Kolację jada się późno, po 21:00. W sklepach obowiązuje sjesta.',
    law: 'Picie alkoholu na ulicy jest zabronione.',
    averageCosts: 'Obiad w restauracji 15–20 EUR, kawa 1,50 EUR.',
  },
};

const day = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Adres, pod który kreator „Nowa podróż” przekierowuje po wyborze generowania przez AI. */
const wizardUrl = (): string => {
  const params = new URLSearchParams({
    ai: '1',
    dest: 'Barcelona, Hiszpania',
    lat: '41.3874',
    lng: '2.1686',
    kind: 'city',
    start: day(30),
    end: day(31),
    budget: '1000',
    transport: 'plane',
    pace: 'balanced',
    interests: 'monuments',
  });
  return `/planer/nowy?${params.toString()}`;
};

/** Backend ma tylko /generate; reszta endpointów nie istnieje (404 → tryb demo). */
async function mockBackend(page: Page, plan: unknown): Promise<{ generateRequests: unknown[] }> {
  const generateRequests: unknown[] = [];
  await page.route(/\/api\/(trips|auth|assistant|visited-places|countries)(\/|$|\?)/, async (route) => {
    const request = route.request();
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/trips/generate') {
      generateRequests.push(request.postDataJSON());
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(plan) });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });
  return { generateRequests };
}

test.describe('Plan wygenerowany przez AI', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDemo(page);
  });

  test('pokazuje wynik kontroli lokalizacji, ostrzeżenie o budżecie, opis i informacje lokalne od AI', async ({ page }, testInfo) => {
    const { generateRequests } = await mockBackend(page, AI_PLAN);
    await page.goto(wizardUrl());

    // ekran oczekiwania, potem przekierowanie do nowej podróży
    await expect(page.getByText('Asystent AI układa Twój plan')).toBeVisible();
    await expect(page).toHaveURL(/\/planer\/trip-/, { timeout: 20_000 });
    await expect(page.getByRole('heading', { level: 1, name: 'Wyjazd: Barcelona' })).toBeVisible();

    // zapytanie do backendu zgodne z TripRequestDto
    expect(generateRequests).toHaveLength(1);
    expect(generateRequests[0]).toMatchObject({ destination: 'Barcelona, Hiszpania', budget: 1000, durationDays: 2, transportMode: 'plane' });
    expect(generateRequests[0]).not.toHaveProperty('destinationKind');

    // 1. kontrola współrzędnych: dwa błędne punkty pominięte, poprawne zostają w planie
    const notice = page.getByRole('status').filter({ hasText: 'Sprawdziliśmy lokalizacje z planu AI' });
    await expect(notice).toContainText('Pominięto punkty z błędną lokalizacją (2)');
    await expect(notice).toContainText('Zmyślony punkt zero');
    await expect(notice).toContainText('Casa Batlló w złym kraju');
    const panel = page.getByRole('region', { name: 'Plan podróży' });
    await expect(panel.getByText('Sagrada Família')).toBeVisible();
    await expect(panel.getByText('Park Güell')).toBeVisible();
    await expect(panel.getByText('Zmyślony punkt zero', { exact: true })).toHaveCount(0);

    // 2. ostrzeżenie o budżecie
    const warning = page.getByRole('alert').filter({ hasText: 'Plan od AI kosztuje' });
    await expect(warning).toContainText('1400 PLN');
    await expect(warning).toContainText('o 400 PLN więcej niż budżet (1000 PLN)');
    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '10-plan-ai-komunikaty');

    // 3. opis celu w Przeglądzie
    await page.getByRole('tab', { name: 'Przegląd' }).click();
    await expect(page.getByRole('region', { name: 'Opis od asystenta AI' })).toContainText('Barcelona łączy architekturę Gaudíego');

    // 4. informacje lokalne od AI
    await page.getByRole('tab', { name: 'Info' }).click();
    await expect(page.getByText('Wygenerowane przez AI')).toBeVisible();
    await expect(page.getByText('Kolację jada się późno, po 21:00.')).toBeVisible();
    await expect(page.getByText('Picie alkoholu na ulicy jest zabronione.')).toBeVisible();
    await expect(page.getByText('Obiad w restauracji 15–20 EUR, kawa 1,50 EUR.')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '11-plan-ai-informacje-lokalne');

    // 5. lista rzeczy zaproponowana przez AI
    await page.getByRole('tab', { name: 'Rzeczy' }).click();
    await expect(page.getByText('Krem z filtrem e2e')).toBeVisible();
    await expect(page.getByText('Wygodne buty e2e')).toBeVisible();
  });

  test('z ostrzeżenia o budżecie można przejść do asystenta z gotowym pytaniem', async ({ page }) => {
    await mockBackend(page, AI_PLAN);
    await page.goto(wizardUrl());
    await expect(page).toHaveURL(/\/planer\/trip-/, { timeout: 20_000 });

    await page.getByRole('button', { name: /Zapytaj asystenta o tańszy plan/ }).click();

    const drawer = page.getByRole('complementary', { name: 'Asystent AI' });
    await expect(drawer.getByRole('heading', { name: 'Asystent Logistyki' })).toBeVisible();
    await expect(drawer.getByLabel('Wiadomość do Asystenta')).toHaveValue('Plan przekracza budżet o 400 PLN. Zaproponuj tańsze zamienniki dla tego dnia.');
    await expect(page.getByRole('alert').filter({ hasText: 'Plan od AI kosztuje' })).toHaveCount(0);
  });

  test('komunikaty da się zamknąć, a treści od AI zostają po odświeżeniu strony', async ({ page }) => {
    await mockBackend(page, AI_PLAN);
    await page.goto(wizardUrl());
    await expect(page).toHaveURL(/\/planer\/trip-/, { timeout: 20_000 });

    await page.getByRole('button', { name: 'Zamknij ostrzeżenie o budżecie' }).click();
    await page.getByRole('button', { name: 'Zamknij uwagi o lokalizacjach' }).click();
    await expect(page.getByText('Plan od AI kosztuje')).toHaveCount(0);
    await expect(page.getByText('Sprawdziliśmy lokalizacje z planu AI')).toHaveCount(0);

    // automatyczny zapis planu (tryb demo) musi zdążyć przed odświeżeniem
    await expect.poll(() => page.evaluate(() => localStorage.getItem('ta.demo.db.v1') ?? '')).toContain('Sagrada Família');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Wyjazd: Barcelona' })).toBeVisible();
    await page.getByRole('tab', { name: 'Info' }).click();
    await expect(page.getByText('Wygenerowane przez AI')).toBeVisible();
    await expect(page.getByText('Picie alkoholu na ulicy jest zabronione.')).toBeVisible();
  });

  test('plan mieszczący się w budżecie i z poprawnymi punktami nie pokazuje żadnych komunikatów', async ({ page }) => {
    const cleanPlan = {
      ...AI_PLAN,
      totalEstimatedCost: 800,
      days: [
        { dayNumber: 1, theme: 'Gaudí', activities: [{ time: '09:30', title: 'Sagrada Família', estimatedCost: 300, latitude: 41.4036, longitude: 2.1744 }] },
        { dayNumber: 2, theme: 'Gotyk', activities: [{ time: '10:00', title: 'Katedra w Barcelonie', estimatedCost: 0, latitude: 41.3839, longitude: 2.1763 }] },
      ],
    };
    await mockBackend(page, cleanPlan);
    await page.goto(wizardUrl());
    await expect(page).toHaveURL(/\/planer\/trip-/, { timeout: 20_000 });

    await expect(page.getByRole('region', { name: 'Plan podróży' }).getByText('Sagrada Família')).toBeVisible();
    await expect(page.getByText('Plan od AI kosztuje')).toHaveCount(0);
    await expect(page.getByText('Sprawdziliśmy lokalizacje z planu AI')).toHaveCount(0);
  });

  test('gdy backend nie odpowie, powstaje plan demo bez treści AI', async ({ page }) => {
    await mockBackend(page, {});
    await page.route(/\/api\/trips\/generate$/, (route) => route.fulfill({ status: 502, contentType: 'application/json', body: '{"message":"Brak klucza OpenAI"}' }));
    await page.goto(wizardUrl());
    await expect(page).toHaveURL(/\/planer\/trip-/, { timeout: 20_000 });

    await expect(page.getByRole('heading', { level: 1, name: 'Wyjazd: Barcelona' })).toBeVisible();
    await expect(page.getByText('Plan od AI kosztuje')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Info' }).click();
    await expect(page.getByRole('heading', { name: 'Informacje lokalne' })).toBeVisible();
    await expect(page.getByText('Wygenerowane przez AI')).toHaveCount(0);
  });
});
