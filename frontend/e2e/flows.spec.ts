import { DEMO_TRIP_ID, DEMO_TRIP_TITLE, expect, loginAsDemo, openLoginForm, test } from './fixtures';

/**
 * Podstawowe ścieżki użytkownika w trybie demo (bez backendu) – na każdej z trzech szerokości.
 * Dane trybu demo są zapisywane w localStorage przeglądarki, więc da się sprawdzić zapis po odświeżeniu.
 */

test.describe('Logowanie', () => {
  test('logowanie w trybie demo prowadzi do listy podróży', async ({ page }) => {
    await page.goto('/');
    // „Zaloguj się” w nawigacji jest ukryte na telefonie – wejście wspólne dla wszystkich szerokości
    await openLoginForm(page);

    await page.getByLabel('Adres e-mail').fill('anna@example.com');
    await page.getByLabel('Hasło', { exact: true }).fill('dowolne-haslo');
    await page.getByLabel('Hasło', { exact: true }).press('Enter');

    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Moje podróże' })).toBeVisible();
    await expect(page.getByRole('heading', { name: DEMO_TRIP_TITLE })).toBeVisible();
  });

  test('błędne hasło pokazuje komunikat i zostawia użytkownika na stronie głównej', async ({ page }) => {
    await page.goto('/');
    await openLoginForm(page);

    await page.getByLabel('Adres e-mail').fill('anna@example.com');
    // „zledane” – testowe hasło odrzucane przez tryb demo (services/authApi.ts)
    await page.getByLabel('Hasło', { exact: true }).fill('zledane');
    await page.getByLabel('Hasło', { exact: true }).press('Enter');

    await expect(page.getByText('Nieprawidłowy adres e-mail lub hasło.')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
  });

  test('niezalogowany użytkownik trafia na logowanie i po nim wraca do planera', async ({ page }) => {
    await page.goto(`/planer/${DEMO_TRIP_ID}`);

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Zaloguj się' })).toBeVisible();

    await page.getByLabel('Adres e-mail').fill('anna@example.com');
    await page.getByLabel('Hasło', { exact: true }).fill('dowolne-haslo');
    await page.getByLabel('Hasło', { exact: true }).press('Enter');

    await expect(page).toHaveURL(new RegExp(`/planer/${DEMO_TRIP_ID}$`));
    await expect(page.getByRole('heading', { level: 1, name: DEMO_TRIP_TITLE })).toBeVisible();
  });

  test('wylogowanie wraca na stronę główną i blokuje wejście na listę podróży', async ({ page }) => {
    await loginAsDemo(page);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Moje podróże' })).toBeVisible();

    // na telefonie przycisk „Wyloguj” ma samą ikonę (bez nazwy) – to jedyny przycisk w nagłówku listy podróży
    await page.locator('header').getByRole('button').click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Zaplanuj podróż.');
    expect(await page.evaluate(() => localStorage.getItem('ta.session'))).toBeNull();
  });
});

test.describe('Planer – praca z podróżą', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDemo(page);
  });

  test('wejście w podróż z listy otwiera planer na pierwszym dniu', async ({ page }) => {
    await page.goto('/dashboard');
    await page.getByRole('heading', { name: DEMO_TRIP_TITLE }).click();

    await expect(page).toHaveURL(new RegExp(`/planer/${DEMO_TRIP_ID}$`));
    await expect(page.getByRole('heading', { level: 1, name: DEMO_TRIP_TITLE })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: /Przeciągnij, aby zmienić kolejność dni/ }).first()).toHaveAttribute('aria-pressed', 'true');
  });

  test('wybór innego dnia przełącza plan', async ({ page }) => {
    await page.goto(`/planer/${DEMO_TRIP_ID}`);
    const days = page.getByRole('button', { name: /Przeciągnij, aby zmienić kolejność dni/ });
    await expect(days.first()).toHaveAttribute('aria-pressed', 'true');

    await days.nth(1).click();

    await expect(days.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(days.first()).toHaveAttribute('aria-pressed', 'false');
  });

  test('wydatek dodany do budżetu zostaje po odświeżeniu strony', async ({ page }) => {
    await page.goto(`/planer/${DEMO_TRIP_ID}`);
    await page.getByRole('tab', { name: 'Budżet' }).click();

    await page.getByLabel('Tytuł wydatku').fill('Bilet na koncert e2e');
    await page.getByLabel('Kwota (PLN)').fill('250');
    await page.getByLabel('Kategoria').selectOption('Atrakcje');
    await page.getByRole('button', { name: /Dodaj do budżetu/ }).click();
    await expect(page.getByText('Bilet na koncert e2e')).toBeVisible();

    // automatyczny zapis działa z opóźnieniem – czekamy, aż dane trafią do pamięci przeglądarki
    await expect.poll(() => page.evaluate(() => localStorage.getItem('ta.demo.db.v1') ?? '')).toContain('Bilet na koncert e2e');

    await page.reload();
    await page.getByRole('tab', { name: 'Budżet' }).click();
    await expect(page.getByText('Bilet na koncert e2e')).toBeVisible();
  });

  test('lista rzeczy: dodanie i odhaczenie pozycji zmienia licznik', async ({ page }) => {
    await page.goto(`/planer/${DEMO_TRIP_ID}`);
    await page.getByRole('tab', { name: 'Rzeczy' }).click();

    await page.getByLabel('Nowa rzecz do spakowania').fill('Statyw e2e');
    await page.getByLabel('Nowa rzecz do spakowania').press('Enter');
    const toggle = page.getByRole('button', { name: 'Zaznacz jako spakowane: Statyw e2e' });
    await expect(toggle).toBeVisible();

    const counter = page.getByText(/^Spakowano \d+ z \d+/);
    const packedBefore = Number((await counter.textContent())!.match(/Spakowano (\d+)/)![1]);
    await toggle.click();

    await expect(page.getByRole('button', { name: 'Odznacz: Statyw e2e' })).toHaveAttribute('aria-pressed', 'true');
    await expect(counter).toContainText(`Spakowano ${packedBefore + 1} z`);
  });

  test('nieistniejąca podróż odsyła na listę podróży', async ({ page }) => {
    await page.goto('/planer/nie-ma-takiej');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Moje podróże' })).toBeVisible();
  });

  test('nieznany adres pokazuje stronę 404', async ({ page }) => {
    await page.goto('/taka-strona-nie-istnieje');
    await expect(page.getByText('404')).toBeVisible();
  });
});
