import { useEffect, useState } from 'react';
import { chooseProfile, fetchStreetRoute, type RouteMode, type StreetRoute } from '../lib/routing';
import type { LatLng } from '../lib/geo';

export type StreetRouteStatus = 'idle' | 'loading' | 'ok' | 'error';

/** Opóźnienie zapytania – przy przeciąganiu/edycji punktów nie odpytujemy serwisu tras co chwilę. */
const DEBOUNCE_MS = 450;

const toKey = (points: LatLng[]) => points.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join(';');
const fromKey = (key: string): LatLng[] =>
  key.split(';').map((s) => {
    const [lat, lng] = s.split(',').map(Number);
    return { lat, lng };
  });

/**
 * Trasa po ulicach dla punktów dnia. Dopóki nie ma odpowiedzi (albo serwis nie działa),
 * zwraca route = null – wtedy rysujemy linię prostą jak dotąd.
 */
export function useStreetRoute(points: LatLng[], mode: RouteMode = 'auto'): { route: StreetRoute | null; status: StreetRouteStatus } {
  const valid = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  // Klucz obejmuje też wybrany sposób przemieszczania – zmiana „pieszo/autem” pobiera nową trasę
  const key = valid.length > 1 ? `${mode}|${toKey(valid)}` : '';
  const [result, setResult] = useState<{ key: string; route: StreetRoute | null; status: StreetRouteStatus } | null>(null);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const [routeMode, coords] = key.split('|') as [RouteMode, string];
      const pts = fromKey(coords);
      fetchStreetRoute(pts, chooseProfile(pts, routeMode))
        .then((route) => { if (!cancelled) setResult({ key, route, status: 'ok' }); })
        .catch(() => { if (!cancelled) setResult({ key, route: null, status: 'error' }); });
    }, DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [key]);

  if (!key) return { route: null, status: 'idle' };
  if (!result || result.key !== key) return { route: null, status: 'loading' };
  return { route: result.route, status: result.status };
}
