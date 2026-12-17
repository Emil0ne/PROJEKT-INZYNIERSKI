import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DAY_COLORS } from './constants';
import { countTripDays, formatDateRange, formatDayDate, generateTripDays, getDaysUntil, getTripStatus } from './dates';

describe('countTripDays', () => {
  it('liczy dni włącznie z pierwszym i ostatnim', () => {
    expect(countTripDays('2026-12-10', '2026-12-12')).toBe(3);
    expect(countTripDays('2026-12-10', '2026-12-10')).toBe(1);
  });

  it('liczy poprawnie przez zmianę czasu i przełom roku', () => {
    expect(countTripDays('2026-10-24', '2026-10-26')).toBe(3);
    expect(countTripDays('2026-12-30', '2027-01-02')).toBe(4);
  });

  it('dla odwróconego lub błędnego zakresu zwraca 1', () => {
    expect(countTripDays('2026-12-12', '2026-12-10')).toBe(1);
    expect(countTripDays('', 'nie-data')).toBe(1);
  });
});

describe('generateTripDays', () => {
  it('tworzy puste dni z kolejnymi datami, numerami i kolorami', () => {
    const days = generateTripDays('2026-12-30', '2027-01-02');
    expect(days.map((d) => d.date)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(days.map((d) => d.dayNumber)).toEqual([1, 2, 3, 4]);
    expect(days.map((d) => d.id)).toEqual(['d1', 'd2', 'd3', 'd4']);
    expect(days[0].color).toBe(DAY_COLORS[0]);
    expect(days.every((d) => d.items.length === 0 && d.customTitle === '')).toBe(true);
  });

  it('zapętla kolory, gdy dni jest więcej niż kolorów', () => {
    const days = generateTripDays('2026-12-01', '2026-12-10');
    expect(days[DAY_COLORS.length].color).toBe(DAY_COLORS[0]);
  });

  it('bez którejś z dat zwraca pustą listę', () => {
    expect(generateTripDays(null, '2026-12-10')).toEqual([]);
    expect(generateTripDays('2026-12-10', null)).toEqual([]);
  });
});

describe('funkcje zależne od dzisiejszej daty', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 8, 12, 0, 0)); // 8 grudnia 2026, południe czasu lokalnego
  });

  it('getTripStatus: nadchodząca, trwająca, zakończona', () => {
    expect(getTripStatus('2026-12-10', '2026-12-12')).toBe('upcoming');
    expect(getTripStatus('2026-12-06', '2026-12-08')).toBe('ongoing');
    expect(getTripStatus('2026-12-08', '2026-12-20')).toBe('ongoing');
    expect(getTripStatus('2026-11-01', '2026-11-05')).toBe('past');
  });

  it('getDaysUntil: etykiety po polsku', () => {
    expect(getDaysUntil('2026-12-08')).toBe('Dzisiaj');
    expect(getDaysUntil('2026-12-09')).toBe('Jutro');
    expect(getDaysUntil('2026-12-13')).toBe('Za 5 dni');
    expect(getDaysUntil('2026-12-01')).toBe('Zakończona');
  });

  it('formatDateRange: ten sam miesiąc, różne miesiące i rok inny niż bieżący', () => {
    expect(formatDateRange('2026-12-14', '2026-12-18')).toBe('14–18 gru');
    expect(formatDateRange('2026-12-14', '2026-12-14')).toBe('14 gru');
    expect(formatDateRange('2026-11-28', '2026-12-03')).toBe('28 lis – 3 gru');
    expect(formatDateRange('2026-12-28', '2027-01-03')).toBe('28 gru – 3 sty 2027');
  });

  it('formatDateRange: błędne daty dają pusty tekst', () => {
    expect(formatDateRange('', '2026-12-18')).toBe('');
  });
});

describe('formatDayDate', () => {
  it('podaje dzień tygodnia i pełną datę po polsku', () => {
    expect(formatDayDate('2026-05-25')).toBe('poniedziałek, 25 maja 2026');
  });

  it('błędną datę zwraca bez zmian', () => {
    expect(formatDayDate('kiedyś')).toBe('kiedyś');
  });
});
