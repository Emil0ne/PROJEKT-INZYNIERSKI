import { describe, expect, it } from 'vitest';
import { centroid, distanceKm, formatKm, routeLengthKm, sortByNearestNeighbor } from './geo';

const KRAKOW = { lat: 50.0614, lng: 19.9365 };
const WARSZAWA = { lat: 52.2297, lng: 21.0122 };

describe('distanceKm', () => {
  it('liczy odległość Kraków–Warszawa (ok. 252 km w linii prostej)', () => {
    const km = distanceKm(KRAKOW, WARSZAWA);
    expect(km).toBeGreaterThan(249);
    expect(km).toBeLessThan(255);
  });

  it('jest symetryczna i równa 0 dla tego samego punktu', () => {
    expect(distanceKm(KRAKOW, WARSZAWA)).toBeCloseTo(distanceKm(WARSZAWA, KRAKOW), 9);
    expect(distanceKm(KRAKOW, KRAKOW)).toBe(0);
  });
});

describe('routeLengthKm', () => {
  it('sumuje kolejne odcinki', () => {
    const there = distanceKm(KRAKOW, WARSZAWA);
    expect(routeLengthKm([KRAKOW, WARSZAWA, KRAKOW])).toBeCloseTo(2 * there, 6);
  });

  it('zwraca 0 dla pustej trasy i pojedynczego punktu', () => {
    expect(routeLengthKm([])).toBe(0);
    expect(routeLengthKm([KRAKOW])).toBe(0);
  });
});

describe('formatKm', () => {
  it('krótkie odcinki podaje w metrach, dłuższe w km z przecinkiem', () => {
    expect(formatKm(0.35)).toBe('350 m');
    expect(formatKm(4.24)).toBe('4,2 km');
    expect(formatKm(1)).toBe('1,0 km');
  });
});

describe('sortByNearestNeighbor', () => {
  // Punkty na jednej linii (ta sama szerokość): start, daleki, bliski, średni
  const start = { id: 'start', lat: 50, lng: 20.0 };
  const far = { id: 'far', lat: 50, lng: 20.3 };
  const near = { id: 'near', lat: 50, lng: 20.1 };
  const mid = { id: 'mid', lat: 50, lng: 20.2 };

  it('zostawia pierwszy punkt i układa resztę od najbliższego', () => {
    expect(sortByNearestNeighbor([start, far, near, mid]).map((p) => p.id)).toEqual(['start', 'near', 'mid', 'far']);
  });

  it('nie zmienia tablicy wejściowej', () => {
    const input = [start, far, near, mid];
    sortByNearestNeighbor(input);
    expect(input.map((p) => p.id)).toEqual(['start', 'far', 'near', 'mid']);
  });

  it('dla mniej niż 3 punktów zwraca kopię w tej samej kolejności', () => {
    const input = [far, start];
    const result = sortByNearestNeighbor(input);
    expect(result).toEqual(input);
    expect(result).not.toBe(input);
  });
});

describe('centroid', () => {
  it('liczy średnią współrzędnych', () => {
    expect(centroid([{ lat: 10, lng: 20 }, { lat: 20, lng: 40 }])).toEqual({ lat: 15, lng: 30 });
  });

  it('dla pustej listy zwraca (0, 0)', () => {
    expect(centroid([])).toEqual({ lat: 0, lng: 0 });
  });
});
