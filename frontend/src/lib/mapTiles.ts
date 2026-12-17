/**
 * Podkłady mapy.
 *
 * Z kluczem `VITE_MAPTILER_KEY` (frontend/.env.local, poza repo) – MapTiler:
 *  - wektorowo (MapLibre GL) z polskimi nazwami miejsc (`name:pl`, a gdy jej brak – nazwa łacińska),
 *  - rastrowo jako zapas (nazwy łacińskie), gdy wektor się nie załaduje (np. brak WebGL).
 * Bez klucza – OpenStreetMap (nazwy w lokalnych językach i alfabetach).
 *
 * Klucz MapTilera jest z założenia „publiczny” (trafia do przeglądarki) – zabezpiecza go lista
 * dozwolonych domen (Allowed HTTP Origins) w panelu MapTiler.
 */

const rawKey = (import.meta.env.VITE_MAPTILER_KEY as string | undefined)?.trim() ?? '';

export const MAPTILER_KEY = rawKey;
export const hasMapTiler = rawKey.length > 0;

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

export const MAPTILER_ATTRIBUTION =
  `<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">&copy; MapTiler</a> ${OSM_ATTRIBUTION}`;

/** Styl wektorowy MapTiler Streets (MapLibre GL). */
export const MAPTILER_STYLE_URL = `https://api.maptiler.com/maps/streets-v2/style.json?key=${encodeURIComponent(rawKey)}`;

/** Rastrowe kafelki: MapTiler (gdy jest klucz) albo publiczny serwer OSM. */
export const RASTER_TILES = hasMapTiler
  ? {
      url: `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${encodeURIComponent(rawKey)}`,
      attribution: MAPTILER_ATTRIBUTION,
    }
  : {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: OSM_ATTRIBUTION,
    };

/** Wyrażenie MapLibre: nazwa po polsku, a gdy jej brak – łacińska, na końcu oryginalna. */
export const POLISH_LABEL: unknown[] = ['coalesce', ['get', 'name:pl'], ['get', 'name:latin'], ['get', 'name']];

/** Kolory podkładu z palety aplikacji (zmienne --map-* w theme.css) – jako `rgb(r, g, b)`. */
export interface MapPalette {
  water: string;
  waterLine: string;
  land: string;
  park: string;
}

const readRgb = (name: string, fallback: [number, number, number], factor = 1): string => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const parts = raw.split(/[\s,]+/).map(Number);
  const rgb = parts.length === 3 && parts.every((n) => Number.isFinite(n)) ? parts : fallback;
  return `rgb(${rgb.map((n) => Math.round(n * factor)).join(', ')})`;
};

export const readMapPalette = (): MapPalette => ({
  water: readRgb('--map-water', [198, 233, 236]),
  waterLine: readRgb('--map-water', [198, 233, 236], 0.86),
  land: readRgb('--map-land', [246, 241, 231]),
  park: readRgb('--map-park', [217, 236, 201]),
});

/** Warstwy zieleni w stylu MapTiler Streets, które malujemy kolorem parku. */
export const PARK_LAYER = /^(meadow|scrub|forest|wood|grass|park|nature)/i;
