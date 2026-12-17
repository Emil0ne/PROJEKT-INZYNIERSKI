/**
 * Dodatkowe treści z odpowiedzi `/api/trips/generate`, których backend nie zapisuje przy podróży:
 * opis celu (`destinationSummary`), szacowany koszt (`totalEstimatedCost`) i informacje lokalne
 * (`localInfo`: kultura, prawo, koszty – trzy pola tekstowe).
 *
 * Trzymamy je w localStorage po id podróży. Gdy backend zacznie je zwracać w `GET /api/trips/{id}`,
 * wystarczy podmienić odczyt w tym pliku.
 */

export interface AiLocalInfo {
  culture: string[];
  law: string[];
  /** Opis orientacyjnych kosztów na miejscu – wolny tekst od modelu. */
  costsNote: string;
}

export interface TripAiInfo {
  summary?: string;
  estimatedCost?: number;
  localInfo?: AiLocalInfo;
}

const STORAGE_KEY = 'ta.tripAiInfo.v1';

const readAll = (): Record<string, TripAiInfo> => {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, TripAiInfo>) : {};
  } catch {
    return {};
  }
};

const writeAll = (all: Record<string, TripAiInfo>) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* brak storage – treści AI nie przetrwają odświeżenia */
  }
};

export const getTripAiInfo = (tripId: string): TripAiInfo | null => readAll()[tripId] ?? null;

export function saveTripAiInfo(tripId: string, info: TripAiInfo): void {
  if (!info.summary && info.estimatedCost == null && !info.localInfo) return;
  writeAll({ ...readAll(), [tripId]: info });
}

export function removeTripAiInfo(tripId: string): void {
  const all = readAll();
  if (!(tripId in all)) return;
  delete all[tripId];
  writeAll(all);
}

/**
 * Dzieli tekst od modelu na krótkie punkty: po liniach, a w obrębie linii po zdaniach.
 * Usuwa znaczniki list („- ”, „• ”, „1. ”).
 */
export const toBullets = (text: unknown): string[] => {
  if (typeof text !== 'string') return [];
  return text
    .split(/\r?\n+/)
    // znacznik listy zdejmujemy przed podziałem na zdania, żeby „3.” nie zostało osobnym punktem
    .map((line) => line.replace(/^\s*(?:[-•*–]|\d+[.)])\s+/, ''))
    // nowe zdanie tylko przed wielką literą – „ok. 1,50 EUR” zostaje w całości
    .flatMap((line) => line.split(/(?<=[.!?])\s+(?=[A-ZĄĆĘŁŃÓŚŹŻ])/))
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
};

/** Mapuje pole `localInfo` z odpowiedzi backendu (trzy teksty) na dane panelu; null, gdy puste. */
export const parseAiLocalInfo = (raw: unknown): AiLocalInfo | null => {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as { culture?: unknown; law?: unknown; averageCosts?: unknown };
  const info: AiLocalInfo = {
    culture: toBullets(source.culture),
    law: toBullets(source.law),
    costsNote: typeof source.averageCosts === 'string' ? source.averageCosts.trim() : '',
  };
  return info.culture.length > 0 || info.law.length > 0 || info.costsNote ? info : null;
};
