import type { ScheduleItem, TripDay } from '../types/trip';
import { deriveStays, estimateStay, legsFor, parseTime } from './schedule';

/**
 * Oś czasu całej podróży: każdy dzień to wiersz, a punkty planu to bloki rozmieszczone
 * na wspólnej skali godzin. Czas trwania bloku wynika z planu (do następnego punktu minus dojście),
 * tak samo jak w widoku dnia.
 */

export interface TimelineBlock {
  item: ScheduleItem;
  /** Początek i koniec pobytu w minutach od północy. */
  start: number;
  end: number;
  /** Położenie i szerokość na osi w procentach zakresu godzin. */
  leftPct: number;
  widthPct: number;
}

export interface TimelineRow {
  day: TripDay;
  blocks: TimelineBlock[];
  /** Suma kosztów punktów dnia. */
  cost: number;
}

export interface Timeline {
  /** Zakres osi w minutach od północy – pełne godziny. */
  startMin: number;
  endMin: number;
  /** Pełne godziny do podpisania na osi (co 1 albo 2 h, zależnie od długości zakresu). */
  ticks: number[];
  rows: TimelineRow[];
}

const DAY_END = 24 * 60;
/** Zakres pokazywany, gdy plan jest pusty albo mieści się w typowym dniu zwiedzania. */
const DEFAULT_START = 9 * 60;
const DEFAULT_END = 19 * 60;
/** Najkrótszy blok na osi (min) – krótsze pobyty byłyby niewidoczne i nieklikalne. */
const MIN_BLOCK = 30;

const floorHour = (minutes: number) => Math.floor(minutes / 60) * 60;
const ceilHour = (minutes: number) => Math.ceil(minutes / 60) * 60;

/** Początek i koniec każdego punktu dnia (punkty ułożone po godzinie, końce nie nachodzą na kolejny punkt). */
const dayBlocks = (day: TripDay): { item: ScheduleItem; start: number; end: number }[] => {
  const items = [...day.items].sort((a, b) => parseTime(a.time) - parseTime(b.time));
  const stays = deriveStays(items, legsFor(items, null));
  return items.map((item, i) => {
    const start = Math.min(parseTime(item.time), DAY_END - MIN_BLOCK);
    const next = items[i + 1];
    // dojścia mają ułamki minut – na osi operujemy pełnymi minutami
    const stay = Math.round(next ? stays[i] : estimateStay(item.title));
    let end = Math.max(start + MIN_BLOCK, start + stay);
    // blok nie może wchodzić na kolejny punkt ani wychodzić poza dobę
    if (next) end = Math.min(end, Math.max(start + 5, parseTime(next.time)));
    return { item, start, end: Math.min(end, DAY_END) };
  });
};

/** Buduje dane osi czasu dla wszystkich dni podróży. */
export function buildTimeline(days: TripDay[]): Timeline {
  const perDay = days.map((day) => ({ day, blocks: dayBlocks(day) }));
  const all = perDay.flatMap((d) => d.blocks);

  const startMin = all.length > 0 ? Math.min(DEFAULT_START, floorHour(Math.min(...all.map((b) => b.start)))) : DEFAULT_START;
  const endMin = all.length > 0 ? Math.min(DAY_END, Math.max(DEFAULT_END, ceilHour(Math.max(...all.map((b) => b.end))))) : DEFAULT_END;
  const range = endMin - startMin;

  const step = range > 12 * 60 ? 120 : 60;
  const ticks: number[] = [];
  for (let t = startMin; t <= endMin; t += step) ticks.push(t);

  return {
    startMin,
    endMin,
    ticks,
    rows: perDay.map(({ day, blocks }) => ({
      day,
      cost: day.items.reduce((sum, item) => sum + (item.cost || 0), 0),
      blocks: blocks.map((b) => ({
        ...b,
        leftPct: ((b.start - startMin) / range) * 100,
        widthPct: ((b.end - b.start) / range) * 100,
      })),
    })),
  };
}

/** Położenie znacznika godziny na osi w procentach. */
export const tickPosition = (timeline: Pick<Timeline, 'startMin' | 'endMin'>, minutes: number): number =>
  ((minutes - timeline.startMin) / (timeline.endMin - timeline.startMin)) * 100;

/** „09:00–11:30” dla bloku osi czasu. */
export const formatBlockRange = (block: Pick<TimelineBlock, 'start' | 'end'>): string => {
  const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return `${hhmm(block.start)}–${block.end >= DAY_END ? '24:00' : hhmm(block.end)}`;
};
