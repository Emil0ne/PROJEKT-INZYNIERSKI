import type L from 'leaflet';
import type { Map as GlMap, MapGeoJSONFeature } from 'maplibre-gl';

/**
 * Rozpoznawanie atrakcji pod kursorem na wektorowym podkładzie (MapLibre w Leaflecie).
 *
 * Kliknięcie w mapę daje tylko współrzędne – reverse geocoding (Nominatim) zwraca wtedy najbliższy
 * ADRES (numer domu, ulicę), a nie ikonkę, w którą użytkownik celował. Mapa wektorowa wie jednak,
 * jakie obiekty narysowała: pytamy ją o symbole atrakcji w promieniu kilkunastu pikseli od kliknięcia
 * i bierzemy nazwę oraz dokładne położenie najbliższej z nich.
 */

interface GlEntry {
  gl: GlMap;
  /** Wymusza zgodność widoku MapLibre z Leafletem (po zoomie kółkiem bywa spóźniona o jedno zdarzenie). */
  sync: () => void;
}

const glMaps = new WeakMap<L.Map, GlEntry>();

/** BaseMapLayer rejestruje tu mapę MapLibre po jej utworzeniu (i wyrejestrowuje przy sprzątaniu). */
export const registerGlMap = (map: L.Map, gl: GlMap, sync: () => void = () => {}) => glMaps.set(map, { gl, sync });
export const unregisterGlMap = (map: L.Map) => glMaps.delete(map);

/** Warstwy ze schematu MapTiler, w których są „klikalne” miejsca (atrakcje, lotniska, szczyty). */
const POI_SOURCE_LAYERS = new Set(['poi', 'aerodrome_label', 'mountain_peak']);

export interface MapPoi {
  name: string;
  lat: number;
  lng: number;
}

/** Nazwa czytelna dla Polaka: polska → angielska → łacińska transliteracja → oryginalna. */
const readableName = (props: Record<string, unknown>): string | null => {
  for (const key of ['name:pl', 'name:en', 'name:latin', 'name_int', 'name']) {
    const value = props[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
};

const pointOf = (f: MapGeoJSONFeature): [number, number] | null =>
  f.geometry.type === 'Point' ? (f.geometry.coordinates as [number, number]) : null;

/** Najbliższa atrakcja (z nazwą) spośród cech w promieniu `radiusPx` od punktu ekranu `p`. */
const nearestPoi = (gl: GlMap, features: MapGeoJSONFeature[], p: { x: number; y: number }, radiusPx: number): MapPoi | null => {
  let best: { poi: MapPoi; dist: number } | null = null;
  for (const f of features) {
    if (!f.sourceLayer || !POI_SOURCE_LAYERS.has(f.sourceLayer)) continue;
    const coords = pointOf(f);
    const name = readableName((f.properties ?? {}) as Record<string, unknown>);
    if (!coords || !name) continue;
    const fp = gl.project(coords);
    const dist = Math.hypot(fp.x - p.x, fp.y - p.y);
    if (dist <= radiusPx * 1.5 && (!best || dist < best.dist)) best = { poi: { name, lat: coords[1], lng: coords[0] }, dist };
  }
  return best?.poi ?? null;
};

/** Źródła (np. 'maptiler_planet'), z których styl rysuje warstwy atrakcji. */
const poiSources = (gl: GlMap): string[] => {
  const ids = new Set<string>();
  for (const layer of gl.getStyle()?.layers ?? []) {
    const sourceLayer = (layer as { 'source-layer'?: string })['source-layer'];
    const source = (layer as { source?: unknown }).source;
    if (sourceLayer && POI_SOURCE_LAYERS.has(sourceLayer) && typeof source === 'string') ids.add(source);
  }
  return [...ids];
};

/**
 * Najbliższa atrakcja w promieniu `radiusPx` od punktu albo null (np. podkład rastrowy).
 * `hover: true` – lekka wersja do śledzenia kursora (bez wymuszonej synchronizacji widoku i bez
 * przeszukiwania danych kafelków), wywoływana przy ruchu myszy.
 */
export function findPoiAt(map: L.Map, lat: number, lng: number, radiusPx = 14, { hover = false } = {}): MapPoi | null {
  const entry = glMaps.get(map);
  // Bez isStyleLoaded(): zwraca false, dopóki dociągają się kafelki – a narysowane symbole można już pytać
  if (!entry) return null;
  const { gl } = entry;

  try {
    if (!hover) entry.sync();
    const p = gl.project([lng, lat]);
    // 1) symbole faktycznie narysowane pod kursorem – to, co użytkownik widzi
    const rendered = gl.queryRenderedFeatures([
      [p.x - radiusPx, p.y - radiusPx],
      [p.x + radiusPx, p.y + radiusPx],
    ]);
    const hit = nearestPoi(gl, rendered, p, radiusPx);
    if (hit || hover) return hit;

    // 2) zapas: tuż po przybliżeniu lista narysowanych symboli bywa jeszcze pusta – szukamy w danych
    //    załadowanych kafelków (ten sam mały promień, więc trafiamy w ikonę, w którą celowano)
    const fromTiles = poiSources(gl).flatMap((source) =>
      [...POI_SOURCE_LAYERS].flatMap((sourceLayer) => gl.querySourceFeatures(source, { sourceLayer })),
    );
    return nearestPoi(gl, fromTiles as MapGeoJSONFeature[], p, radiusPx * 0.7);
  } catch {
    return null;
  }
}
