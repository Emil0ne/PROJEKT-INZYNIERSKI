import { describe, expect, it, vi } from 'vitest';
import { chooseProfile, fetchOptimalOrder, fetchStreetRoute, formatDuration } from './routing';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('chooseProfile', () => {
  const center = { lat: 50.0614, lng: 19.9365 };
  const nearby = { lat: 50.0647, lng: 19.945 }; // kilkaset metrów dalej
  const distant = { lat: 50.035, lng: 19.9 }; // kilka km dalej

  it('w mieście wybiera przejście pieszo', () => {
    expect(chooseProfile([center, nearby])).toBe('foot');
  });

  it('wybiera auto, gdy odcinek ma ponad 2,5 km', () => {
    expect(chooseProfile([center, nearby, distant])).toBe('car');
  });

  it('wybór użytkownika ma pierwszeństwo', () => {
    expect(chooseProfile([center, distant], 'foot')).toBe('foot');
    expect(chooseProfile([center, nearby], 'car')).toBe('car');
  });
});

describe('formatDuration', () => {
  it('formatuje sekundy jako minuty i godziny', () => {
    expect(formatDuration(41 * 60)).toBe('41 min');
    expect(formatDuration(85 * 60)).toBe('1 h 25 min');
    expect(formatDuration(2 * 3600)).toBe('2 h');
    expect(formatDuration(5)).toBe('1 min');
  });
});

describe('fetchStreetRoute', () => {
  const a = { lat: 41.4036, lng: 2.1744 };
  const b = { lat: 41.4145, lng: 2.1527 };

  it('mapuje odpowiedź serwisu tras (zamienia [lng, lat] na [lat, lng])', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      json({
        code: url ? 'Ok' : 'Brak',
        routes: [{ distance: 2500, duration: 1800, legs: [{ distance: 2500, duration: 1800 }], geometry: { coordinates: [[2.1744, 41.4036], [2.1527, 41.4145]] } }],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const route = await fetchStreetRoute([a, b], 'foot');
    expect(route.path).toEqual([[41.4036, 2.1744], [41.4145, 2.1527]]);
    expect(route.distanceM).toBe(2500);
    expect(route.legs).toEqual([{ distanceM: 2500, durationS: 1800 }]);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/routed-foot/route/v1/foot/2.174400,41.403600;2.152700,41.414500');
  });

  it('odrzuca trasę z jednym punktem bez zapytania do sieci', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchStreetRoute([a])).rejects.toThrow('Za mało punktów');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('błąd 400 (np. punkt na morzu) zgłasza od razu i nie zapamiętuje go', async () => {
    const c = { lat: 0, lng: 0 };
    const d = { lat: 0.01, lng: 0.01 };
    const fetchMock = vi.fn(async () => json({ code: 'NoRoute' }, 400));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchStreetRoute([c, d], 'car')).rejects.toThrow('Routing HTTP 400');
    await expect(fetchStreetRoute([c, d], 'car')).rejects.toThrow('Routing HTTP 400');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('fetchOptimalOrder', () => {
  const points = [{ lat: 50, lng: 20 }, { lat: 50.01, lng: 20 }, { lat: 50.02, lng: 20 }];

  it('zamienia waypoint_index na kolejność odwiedzin', async () => {
    // punkt 0 → pozycja 0, punkt 1 → pozycja 2, punkt 2 → pozycja 1
    vi.stubGlobal('fetch', vi.fn(async () => json({ code: 'Ok', waypoints: [{ waypoint_index: 0 }, { waypoint_index: 2 }, { waypoint_index: 1 }] })));
    await expect(fetchOptimalOrder(points, 'foot')).resolves.toEqual([0, 2, 1]);
  });

  it('dla mniej niż 3 punktów nie pyta serwisu', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchOptimalOrder(points.slice(0, 2))).resolves.toEqual([0, 1]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('zgłasza błąd, gdy serwis nie zwróci wszystkich punktów', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ code: 'Ok', waypoints: [{ waypoint_index: 0 }] })));
    await expect(fetchOptimalOrder(points, 'foot')).rejects.toThrow('Optymalizacja');
  });
});
