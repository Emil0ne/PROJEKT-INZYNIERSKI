import { describe, expect, it } from 'vitest';
import type { StreetRoute } from './routing';
import {
  cascadeTimes,
  deriveStays,
  estimateLeg,
  estimateStay,
  formatMinutes,
  formatTime,
  hasTooTightLegs,
  legsFor,
  parseTime,
  retimeAfterReorder,
  type Leg,
  type TimedPoint,
} from './schedule';

const point = (id: string, time: string, lat: number, lng: number, title = id): TimedPoint => ({ id, title, time, lat, lng });
const leg = (minutes: number, km = 1): Leg => ({ minutes, km, profile: 'foot', exact: true });

describe('parseTime / formatTime', () => {
  it('zamienia godzinę na minuty i z powrotem', () => {
    expect(parseTime('09:30')).toBe(570);
    expect(parseTime('00:00')).toBe(0);
    expect(formatTime(570)).toBe('09:30');
    expect(formatTime(parseTime('17:05'))).toBe('17:05');
  });

  it('błędną godzinę traktuje jako południe', () => {
    expect(parseTime('abc')).toBe(12 * 60);
    expect(parseTime('')).toBe(0);
  });

  it('ogranicza wynik do zakresu doby', () => {
    expect(formatTime(-30)).toBe('00:00');
    expect(formatTime(26 * 60)).toBe('23:59');
  });
});

describe('formatMinutes', () => {
  it('podaje minuty, a od godziny – godziny z minutami', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(90)).toBe('1 h 30 min');
    expect(formatMinutes(120)).toBe('2 h');
    expect(formatMinutes(-5)).toBe('0 min');
  });
});

describe('estimateStay', () => {
  it('dobiera czas pobytu do rodzaju miejsca z nazwy', () => {
    expect(estimateStay('Przylot do Barcelony')).toBe(30);
    expect(estimateStay('Kolacja w Kazimierzu')).toBe(75);
    expect(estimateStay('Muzeum Narodowe')).toBe(120);
    expect(estimateStay('Klub muzyczny')).toBe(120);
    expect(estimateStay('Park Güell')).toBe(90);
  });

  it('dla nieznanego rodzaju miejsca przyjmuje 90 minut', () => {
    expect(estimateStay('Sukiennice')).toBe(90);
  });
});

describe('estimateLeg', () => {
  const a = { lat: 50, lng: 20 };
  const b = { lat: 50.009, lng: 20 }; // ok. 1 km na północ

  it('dolicza 30% zapasu do odległości w linii prostej', () => {
    const result = estimateLeg(a, b, 'foot');
    expect(result.km).toBeCloseTo(1.3, 1);
    expect(result.exact).toBe(false);
    expect(result.profile).toBe('foot');
  });

  it('pieszo liczy 4,5 km/h, autem 40 km/h', () => {
    const foot = estimateLeg(a, b, 'foot');
    const car = estimateLeg(a, b, 'car');
    expect(foot.minutes).toBeCloseTo((foot.km / 4.5) * 60, 6);
    expect(car.minutes).toBeCloseTo((car.km / 40) * 60, 6);
    expect(foot.minutes).toBeGreaterThan(car.minutes);
  });
});

describe('legsFor', () => {
  const points = [{ lat: 50, lng: 20 }, { lat: 50.004, lng: 20 }, { lat: 50.008, lng: 20 }];
  const route = (profile: 'foot' | 'car', legs: StreetRoute['legs']): StreetRoute => ({ path: [], distanceM: 0, durationS: 0, profile, legs });

  it('bez trasy po drogach zwraca przybliżenie dla każdego odcinka', () => {
    const legs = legsFor(points, null);
    expect(legs).toHaveLength(2);
    expect(legs.every((l) => !l.exact && l.profile === 'foot')).toBe(true);
  });

  it('bierze czasy z trasy po drogach, gdy liczba odcinków się zgadza', () => {
    const legs = legsFor(points, route('foot', [{ distanceM: 600, durationS: 480 }, { distanceM: 900, durationS: 720 }]));
    expect(legs).toEqual([
      { minutes: 8, km: 0.6, profile: 'foot', exact: true },
      { minutes: 12, km: 0.9, profile: 'foot', exact: true },
    ]);
  });

  it('ignoruje trasę policzoną dla innej liczby punktów', () => {
    const legs = legsFor(points, route('foot', [{ distanceM: 600, durationS: 480 }]));
    expect(legs.every((l) => !l.exact)).toBe(true);
  });

  it('krótki odcinek w dniu samochodowym liczy pieszo tylko w trybie automatycznym', () => {
    const carRoute = route('car', [{ distanceM: 500, durationS: 60 }, { distanceM: 20_000, durationS: 1500 }]);
    const auto = legsFor(points, carRoute, 'auto');
    expect(auto[0].profile).toBe('foot');
    expect(auto[0].minutes).toBeCloseTo((0.5 / 4.5) * 60, 6);
    expect(auto[1].profile).toBe('car');

    const forced = legsFor(points, carRoute, 'car');
    expect(forced[0].profile).toBe('car');
    expect(forced[0].minutes).toBe(1);
  });
});

describe('deriveStays', () => {
  it('pobyt = czas do kolejnego punktu minus dojazd', () => {
    const items = [point('a', '09:00', 50, 20), point('b', '11:00', 50, 20.01)];
    expect(deriveStays(items, [leg(20)])[0]).toBe(100);
  });

  it('ostatni punkt i zbyt krótkie przerwy dostają szacunek z nazwy', () => {
    const items = [point('a', '09:00', 50, 20, 'Muzeum'), point('b', '09:05', 50, 20.01, 'Kolacja')];
    expect(deriveStays(items, [leg(20)])).toEqual([120, 75]);
  });
});

describe('cascadeTimes', () => {
  it('wylicza godziny od startu i zaokrągla w górę do 5 minut', () => {
    const items = [point('a', '00:00', 50, 20), point('b', '00:00', 50, 20.01), point('c', '00:00', 50, 20.02)];
    const result = cascadeTimes(items, [60, 90, 30], [leg(12), leg(3)], 9 * 60);
    expect(result.map((i) => i.time)).toEqual(['09:00', '10:15', '11:50']);
  });

  it('nie zmienia obiektów wejściowych', () => {
    const items = [point('a', '08:00', 50, 20)];
    cascadeTimes(items, [60], [], 10 * 60);
    expect(items[0].time).toBe('08:00');
  });
});

describe('retimeAfterReorder', () => {
  const a = point('a', '09:00', 50.0, 20.0, 'Muzeum');
  const b = point('b', '11:30', 50.004, 20.0, 'Park');
  const c = point('c', '13:30', 50.008, 20.0, 'Kolacja');

  it('zachowuje godzinę startu dnia i układa godziny rosnąco w nowej kolejności', () => {
    const result = retimeAfterReorder([a, b, c], [c, a, b], null);
    expect(result.map((i) => i.id)).toEqual(['c', 'a', 'b']);
    expect(result[0].time).toBe('09:00');
    const minutes = result.map((i) => parseTime(i.time));
    expect(minutes[1]).toBeGreaterThan(minutes[0]);
    expect(minutes[2]).toBeGreaterThan(minutes[1]);
  });

  it('przenosi czas pobytu razem z punktem', () => {
    // W starym planie w Muzeum (a) spędzamy 2,5 h minus dojście; po zamianie a jest drugie
    const before = retimeAfterReorder([a, b, c], [a, b, c], null);
    const after = retimeAfterReorder([a, b, c], [b, a, c], null);
    const stayOfA = parseTime(before[1].time) - parseTime(before[0].time);
    const stayOfAAfter = parseTime(after[2].time) - parseTime(after[1].time);
    // Te same pobyty i podobne (krótkie) dojścia – różnica co najwyżej kilka minut zaokrąglenia
    expect(Math.abs(stayOfA - stayOfAAfter)).toBeLessThanOrEqual(10);
  });

  it('pusta lista zostaje pusta', () => {
    expect(retimeAfterReorder([a, b], [], null)).toEqual([]);
  });
});

describe('hasTooTightLegs', () => {
  it('wykrywa odcinek, na który plan daje za mało czasu', () => {
    const items = [point('a', '09:00', 50, 20), point('b', '09:10', 50, 20.1)];
    expect(hasTooTightLegs(items, [leg(30)])).toBe(true);
  });

  it('dopuszcza 5 minut tolerancji', () => {
    const items = [point('a', '09:00', 50, 20), point('b', '09:10', 50, 20.1)];
    expect(hasTooTightLegs(items, [leg(14)])).toBe(false);
  });
});
