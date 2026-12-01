import { useEffect, useState } from 'react';
import { reverseCountryCode } from '../lib/geocoding';

/**
 * Kod kraju (ISO, np. 'JP') dla współrzędnych celu podróży.
 * `undefined` – jeszcze ustalamy, `null` – nie udało się (brak współrzędnych, morze, błąd sieci).
 */
export function useCountryCode(lat: number | null, lng: number | null): string | null | undefined {
  const key = lat != null && lng != null ? `${lat.toFixed(2)},${lng.toFixed(2)}` : '';
  const [result, setResult] = useState<{ key: string; code: string | null } | null>(null);

  useEffect(() => {
    if (!key || lat == null || lng == null) return;
    let cancelled = false;
    reverseCountryCode(lat, lng)
      .then((code) => {
        if (!cancelled) setResult({ key, code });
      })
      .catch(() => {
        if (!cancelled) setResult({ key, code: null });
      });
    return () => {
      cancelled = true;
    };
  }, [key, lat, lng]);

  if (!key) return null;
  return result?.key === key ? result.code : undefined;
}
