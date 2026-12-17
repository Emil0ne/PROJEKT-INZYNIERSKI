import { describe, expect, it, vi } from 'vitest';
import type { ScheduleItem, TripDay } from '../types/trip';
import { describePlanCheck, isValidCoordinate, maxDistanceForKind, medianCenter, validatePlanCoordinates } from './planValidation';

const BARCELONA = { lat: 41.3874, lng: 2.1686 };

const item = (title: string, lat: number, lng: number, type: ScheduleItem['type'] = 'activity'): ScheduleItem => ({
  id: title,
  title,
  time: '10:00',
  type,
  lat,
  lng,
  cost: 0,
});

const day = (items: ScheduleItem[], dayNumber = 1): TripDay => ({
  id: `d${dayNumber}`,
  date: '2026-12-10',
  dayNumber,
  customTitle: '',
  color: '#10b981',
  items,
});

describe('isValidCoordinate', () => {
  it('przyjmuje poprawną szerokość i długość', () => {
    expect(isValidCoordinate(41.3874, 2.1686)).toBe(true);
    expect(isValidCoordinate(-33.86, 151.21)).toBe(true);
    expect(isValidCoordinate(90, -180)).toBe(true);
  });

  it('odrzuca wartości poza zakresem', () => {
    expect(isValidCoordinate(91, 10)).toBe(false);
    expect(isValidCoordinate(10, 181)).toBe(false);
    expect(isValidCoordinate(-90.5, 0)).toBe(false);
  });

  it('odrzuca punkt (0, 0), NaN, nieskończoność i wartości nieliczbowe', () => {
    expect(isValidCoordinate(0, 0)).toBe(false);
    expect(isValidCoordinate(NaN, 2)).toBe(false);
    expect(isValidCoordinate(41, Infinity)).toBe(false);
    expect(isValidCoordinate('41.38', '2.16')).toBe(false);
    expect(isValidCoordinate(undefined, null)).toBe(false);
  });

  it('nie odrzuca punktów leżących na równiku albo południku zero', () => {
    expect(isValidCoordinate(0, 32.58)).toBe(true);
    expect(isValidCoordinate(51.48, 0)).toBe(true);
  });
});

describe('maxDistanceForKind', () => {
  it('dla kraju i regionu dopuszcza większą odległość niż dla miasta', () => {
    expect(maxDistanceForKind('city')).toBe(150);
    expect(maxDistanceForKind('region')).toBe(400);
    expect(maxDistanceForKind('country')).toBe(1500);
  });

  it('nieznany rodzaj celu traktuje jak miasto', () => {
    expect(maxDistanceForKind(null)).toBe(150);
    expect(maxDistanceForKind(undefined)).toBe(150);
    expect(maxDistanceForKind('other')).toBe(150);
  });
});

describe('medianCenter', () => {
  it('pojedynczy błędny punkt nie przesuwa środka', () => {
    const center = medianCenter([
      { lat: 41.38, lng: 2.16 },
      { lat: 41.4, lng: 2.17 },
      { lat: 41.41, lng: 2.18 },
      { lat: -33.86, lng: 151.21 }, // Sydney zamiast Barcelony
      { lat: 41.39, lng: 2.15 },
    ]);
    expect(center).toEqual({ lat: 41.39, lng: 2.17 });
  });

  it('dla parzystej liczby punktów bierze średnią dwóch środkowych', () => {
    expect(medianCenter([{ lat: 10, lng: 20 }, { lat: 20, lng: 40 }])).toEqual({ lat: 15, lng: 30 });
  });

  it('dla pustej listy zwraca null', () => {
    expect(medianCenter([])).toBeNull();
  });
});

describe('validatePlanCoordinates', () => {
  const sagrada = item('Sagrada Família', 41.4036, 2.1744);
  const parkGuell = item('Park Güell', 41.4145, 2.1527);

  it('zostawia bez zmian plan, w którym wszystkie punkty leżą w okolicy celu', async () => {
    const locate = vi.fn();
    const { days, report } = await validatePlanCoordinates([day([sagrada, parkGuell])], BARCELONA, { maxKm: 150, locate });
    expect(days[0].items).toEqual([sagrada, parkGuell]);
    expect(report).toEqual({ checked: 2, corrected: [], removed: [] });
    expect(locate).not.toHaveBeenCalled();
  });

  it('usuwa punkty z niepoprawnymi współrzędnymi bez pytania serwisu mapowego', async () => {
    const locate = vi.fn();
    const { days, report } = await validatePlanCoordinates(
      [day([sagrada, item('Punkt zero', 0, 0), item('Poza zakresem', 141.4, 2.17)])],
      BARCELONA,
      { maxKm: 150, locate },
    );
    expect(days[0].items.map((i) => i.title)).toEqual(['Sagrada Família']);
    expect(report.removed).toEqual(['Punkt zero', 'Poza zakresem']);
    expect(report.checked).toBe(1);
    expect(locate).not.toHaveBeenCalled();
  });

  it('poprawia położenie dalekiego punktu, gdy serwis mapowy znajdzie go w okolicy celu', async () => {
    // AI podało Barcelonę w Wenezueli zamiast w Hiszpanii
    const wrong = item('Casa Batlló', 10.1364, -64.6862);
    const locate = vi.fn(async () => ({ lat: 41.3917, lng: 2.165 }));
    const { days, report } = await validatePlanCoordinates([day([sagrada, wrong])], BARCELONA, { maxKm: 150, locate });

    expect(locate).toHaveBeenCalledWith('Casa Batlló', BARCELONA);
    expect(days[0].items[1]).toMatchObject({ title: 'Casa Batlló', lat: 41.3917, lng: 2.165 });
    expect(report.corrected).toEqual(['Casa Batlló']);
    expect(report.removed).toEqual([]);
  });

  it('usuwa daleki punkt, gdy serwis mapowy go nie zna, zwróci miejsce daleko albo zgłosi błąd', async () => {
    const far = (title: string) => item(title, 10.1364, -64.6862);
    const locate = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ lat: 48.85, lng: 2.35 }) // Paryż – nadal za daleko
      .mockRejectedValueOnce(new Error('Geocoding HTTP 503'));
    const { days, report } = await validatePlanCoordinates([day([far('A'), far('B'), far('C'), sagrada])], BARCELONA, { maxKm: 150, locate });

    expect(days[0].items.map((i) => i.title)).toEqual(['Sagrada Família']);
    expect(report.removed).toEqual(['A', 'B', 'C']);
  });

  it('bez serwisu mapowego od razu usuwa dalekie punkty', async () => {
    const { days, report } = await validatePlanCoordinates([day([item('Daleko', 52.23, 21.01), sagrada])], BARCELONA, { maxKm: 150 });
    expect(days[0].items).toEqual([sagrada]);
    expect(report.removed).toEqual(['Daleko']);
  });

  it('nie pyta serwisu mapowego więcej razy niż wynosi limit', async () => {
    const locate = vi.fn(async () => null);
    const far = Array.from({ length: 5 }, (_, i) => item(`Daleko ${i + 1}`, 52.23, 21.01));
    const { report } = await validatePlanCoordinates([day(far)], BARCELONA, { maxKm: 150, locate, maxLookups: 2 });
    expect(locate).toHaveBeenCalledTimes(2);
    expect(report.removed).toHaveLength(5);
  });

  it('zostawia przeloty i przejazdy, nawet gdy zaczynają się daleko od celu', async () => {
    const locate = vi.fn();
    const flight = item('Wylot z Krakowa (lotnisko Balice)', 50.0777, 19.7848);
    const transfer = item('Dojazd', 50.0614, 19.9365, 'transport');
    const { days, report } = await validatePlanCoordinates([day([flight, transfer, sagrada])], BARCELONA, { maxKm: 150, locate });
    expect(days[0].items).toHaveLength(3);
    expect(report.removed).toEqual([]);
    expect(locate).not.toHaveBeenCalled();
  });

  it('większy limit odległości (cel = kraj) przepuszcza punkty w innych miastach', async () => {
    const madrid = item('Muzeum Prado', 40.4138, -3.6921);
    const city = await validatePlanCoordinates([day([madrid])], BARCELONA, { maxKm: maxDistanceForKind('city') });
    const country = await validatePlanCoordinates([day([madrid])], BARCELONA, { maxKm: maxDistanceForKind('country') });
    expect(city.days[0].items).toHaveLength(0);
    expect(country.days[0].items).toHaveLength(1);
  });

  it('sprawdza każdy dzień osobno i nie zmienia danych wejściowych', async () => {
    const wrong = item('Błędny', 0, 0);
    const input = [day([sagrada, wrong], 1), day([parkGuell], 2)];
    const { days } = await validatePlanCoordinates(input, BARCELONA, { maxKm: 150 });

    expect(days.map((d) => d.items.length)).toEqual([1, 1]);
    expect(days.map((d) => d.id)).toEqual(['d1', 'd2']);
    expect(input[0].items).toHaveLength(2);
    expect(days[0]).not.toBe(input[0]);
  });
});

describe('describePlanCheck', () => {
  it('nie zwraca komunikatów, gdy nic nie zmieniono', () => {
    expect(describePlanCheck({ checked: 5, corrected: [], removed: [] })).toEqual([]);
  });

  it('opisuje poprawione i pominięte punkty', () => {
    const notes = describePlanCheck({ checked: 5, corrected: ['Casa Batlló'], removed: ['Punkt zero'] });
    expect(notes).toHaveLength(2);
    expect(notes[0]).toContain('Poprawiono położenie na mapie (1): „Casa Batlló”');
    expect(notes[1]).toContain('Pominięto punkty z błędną lokalizacją (1): „Punkt zero”');
  });

  it('przy dłuższej liście wymienia trzy tytuły i podaje, ile jest pozostałych', () => {
    const [note] = describePlanCheck({ checked: 5, corrected: [], removed: ['A', 'B', 'C', 'D', 'E'] });
    expect(note).toContain('(5): „A”, „B”, „C” i 2 inne');
  });
});
