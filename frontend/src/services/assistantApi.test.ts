import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GenerateTripPlanParams } from './assistantApi';

/**
 * Odczyt odpowiedzi `POST /api/trips/generate` (TripPlanResponseDto) i kontrola współrzędnych z AI.
 * Backend zastępuje atrapa `fetch`, a serwis mapowy (Nominatim) – atrapa modułu geokodowania.
 */

const searchPlaces = vi.fn();
const geocodeAddress = vi.fn();
vi.mock('../lib/geocoding', () => ({ searchPlaces, geocodeAddress }));

const PARAMS: GenerateTripPlanParams = {
  destination: 'Barcelona, Hiszpania',
  transportMode: 'plane',
  startDate: '2026-12-10',
  endDate: '2026-12-11',
  budget: 2000,
  currency: 'PLN',
  pace: 'balanced',
  interests: ['monuments'],
  lat: 41.3874,
  lng: 2.1686,
  destinationKind: 'city',
};

const activity = (title: string, latitude: number, longitude: number, extra: Record<string, unknown> = {}) => ({
  time: '10:00',
  title,
  description: '',
  estimatedCost: 50,
  latitude,
  longitude,
  ...extra,
});

const BACKEND_PLAN = {
  destination: 'Barcelona, Hiszpania',
  destinationSummary: ' Barcelona – miasto Gaudíego. ',
  totalEstimatedCost: 2450.4,
  currency: 'PLN',
  days: [
    { dayNumber: 1, theme: 'Gaudí', activities: [activity('Sagrada Família', 41.4036, 2.1744, { time: '9:30', estimatedCost: 159.6 }), activity('Park Güell', 41.4145, 2.1527)] },
    { dayNumber: 2, theme: 'Stare Miasto', activities: [activity('Katedra', 41.3839, 2.1763)] },
  ],
  packingList: ['Krem z filtrem', '', 'Wygodne buty'],
  localInfo: { culture: 'Kolacja po 21:00. Sjesta od 14:00.', law: 'Zakaz picia alkoholu na ulicy.', averageCosts: 'Obiad 15–20 EUR.' },
};

/** Ładuje serwis z włączonym backendem (VITE_API_URL czytane jest przy imporcie modułu). */
const loadWithBackend = async (response: unknown, status = 200) => {
  vi.stubEnv('VITE_API_URL', 'http://api.test');
  vi.resetModules();
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    void url;
    void init;
    return new Response(JSON.stringify(response), { status, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  const api = await import('./assistantApi');
  return { ...api, fetchMock };
};

/** Uruchamia generowanie i przewija sztuczny zegar (przerwy między zapytaniami do serwisu mapowego, opóźnienie mocka). */
const run = async <T,>(promise: Promise<T>): Promise<T> => {
  await vi.runAllTimersAsync();
  return promise;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  searchPlaces.mockReset().mockResolvedValue([]);
  geocodeAddress.mockReset().mockResolvedValue(null);
});

describe('generateTripPlan – odpowiedź backendu', () => {
  it('mapuje dni, punkty, listę rzeczy, opis, koszt i informacje lokalne', async () => {
    const { generateTripPlan } = await loadWithBackend(BACKEND_PLAN);
    const plan = await run(generateTripPlan(PARAMS));

    expect(plan.destination).toBe('Barcelona, Hiszpania');
    expect({ lat: plan.lat, lng: plan.lng }).toEqual({ lat: 41.3874, lng: 2.1686 });
    expect(plan.days.map((d) => [d.date, d.dayNumber, d.customTitle, d.items.length])).toEqual([
      ['2026-12-10', 1, 'Gaudí', 2],
      ['2026-12-11', 2, 'Stare Miasto', 1],
    ]);
    expect(plan.days[0].items[0]).toMatchObject({ title: 'Sagrada Família', time: '09:30', type: 'activity', lat: 41.4036, lng: 2.1744, cost: 160 });
    expect(plan.days[0].items[0].id).toBeTruthy();
    expect(plan.packingList).toEqual(['Krem z filtrem', 'Wygodne buty']);
    expect(plan.summary).toBe('Barcelona – miasto Gaudíego.');
    expect(plan.estimatedCost).toBe(2450);
    expect(plan.localInfo).toEqual({
      culture: ['Kolacja po 21:00.', 'Sjesta od 14:00.'],
      law: ['Zakaz picia alkoholu na ulicy.'],
      costsNote: 'Obiad 15–20 EUR.',
    });
    expect(plan.warnings).toEqual([]);
  });

  it('wysyła zapytanie zgodne z TripRequestDto i nie wysyła pola pomocniczego destinationKind', async () => {
    const { generateTripPlan, fetchMock } = await loadWithBackend(BACKEND_PLAN);
    await run(generateTripPlan({ ...PARAMS, companion: 'Ze znajomymi', notes: 'mniej chodzenia' }));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://api.test/api/trips/generate');
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({ destination: 'Barcelona, Hiszpania', budget: 2000, durationDays: 2, transportMode: 'plane', currency: 'PLN', pace: 'balanced' });
    expect(body.preferences).toEqual(['monuments', 'Ze znajomymi', 'mniej chodzenia']);
    expect(body).not.toHaveProperty('destinationKind');
  });

  it('odrzuca punkty ze współrzędnymi poza zakresem, w punkcie (0, 0) i bez tytułu', async () => {
    const { generateTripPlan } = await loadWithBackend({
      ...BACKEND_PLAN,
      days: [{
        dayNumber: 1,
        theme: 'Test',
        activities: [
          activity('Sagrada Família', 41.4036, 2.1744),
          activity('Punkt zero', 0, 0),
          activity('Poza zakresem', 141.4, 2.17),
          activity('Tekst zamiast liczby', '41.40' as unknown as number, 2.17),
          activity('  ', 41.39, 2.16),
        ],
      }],
    });
    const plan = await run(generateTripPlan(PARAMS));
    expect(plan.days[0].items.map((i) => i.title)).toEqual(['Sagrada Família']);
    expect(searchPlaces).not.toHaveBeenCalled();
    // użytkownik dowiaduje się, które punkty pominięto (punkt bez tytułu nie ma czego pokazać)
    expect(plan.warnings).toHaveLength(1);
    expect(plan.warnings[0]).toContain('Pominięto punkty z błędną lokalizacją (3): „Punkt zero”, „Poza zakresem”, „Tekst zamiast liczby”');
  });

  it('daleki punkt poprawia na podstawie serwisu mapowego i zgłasza to w uwagach', async () => {
    searchPlaces.mockResolvedValue([{ id: '1', name: 'Casa Batlló', displayName: 'Casa Batlló, Barcelona', lat: 41.3917, lng: 2.165, kind: 'other' }]);
    const { generateTripPlan } = await loadWithBackend({
      ...BACKEND_PLAN,
      // AI podało Barcelonę w Wenezueli
      days: [{ dayNumber: 1, theme: 'Gaudí', activities: [activity('Sagrada Família', 41.4036, 2.1744), activity('Casa Batlló', 10.1364, -64.6862)] }],
    });
    const plan = await run(generateTripPlan(PARAMS));

    expect(plan.days[0].items[1]).toMatchObject({ title: 'Casa Batlló', lat: 41.3917, lng: 2.165 });
    expect(searchPlaces).toHaveBeenCalledWith('Casa Batlló, Barcelona', { limit: 1, bias: { lat: 41.3874, lng: 2.1686, delta: 0.5 } });
    expect(plan.warnings).toHaveLength(1);
    expect(plan.warnings[0]).toContain('Poprawiono położenie na mapie (1): „Casa Batlló”');
  });

  it('daleki punkt, którego serwis mapowy nie zna, pomija i zgłasza to w uwagach', async () => {
    const { generateTripPlan } = await loadWithBackend({
      ...BACKEND_PLAN,
      days: [{ dayNumber: 1, theme: 'Gaudí', activities: [activity('Sagrada Família', 41.4036, 2.1744), activity('Zmyślone muzeum', 52.23, 21.01)] }],
    });
    const plan = await run(generateTripPlan(PARAMS));

    expect(plan.days[0].items.map((i) => i.title)).toEqual(['Sagrada Família']);
    expect(plan.warnings[0]).toContain('Pominięto punkty z błędną lokalizacją (1): „Zmyślone muzeum”');
  });

  it('dla celu-kraju dopuszcza punkty w różnych miastach', async () => {
    const { generateTripPlan } = await loadWithBackend({
      ...BACKEND_PLAN,
      days: [{ dayNumber: 1, theme: 'Hiszpania', activities: [activity('Sagrada Família', 41.4036, 2.1744), activity('Muzeum Prado', 40.4138, -3.6921)] }],
    });
    const plan = await run(generateTripPlan({ ...PARAMS, destination: 'Hiszpania', destinationKind: 'country' }));
    expect(plan.days[0].items).toHaveLength(2);
    expect(plan.warnings).toEqual([]);
  });

  it('cel dobrany przez AI: współrzędne bierze z geokodowania nazwy celu', async () => {
    geocodeAddress.mockResolvedValue({ id: '9', name: 'Barcelona', displayName: 'Barcelona, Hiszpania', lat: 41.3828, lng: 2.1774, kind: 'other' });
    const { generateTripPlan } = await loadWithBackend(BACKEND_PLAN);
    const plan = await run(generateTripPlan({ ...PARAMS, destination: undefined, lat: undefined, lng: undefined, destinationKind: null }));

    expect(geocodeAddress).toHaveBeenCalledWith('Barcelona, Hiszpania');
    expect(plan.destination).toBe('Barcelona, Hiszpania');
    expect({ lat: plan.lat, lng: plan.lng }).toEqual({ lat: 41.3828, lng: 2.1774 });
  });

  it('cel dobrany przez AI, nieznany serwisowi mapowemu: środek to mediana punktów planu', async () => {
    const { generateTripPlan } = await loadWithBackend(BACKEND_PLAN);
    const plan = await run(generateTripPlan({ ...PARAMS, destination: undefined, lat: undefined, lng: undefined, destinationKind: null }));
    expect({ lat: plan.lat, lng: plan.lng }).toEqual({ lat: 41.4036, lng: 2.1744 });
  });

  it('pusta albo domyślna część odpowiedzi nie psuje planu', async () => {
    const { generateTripPlan } = await loadWithBackend({
      destination: '',
      days: [{ dayNumber: 1, activities: [activity('Sagrada Família', 41.4036, 2.1744, { time: 'rano', estimatedCost: -5 })] }],
      localInfo: { culture: '', law: '', averageCosts: '' },
      totalEstimatedCost: 0,
    });
    const plan = await run(generateTripPlan(PARAMS));

    expect(plan.days).toHaveLength(2);
    expect(plan.days[0].items[0]).toMatchObject({ time: '12:00', cost: 0 });
    expect(plan.days[1].items).toEqual([]);
    expect(plan.packingList).toEqual([]);
    expect(plan.summary).toBe('');
    expect(plan.estimatedCost).toBeNull();
    expect(plan.localInfo).toBeNull();
  });

  it.each([
    ['błąd serwera', { message: 'Brak klucza OpenAI' }, 502],
    ['plan bez dni', { destination: 'Barcelona', days: [] }, 200],
    ['plan, w którym żaden punkt nie ma poprawnej lokalizacji', { days: [{ dayNumber: 1, activities: [activity('Zero', 0, 0)] }] }, 200],
  ])('%s → plan z trybu demo zamiast błędu', async (_, response, status) => {
    const { generateTripPlan } = await loadWithBackend(response, status);
    const plan = await run(generateTripPlan(PARAMS));

    expect(plan.days).toHaveLength(2);
    expect(plan.days.flatMap((d) => d.items).length).toBeGreaterThan(0);
    expect(plan.localInfo).toBeNull();
    expect(plan.warnings).toEqual([]);
  });
});

describe('askTripAssistant – odpowiedź backendu', () => {
  const trip = {
    id: 't1', title: 'Barcelona', location: 'Barcelona, Hiszpania', startDate: '2026-12-10', endDate: '2026-12-11',
    status: 'upcoming' as const, imageUrl: '', lat: 41.3874, lng: 2.1686, zoom: 12, budget: 2000, currency: 'PLN',
    days: [{ id: 'd1', date: '2026-12-10', dayNumber: 1, customTitle: '', color: '#10b981', items: [] }],
  };
  const item = (title: string, lat: number, lng: number) => ({ id: title, title, time: '15:00', type: 'activity', lat, lng, cost: 20 });

  it('z propozycji odrzuca punkty z błędnymi współrzędnymi i leżące daleko od celu', async () => {
    const { askTripAssistant } = await loadWithBackend({
      message: 'Oto propozycje.',
      suggestedItems: [item('Casa Milà', 41.3954, 2.162), item('Zero', 0, 0), item('Wieża Eiffla', 48.8584, 2.2945)],
    });
    const result = await run(askTripAssistant({ trip, activeDayId: 'd1', prompt: 'Co jeszcze zobaczyć?' }));

    expect(result.message).toBe('Oto propozycje.');
    expect(result.suggestedItems?.map((i) => i.title)).toEqual(['Casa Milà']);
  });

  it('w zmienionej kolejności dnia zostawia punkty użytkownika niezależnie od odległości', async () => {
    const { askTripAssistant } = await loadWithBackend({
      message: 'Nowa kolejność.',
      reorderedDayItems: [item('Montserrat', 41.5933, 1.8376), item('Lot powrotny z Girony', 41.9009, 2.7606), item('Zero', 0, 0)],
    });
    const result = await run(askTripAssistant({ trip, activeDayId: 'd1', prompt: 'Zoptymalizuj trasę' }));
    expect(result.reorderedDayItems?.map((i) => i.title)).toEqual(['Montserrat', 'Lot powrotny z Girony']);
  });

  it('odpowiedź bez treści wiadomości → odpowiedź z trybu demo', async () => {
    const { askTripAssistant } = await loadWithBackend({ suggestedItems: [] });
    const result = await run(askTripAssistant({ trip, activeDayId: 'd1', prompt: 'Oceń tempo i budżet' }));
    expect(result.message).toContain('jest pusty');
  });
});

describe('generateTripPlan – tryb demo (bez backendu)', () => {
  it('układa plan na każdy dzień w okolicy celu, w ramach budżetu i bez treści AI', async () => {
    vi.resetModules();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { generateTripPlan } = await import('./assistantApi');
    const plan = await run(generateTripPlan(PARAMS));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(plan.days).toHaveLength(2);
    expect(plan.days.every((d) => d.items.length > 0)).toBe(true);
    const items = plan.days.flatMap((d) => d.items);
    expect(items.reduce((sum, i) => sum + i.cost, 0)).toBeLessThanOrEqual(2000);
    expect(items.every((i) => Math.abs(i.lat - 41.39) < 0.5 && Math.abs(i.lng - 2.17) < 0.5)).toBe(true);
    expect(plan).toMatchObject({ summary: '', estimatedCost: null, localInfo: null, warnings: [], packingList: [] });
  });
});
