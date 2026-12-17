import { useState } from 'react';
import type { RouteMode } from '../lib/routing';

/**
 * Wybór „pieszo / autem / automatycznie” dla dnia planu.
 *
 * Kontrakt z backendem nie ma na to pola, więc wybór zapisujemy lokalnie w przeglądarce,
 * po identyfikatorze podróży i DACIE dnia (identyfikatory dni z backendu zmieniają się przy zapisie,
 * a data dnia nie). Brak wpisu = tryb automatyczny.
 */
const STORAGE_KEY = 'ta.routeModes';

const readAll = (): Record<string, RouteMode> => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, RouteMode>;
  } catch {
    return {};
  }
};

export function useRouteMode(tripId: string, date: string | null): [RouteMode, (mode: RouteMode) => void] {
  const [modes, setModes] = useState<Record<string, RouteMode>>(readAll);
  const key = date ? `${tripId}|${date}` : '';
  const mode: RouteMode = (key && modes[key]) || 'auto';

  const setMode = (next: RouteMode) => {
    if (!key) return;
    setModes((prev) => {
      const updated = { ...prev };
      if (next === 'auto') delete updated[key];
      else updated[key] = next;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        /* brak storage – wybór działa do odświeżenia */
      }
      return updated;
    });
  };

  return [mode, setMode];
}
