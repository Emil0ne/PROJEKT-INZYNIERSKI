import { test as base, expect, type Locator, type Page, type TestInfo } from '@playwright/test';

/** Jasnoszary PNG 1×1 – zastępuje kafelki mapy i zdjęcia, gdy testy idą bez internetu. */
const EMPTY_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN4/uYNAAV9AsA+9oGgAAAAAElFTkSuQmCC', 'base64');

/** W CI (albo z E2E_OFFLINE=1) nie pobieramy niczego z internetu – także kafelków mapy i zdjęć. */
const OFFLINE = !!process.env.CI || process.env.E2E_OFFLINE === '1';

/** Podróż demo z listy (mocks/trips.ts): Sycylia, 5 dni, stałe daty – zakończona. */
export const DEMO_TRIP_ID = '1';
export const DEMO_TRIP_TITLE = 'Włoskie Wakacje';
/** Druga podróż demo – nadchodząca. */
export const UPCOMING_TRIP_TITLE = 'Mecz Chelsea';

export const test = base.extend<{ externalNetwork: void }>({
  /**
   * Zewnętrzne usługi (pogoda, geokodowanie, trasy, kursy walut, okładki) są w testach odcięte –
   * aplikacja ma dla nich ścieżki zapasowe, a testy nie zależą od cudzych serwerów i ich limitów.
   * Lokalnie przepuszczamy tylko obrazki (kafelki mapy, zdjęcia), żeby zrzuty ekranu wyglądały jak w aplikacji.
   */
  externalNetwork: [
    async ({ context }, use) => {
      await context.route(
        (url) => !['localhost', '127.0.0.1'].includes(url.hostname),
        async (route) => {
          if (route.request().resourceType() !== 'image') return route.abort();
          if (OFFLINE) return route.fulfill({ status: 200, contentType: 'image/png', body: EMPTY_PNG });
          return route.continue();
        },
      );
      await use();
    },
    { auto: true },
  ],
});

export { expect };

/** Sesja demo wpisana do localStorage przed startem aplikacji – test zaczyna jako zalogowany użytkownik. */
export async function loginAsDemo(page: Page, email = 'tester@example.com'): Promise<void> {
  await page.addInitScript((userEmail) => {
    if (!localStorage.getItem('ta.session')) {
      localStorage.setItem('ta.session', JSON.stringify({ token: 'demo', demo: true, user: { id: 'demo-user', email: userEmail } }));
    }
  }, email);
}

/** Strona nie może przewijać się w poziomie – najczęstszy błąd responsywności. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, 'strona nie powinna być szersza niż okno').toBeLessThanOrEqual(innerWidth);
}

/** Element mieści się w oknie w poziomie (z tolerancją 1 px na zaokrąglenia). */
export async function expectWithinViewportWidth(page: Page, locator: Locator): Promise<void> {
  const box = await locator.boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box, 'element powinien być widoczny').not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
}

export const viewportWidth = (page: Page): number => page.viewportSize()?.width ?? 0;

/** Z okna rejestracji przechodzi do logowania (link „Masz już konto? Zaloguj się”). */
export async function openLoginForm(page: Page): Promise<void> {
  await page.getByRole('navigation').getByRole('button', { name: 'Załóż konto' }).click();
  await page.getByText('Masz już konto?').getByRole('button', { name: 'Zaloguj się' }).click();
  await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();
}

/** Układ desktopowy (pływające panele z boku) włącza się od 1024 px – próg `lg` Tailwinda. */
export const isDesktopLayout = (page: Page): boolean => viewportWidth(page) >= 1024;

/** Zrzut ekranu do raportu: e2e-screenshots/<szerokość>/<nazwa>.png. */
export async function snap(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  // chwila na dokończenie animacji wejścia i doczytanie kafelków mapy
  await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => undefined);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `e2e-screenshots/${testInfo.project.name}/${name}.png` });
}
