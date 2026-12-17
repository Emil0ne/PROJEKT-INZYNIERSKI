import type { PlaceKind } from '../types/place';
import type { ScheduleItem, TripDay } from '../types/trip';
import { distanceKm, type LatLng } from './geo';

/**
 * Kontrola współrzędnych z planu wygenerowanego przez AI.
 *
 * Model językowy potrafi podać współrzędne spoza zakresu, (0, 0) albo miejsce w innym mieście
 * o tej samej nazwie. Zanim plan trafi na mapę:
 *  1. odrzucamy współrzędne niepoprawne (poza zakresem, „Null Island”),
 *  2. punkty leżące za daleko od celu podróży sprawdzamy w serwisie mapowym (geokodowanie nazwy
 *     w okolicy celu) – trafienie w okolicy zastępuje współrzędne z AI, brak trafienia usuwa punkt.
 */

/** Czy para liczb jest poprawną szerokością i długością geograficzną (i nie jest punktem 0, 0). */
export const isValidCoordinate = (lat: unknown, lng: unknown): boolean =>
  typeof lat === 'number' &&
  typeof lng === 'number' &&
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lng) <= 180 &&
  !(Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6);

/** Największa dopuszczalna odległość punktu planu od celu (km) – zależnie od tego, czym jest cel. */
export const maxDistanceForKind = (kind: PlaceKind | string | null | undefined): number =>
  kind === 'country' ? 1500 : kind === 'region' ? 400 : 150;

/** Środek punktów liczony medianą – pojedynczy błędny punkt go nie przesuwa (w odróżnieniu od średniej). */
export const medianCenter = (points: LatLng[]): LatLng | null => {
  if (points.length === 0) return null;
  const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  return { lat: median(points.map((p) => p.lat)), lng: median(points.map((p) => p.lng)) };
};

/** Przelot, dworzec, transfer – taki punkt może leżeć daleko od celu (np. lotnisko wylotu). */
const isTravelLeg = (item: Pick<ScheduleItem, 'title' | 'type'>): boolean =>
  item.type === 'transport' || /\blot\b|wylot|przylot|lotnisk|dworzec|przejazd|transfer|prom\b/i.test(item.title);

/** Szuka miejsca o podanej nazwie w okolicy `near`; null, gdy serwis mapowy go nie zna. */
export type PointLocator = (title: string, near: LatLng) => Promise<LatLng | null>;

export interface PlanCheckReport {
  /** Liczba punktów sprawdzonych (po odrzuceniu niepoprawnych współrzędnych). */
  checked: number;
  /** Tytuły punktów, którym poprawiono położenie na podstawie serwisu mapowego. */
  corrected: string[];
  /** Tytuły punktów usuniętych – leżały za daleko i nie udało się ich odnaleźć w okolicy celu. */
  removed: string[];
}

export interface PlanCheckOptions {
  /** Dopuszczalna odległość od celu w km. */
  maxKm: number;
  /** Geokodowanie nazwy punktu; bez niego dalekie punkty są od razu usuwane. */
  locate?: PointLocator;
  /** Limit zapytań do serwisu mapowego (publiczne API – oszczędzamy). */
  maxLookups?: number;
}

/**
 * Sprawdza odległość każdego punktu planu od celu podróży i naprawia albo usuwa punkty błędne.
 * Nie zmienia danych wejściowych.
 */
export async function validatePlanCoordinates(
  days: TripDay[],
  center: LatLng,
  { maxKm, locate, maxLookups = 6 }: PlanCheckOptions,
): Promise<{ days: TripDay[]; report: PlanCheckReport }> {
  const report: PlanCheckReport = { checked: 0, corrected: [], removed: [] };
  let lookups = 0;
  const checkedDays: TripDay[] = [];

  for (const day of days) {
    const items: ScheduleItem[] = [];
    for (const item of day.items) {
      if (!isValidCoordinate(item.lat, item.lng)) {
        report.removed.push(item.title);
        continue;
      }
      report.checked += 1;
      if (distanceKm(center, item) <= maxKm || isTravelLeg(item)) {
        items.push(item);
        continue;
      }

      let found: LatLng | null = null;
      if (locate && lookups < maxLookups) {
        lookups += 1;
        found = await locate(item.title, center).catch(() => null);
      }
      if (found && isValidCoordinate(found.lat, found.lng) && distanceKm(center, found) <= maxKm) {
        items.push({ ...item, lat: found.lat, lng: found.lng });
        report.corrected.push(item.title);
      } else {
        report.removed.push(item.title);
      }
    }
    checkedDays.push({ ...day, items });
  }

  return { days: checkedDays, report };
}

const listTitles = (titles: string[]): string => {
  const shown = titles.slice(0, 3).map((t) => `„${t}”`).join(', ');
  return titles.length > 3 ? `${shown} i ${titles.length - 3} inne` : shown;
};

/** Komunikaty dla użytkownika o tym, co zmieniła kontrola współrzędnych (puste, gdy nic). */
export const describePlanCheck = (report: PlanCheckReport): string[] => {
  const notes: string[] = [];
  if (report.corrected.length > 0) {
    notes.push(`Poprawiono położenie na mapie (${report.corrected.length}): ${listTitles(report.corrected)} – współrzędne z AI nie zgadzały się z mapą.`);
  }
  if (report.removed.length > 0) {
    notes.push(`Pominięto punkty z błędną lokalizacją (${report.removed.length}): ${listTitles(report.removed)}. Możesz dodać je ręcznie z wyszukiwarki.`);
  }
  return notes;
};
