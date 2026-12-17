import { DEMO_TRIP_ID, DEMO_TRIP_TITLE, expect, expectNoHorizontalOverflow, loginAsDemo, snap, test, viewportWidth } from './fixtures';

/**
 * Oś czasu całej podróży w zakładce „Przegląd” (podróż demo: Sycylia, 5 dni).
 * Działa na trzech szerokościach; na telefonie oś przewija się w poziomie wewnątrz własnej ramki.
 */
test.describe('Oś czasu podróży', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsDemo(page);
    await page.goto(`/planer/${DEMO_TRIP_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: DEMO_TRIP_TITLE })).toBeVisible();
    await page.getByRole('tab', { name: 'Przegląd' }).click();
    await expect(page.getByRole('heading', { name: 'Przegląd wyjazdu' })).toBeVisible();
  });

  test('pokazuje wszystkie dni na wspólnej skali godzin i mieści się w oknie', async ({ page }, testInfo) => {
    const axis = page.getByRole('group', { name: 'Oś czasu podróży' });
    await axis.scrollIntoViewIfNeeded();
    await expect(axis).toBeVisible();

    const rows = axis.getByRole('listitem');
    await expect(rows).toHaveCount(5);
    // każdy dzień podróży demo ma zaplanowane punkty
    for (const row of await rows.all()) {
      expect(await row.getByRole('button').count()).toBeGreaterThan(1);
    }

    // sama strona nie przewija się w poziomie; na wąskim ekranie przewija się tylko ramka osi
    await expectNoHorizontalOverflow(page);
    const { scrollWidth, clientWidth } = await axis.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    if (viewportWidth(page) < 600) expect(scrollWidth).toBeGreaterThan(clientWidth);
    else expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 1);

    await snap(page, testInfo, '12-os-czasu');
  });

  test('punkty w wierszu są ułożone chronologicznie od lewej do prawej', async ({ page }) => {
    const firstRow = page.getByRole('group', { name: 'Oś czasu podróży' }).getByRole('listitem').first();
    // pierwszy przycisk w wierszu to nazwa dnia, kolejne to punkty planu
    const blocks = await firstRow.getByRole('button').all();
    const lefts: number[] = [];
    for (const block of blocks.slice(1)) lefts.push((await block.boundingBox())!.x);
    expect(lefts.length).toBeGreaterThan(1);
    expect([...lefts].sort((a, b) => a - b)).toEqual(lefts);
  });

  test('kliknięcie punktu pokazuje szczegóły, a z nich przechodzi się do planu właściwego dnia', async ({ page }, testInfo) => {
    const axis = page.getByRole('group', { name: 'Oś czasu podróży' });
    await expect(page.getByText(/Kliknij punkt na osi/)).toBeVisible();

    // drugi punkt trzeciego dnia (Etna)
    const thirdRow = axis.getByRole('listitem').nth(2);
    const block = thirdRow.getByRole('button').nth(2);
    await block.scrollIntoViewIfNeeded();
    const label = (await block.getAttribute('aria-label'))!;
    await block.click();

    await expect(block).toHaveAttribute('aria-pressed', 'true');
    const details = page.getByRole('status').filter({ has: page.getByRole('button', { name: /Pokaż w planie dnia/ }) });
    await expect(details).toContainText(label.split(',')[0]);
    await expect(details).toContainText('Etna');
    await expect(details).toContainText(/\d{2}:\d{2}–\d{2}:\d{2}/);
    await expectNoHorizontalOverflow(page);
    await snap(page, testInfo, '13-os-czasu-szczegoly');

    await details.getByRole('button', { name: /Pokaż w planie dnia/ }).click();

    await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
    const days = page.getByRole('button', { name: /Przeciągnij, aby zmienić kolejność dni/ });
    await expect(days.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(days.first()).toHaveAttribute('aria-pressed', 'false');
  });

  test('kliknięcie nazwy dnia otwiera plan tego dnia', async ({ page }) => {
    const fourthRow = page.getByRole('group', { name: 'Oś czasu podróży' }).getByRole('listitem').nth(3);
    await fourthRow.getByRole('button').first().click();

    await expect(page.getByRole('tab', { name: 'Plan' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: /Przeciągnij, aby zmienić kolejność dni/ }).nth(3)).toHaveAttribute('aria-pressed', 'true');
  });

  test('szczegóły punktu zamykają się przyciskiem i ponownym kliknięciem punktu', async ({ page }) => {
    const block = page.getByRole('group', { name: 'Oś czasu podróży' }).getByRole('listitem').first().getByRole('button').nth(1);
    await block.scrollIntoViewIfNeeded();

    await block.click();
    await expect(page.getByRole('button', { name: /Pokaż w planie dnia/ })).toBeVisible();
    await page.getByRole('button', { name: 'Zamknij szczegóły punktu' }).click();
    await expect(page.getByRole('button', { name: /Pokaż w planie dnia/ })).toHaveCount(0);

    await block.click();
    await expect(page.getByRole('button', { name: /Pokaż w planie dnia/ })).toBeVisible();
    await block.click();
    await expect(page.getByRole('button', { name: /Pokaż w planie dnia/ })).toHaveCount(0);
  });
});
