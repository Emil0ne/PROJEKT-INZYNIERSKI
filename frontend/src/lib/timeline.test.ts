import { describe, expect, it } from 'vitest';
import type { ScheduleItem, TripDay } from '../types/trip';
import { buildTimeline, formatBlockRange, tickPosition } from './timeline';

let seq = 0;
const item = (time: string, title: string, extra: Partial<ScheduleItem> = {}): ScheduleItem => ({
  id: `i${seq++}`,
  title,
  time,
  type: 'activity',
  // punkty kilkaset metrów od siebie – dojście trwa kilka minut
  lat: 41.38 + seq * 0.001,
  lng: 2.17,
  cost: 0,
  ...extra,
});

const day = (dayNumber: number, items: ScheduleItem[]): TripDay => ({
  id: `d${dayNumber}`,
  date: `2026-12-${String(9 + dayNumber).padStart(2, '0')}`,
  dayNumber,
  customTitle: '',
  color: '#10b981',
  items,
});

describe('buildTimeline', () => {
  it('dla pustego planu pokazuje typowy dzień zwiedzania 9:00–19:00 z podziałką co godzinę', () => {
    const timeline = buildTimeline([day(1, []), day(2, [])]);
    expect(timeline.startMin).toBe(9 * 60);
    expect(timeline.endMin).toBe(19 * 60);
    expect(timeline.ticks).toHaveLength(11);
    expect(timeline.ticks[0]).toBe(540);
    expect(timeline.ticks[10]).toBe(1140);
    expect(timeline.rows.map((r) => r.blocks.length)).toEqual([0, 0]);
  });

  it('bez dni zwraca pustą listę wierszy', () => {
    expect(buildTimeline([]).rows).toEqual([]);
  });

  it('umieszcza punkt na osi proporcjonalnie do godziny i czasu pobytu', () => {
    // nieznany rodzaj miejsca = 90 min pobytu; zakres 9–19 to 600 min
    const { rows } = buildTimeline([day(1, [item('09:00', 'Sukiennice')])]);
    const [block] = rows[0].blocks;
    expect(block).toMatchObject({ start: 540, end: 630 });
    expect(block.leftPct).toBe(0);
    expect(block.widthPct).toBeCloseTo(15, 6);
  });

  it('pobyt liczy do kolejnego punktu minus dojście, a ostatni punkt szacuje z nazwy', () => {
    const { rows } = buildTimeline([day(1, [item('10:00', 'Katedra'), item('12:00', 'Kolacja')])]);
    const [first, last] = rows[0].blocks;
    expect(first.start).toBe(600);
    expect(first.end).toBeLessThan(720);
    expect(first.end).toBeGreaterThan(690); // dojście kilka minut
    expect(last).toMatchObject({ start: 720, end: 720 + 75 });
  });

  it('układa punkty po godzinie niezależnie od kolejności w danych', () => {
    const { rows } = buildTimeline([day(1, [item('15:00', 'C'), item('09:30', 'A'), item('12:00', 'B')])]);
    expect(rows[0].blocks.map((b) => b.item.title)).toEqual(['A', 'B', 'C']);
  });

  it('rozszerza zakres do pełnych godzin, gdy plan zaczyna się wcześniej albo kończy później', () => {
    const timeline = buildTimeline([day(1, [item('06:30', 'Wylot'), item('21:00', 'Kolacja')])]);
    expect(timeline.startMin).toBe(6 * 60);
    expect(timeline.endMin).toBe(23 * 60); // kolacja 21:00 + 75 min = 22:15 → 23:00
  });

  it('przy długim zakresie podpisuje oś co 2 godziny', () => {
    const timeline = buildTimeline([day(1, [item('06:30', 'Wylot'), item('21:00', 'Kolacja')])]);
    expect(timeline.ticks).toEqual([360, 480, 600, 720, 840, 960, 1080, 1200, 1320]);
  });

  it('wszystkie dni mają wspólną skalę godzin', () => {
    const { rows, startMin, endMin } = buildTimeline([day(1, [item('07:00', 'Wschód słońca')]), day(2, [item('20:00', 'Klub')])]);
    expect([startMin, endMin]).toEqual([7 * 60, 22 * 60]);
    expect(rows[0].blocks[0].leftPct).toBe(0);
    expect(rows[1].blocks[0].leftPct + rows[1].blocks[0].widthPct).toBeCloseTo(100, 6);
  });

  it('blok nie nachodzi na kolejny punkt, nawet gdy plan daje za mało czasu', () => {
    const { rows } = buildTimeline([day(1, [item('10:00', 'Muzeum'), item('10:10', 'Park')])]);
    const [first, second] = rows[0].blocks;
    expect(first.end).toBeLessThanOrEqual(second.start);
    expect(first.end).toBeGreaterThan(first.start);
  });

  it('punkt tuż przed północą mieści się w dobie i ma minimalną szerokość', () => {
    const timeline = buildTimeline([day(1, [item('23:50', 'Klub')])]);
    const [block] = timeline.rows[0].blocks;
    expect(timeline.endMin).toBe(24 * 60);
    expect(block.end).toBe(24 * 60);
    expect(block.end - block.start).toBe(30);
    expect(block.leftPct + block.widthPct).toBeCloseTo(100, 6);
  });

  it('każdy blok mieści się na osi (0–100%)', () => {
    const { rows } = buildTimeline([
      day(1, [item('08:15', 'Śniadanie'), item('10:00', 'Muzeum'), item('13:30', 'Lunch'), item('16:00', 'Park'), item('20:30', 'Bar')]),
    ]);
    for (const block of rows[0].blocks) {
      expect(block.leftPct).toBeGreaterThanOrEqual(0);
      expect(block.widthPct).toBeGreaterThan(0);
      expect(block.leftPct + block.widthPct).toBeLessThanOrEqual(100 + 1e-9);
    }
  });

  it('początki i końce bloków to pełne minuty (czas dojścia ma ułamki)', () => {
    const { rows } = buildTimeline([day(1, [item('09:30', 'Kolejka na Etnę'), item('13:00', 'Kratery'), item('16:00', 'Degustacja')])]);
    for (const block of rows[0].blocks) {
      expect(Number.isInteger(block.start)).toBe(true);
      expect(Number.isInteger(block.end)).toBe(true);
    }
    expect(formatBlockRange(rows[0].blocks[0])).toMatch(/^09:30–\d{2}:\d{2}$/);
  });

  it('sumuje koszty punktów dnia', () => {
    const { rows } = buildTimeline([day(1, [item('10:00', 'A', { cost: 120 }), item('13:00', 'B', { cost: 80 })]), day(2, [])]);
    expect(rows.map((r) => r.cost)).toEqual([200, 0]);
  });

  it('nie zmienia danych wejściowych', () => {
    const items = [item('15:00', 'C'), item('09:30', 'A')];
    buildTimeline([day(1, items)]);
    expect(items.map((i) => i.title)).toEqual(['C', 'A']);
  });
});

describe('tickPosition', () => {
  it('przelicza godzinę na procent szerokości osi', () => {
    const range = { startMin: 9 * 60, endMin: 19 * 60 };
    expect(tickPosition(range, 9 * 60)).toBe(0);
    expect(tickPosition(range, 14 * 60)).toBe(50);
    expect(tickPosition(range, 19 * 60)).toBe(100);
  });
});

describe('formatBlockRange', () => {
  it('podaje zakres godzin', () => {
    expect(formatBlockRange({ start: 570, end: 720 })).toBe('09:30–12:00');
  });

  it('koniec doby zapisuje jako 24:00', () => {
    expect(formatBlockRange({ start: 1410, end: 1440 })).toBe('23:30–24:00');
  });
});
