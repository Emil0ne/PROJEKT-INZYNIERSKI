import {
  DEMO_TRIP_ID,
  DEMO_TRIP_TITLE,
  expect,
  expectNoHorizontalOverflow,
  expectWithinViewportWidth,
  isDesktopLayout,
  loginAsDemo,
  snap,
  test,
  UPCOMING_TRIP_TITLE,
  viewportWidth,
} from './fixtures';

/**
 * Responsywność głównych widoków. Każdy test działa na trzech szerokościach
 * (375 / 768 / 1280 px – projekty w playwright.config.ts) i zapisuje zrzut ekranu.
 */

test.describe('Strona główna', () => {
  test('mieści się w oknie i pokazuje nagłówek z przyciskami', async ({ page }, testInfo) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Zaplanuj podróż.');
    await expect(page.getByRole('navigation').getByRole('button', { name: 'Załóż konto' })).toBeVisible();
    // „Zaloguj się” w pasku nawigacji chowa się na telefonie (wejście przez „Załóż konto”)
    const loginButton = page.getByRole('navigation').getByRole('button', { name: 'Zaloguj się' });
    if (viewportWidth(page) >= 640) await expect(loginButton).toBeVisible();
    else await expect(loginButton).toBeHidden();

    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '01-strona-glowna');
  });

  test('cała strona przewija się tylko w pionie', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('heading', { name: 'Gotowy na podróż bez stresu?' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: /Załóż darmowe konto/ })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});

test.describe('Okno logowania i rejestracji', () => {
  test('mieści się w oknie; zdjęcie z boku tylko od 768 px', async ({ page }, testInfo) => {
    await page.goto('/');
    await page.getByRole('navigation').getByRole('button', { name: 'Załóż konto' }).click();

    await expect(page.getByRole('heading', { name: 'Utwórz konto' })).toBeVisible();
    for (const label of ['Imię', 'Adres e-mail', 'Hasło']) {
      const field = page.getByLabel(label, { exact: true });
      await expect(field).toBeVisible();
      await expectWithinViewportWidth(page, field);
    }
    await expectWithinViewportWidth(page, page.getByRole('button', { name: 'Utwórz konto' }));

    const sideImage = page.getByAltText('Travel');
    if (viewportWidth(page) >= 768) await expect(sideImage).toBeVisible();
    else await expect(sideImage).toBeHidden();

    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '02-rejestracja');
  });
});

test.describe('Lista podróży (Dashboard)', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDemo(page);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Moje podróże' })).toBeVisible();
  });

  test('panel podróży: z boku na desktopie, dolny arkusz na telefonie i tablecie', async ({ page }, testInfo) => {
    const panel = page.getByRole('complementary', { name: 'Moje podróże' });
    await expect(panel.getByRole('heading', { name: DEMO_TRIP_TITLE })).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();

    const box = (await panel.boundingBox())!;
    const viewport = page.viewportSize()!;
    if (isDesktopLayout(page)) {
      expect(box.x).toBe(16);
      expect(box.width).toBe(390);
      // mapa zostaje widoczna obok panelu
      expect(box.x + box.width).toBeLessThan(viewport.width / 2);
    } else {
      expect(box.x).toBe(0);
      expect(Math.round(box.width)).toBe(viewport.width);
      expect(Math.round(box.y + box.height)).toBe(viewport.height);
      // arkusz w pozycji „połowa” zostawia mapę widoczną nad sobą
      expect(box.y).toBeGreaterThan(viewport.height * 0.3);
    }

    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '03-lista-podrozy');
  });

  test('przycisk „Nowa podróż” i filtry są dostępne i mieszczą się w oknie', async ({ page }) => {
    const newTrip = page.getByRole('button', { name: 'Nowa podróż' });
    await expect(newTrip).toBeVisible();
    await expectWithinViewportWidth(page, newTrip);

    const filters = page.getByRole('tablist', { name: 'Filtr podróży' });
    await expectWithinViewportWidth(page, filters);
    await filters.getByRole('tab', { name: 'Nadchodzące' }).click();
    await expect(filters.getByRole('tab', { name: 'Nadchodzące' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: UPCOMING_TRIP_TITLE })).toBeVisible();
    await expect(page.getByRole('heading', { name: DEMO_TRIP_TITLE })).toBeHidden();
  });

  test('dolny arkusz powiększa się po stuknięciu uchwytu', async ({ page }) => {
    test.skip(isDesktopLayout(page), 'Uchwyt arkusza jest tylko w układzie mobilnym');
    const panel = page.getByRole('complementary', { name: 'Moje podróże' });
    const before = (await panel.boundingBox())!.height;

    await page.getByRole('button', { name: /Moje podróże: powiększ panel/ }).click();

    await expect(page.getByRole('button', { name: /Moje podróże: zmniejsz panel/ })).toBeVisible();
    await expect.poll(async () => (await panel.boundingBox())!.height).toBeGreaterThan(before + 100);
  });

  test('uchwyt arkusza nie istnieje w układzie desktopowym', async ({ page }) => {
    test.skip(!isDesktopLayout(page), 'Sprawdzane tylko na desktopie');
    await expect(page.getByRole('button', { name: /Moje podróże: powiększ panel/ })).toBeHidden();
  });
});

test.describe('Planer podróży', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDemo(page);
    await page.goto(`/planer/${DEMO_TRIP_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: DEMO_TRIP_TITLE })).toBeVisible();
  });

  test('plan dnia: wąski panel obok mapy (desktop) albo dolny arkusz (telefon, tablet)', async ({ page }, testInfo) => {
    const panel = page.getByRole('region', { name: 'Plan podróży' });
    await expect(panel).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');

    const box = (await panel.boundingBox())!;
    const viewport = page.viewportSize()!;
    if (isDesktopLayout(page)) {
      expect(box.x).toBe(16);
      expect(box.width).toBe(470);
    } else {
      expect(box.x).toBe(0);
      expect(Math.round(box.width)).toBe(viewport.width);
      expect(Math.round(box.y + box.height)).toBe(viewport.height);
    }

    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '04-planer-plan-dnia');
  });

  test('sześć zakładek sekcji mieści się w panelu na każdej szerokości', async ({ page }) => {
    const tabs = page.getByRole('tablist', { name: 'Sekcje planera' }).getByRole('tab');
    await expect(tabs).toHaveCount(6);
    for (const tab of await tabs.all()) {
      await expect(tab).toBeVisible();
      await expectWithinViewportWidth(page, tab);
    }
  });

  test('pasek dni przewija się w poziomie wewnątrz panelu, a nie razem ze stroną', async ({ page }) => {
    const days = page.getByRole('button', { name: /Przeciągnij, aby zmienić kolejność dni/ });
    expect(await days.count()).toBeGreaterThan(3);
    await days.last().scrollIntoViewIfNeeded();
    await expect(days.last()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('budżet: na desktopie panel się poszerza, na telefonie zostaje arkuszem', async ({ page }, testInfo) => {
    const panel = page.getByRole('region', { name: 'Plan podróży' });
    await page.getByRole('tab', { name: 'Budżet' }).click();
    await expect(page.getByText('Budżet całkowity')).toBeVisible();

    const viewport = page.viewportSize()!;
    if (isDesktopLayout(page)) {
      await expect.poll(async () => (await panel.boundingBox())!.width).toBe(Math.min(880, viewport.width - 32));
    } else {
      expect(Math.round((await panel.boundingBox())!.width)).toBe(viewport.width);
    }
    const addButton = page.getByRole('button', { name: /Dodaj do budżetu/ });
    await addButton.scrollIntoViewIfNeeded();
    await expectWithinViewportWidth(page, addButton);

    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '05-planer-budzet');
  });

  test('przegląd, lista rzeczy i informacje lokalne mieszczą się w oknie', async ({ page }, testInfo) => {
    await page.getByRole('tab', { name: 'Przegląd' }).click();
    await expect(page.getByRole('heading', { name: 'Przegląd wyjazdu' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '06-planer-przeglad');

    await page.getByRole('tab', { name: 'Rzeczy' }).click();
    await expect(page.getByRole('heading', { name: 'Lista rzeczy' })).toBeVisible();
    await expectWithinViewportWidth(page, page.getByLabel('Nowa rzecz do spakowania'));
    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '07-planer-lista-rzeczy');

    await page.getByRole('tab', { name: 'Info' }).click();
    await expect(page.getByRole('heading', { name: 'Informacje lokalne' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '08-planer-informacje-lokalne');
  });

  test('asystent AI otwiera się jako panel mieszczący się w oknie', async ({ page }, testInfo) => {
    // na telefonie przycisk ma samą ikonę, ale nazwę „Asystent AI” (aria-label) na każdej szerokości
    await page.getByRole('button', { name: 'Asystent AI' }).click();

    const drawer = page.getByRole('complementary', { name: 'Asystent AI' });
    await expect(drawer.getByRole('heading', { name: 'Asystent Logistyki' })).toBeVisible();
    await expect(drawer.getByLabel('Wiadomość do Asystenta')).toBeVisible();
    // panel wjeżdża z prawej – czekamy na koniec animacji
    await expect.poll(async () => {
      const box = (await drawer.boundingBox())!;
      return box.x + box.width;
    }).toBeLessThanOrEqual(viewportWidth(page));
    expect((await drawer.boundingBox())!.width).toBeLessThanOrEqual(400);

    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '09-planer-asystent');
  });
});
