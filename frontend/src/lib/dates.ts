import type { TripDay, TripStatus } from '../types/trip';
import { DAY_COLORS } from './constants';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** Liczba dni podróży włącznie z pierwszym i ostatnim (min. 1). Daty w formacie 'YYYY-MM-DD'. */
export const countTripDays = (startDate: string, endDate: string): number => {
  const diff = Math.round((new Date(endDate).getTime() - new Date(startDate).getTime()) / MS_PER_DAY) + 1;
  return Number.isFinite(diff) ? Math.max(1, diff) : 1;
};

/** Tworzy puste dni harmonogramu dla zakresu dat (puste, gdy brak którejś z dat). */
export const generateTripDays = (startDate: string | null, endDate: string | null): TripDay[] => {
  if (!startDate || !endDate) return [];
  const start = new Date(startDate);
  return Array.from({ length: countTripDays(startDate, endDate) }).map((_, i) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + i);
    return {
      id: `d${i + 1}`,
      date: date.toISOString().split('T')[0],
      dayNumber: i + 1,
      customTitle: '',
      color: DAY_COLORS[i % DAY_COLORS.length],
      items: [],
    };
  });
};

/** Status podróży liczony z dat (nie jest zapisywany w bazie). */
export const getTripStatus = (startDate: string, endDate: string): TripStatus => {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (today < startDate) return 'upcoming';
  if (today > endDate) return 'past';
  return 'ongoing';
};

/** Etykieta „za ile dni” dla listy podróży w Dashboardzie. */
export const getDaysUntil = (startDate: string): string => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(startDate);
  start.setHours(0, 0, 0, 0);

  const diffDays = Math.round((start.getTime() - today.getTime()) / MS_PER_DAY);

  if (diffDays === 0) return 'Dzisiaj';
  if (diffDays === 1) return 'Jutro';
  if (diffDays < 0) return 'Zakończona';
  return `Za ${diffDays} dni`;
};

/** Zakres dat po polsku, np. „14–18 maj” albo „28 kwi – 3 maj 2027” (rok tylko, gdy nie bieżący). */
export const formatDateRange = (startDate: string, endDate: string): string => {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
  const showYear = end.getFullYear() !== new Date().getFullYear();
  const dayMonth = (d: Date) => d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
  const year = showYear ? ` ${end.getFullYear()}` : '';
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return start.getDate() === end.getDate()
      ? `${dayMonth(end)}${year}`
      : `${start.getDate()}–${dayMonth(end)}${year}`;
  }
  return `${dayMonth(start)} – ${dayMonth(end)}${year}`;
};

/** Data dnia planu po polsku, np. „poniedziałek, 25 maja 2026”. */
export const formatDayDate = (iso: string): string => {
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};
