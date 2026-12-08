import { useCallback, useEffect, useState } from 'react';
import { TileLayer, useMap } from 'react-leaflet';
import {
  MAPTILER_ATTRIBUTION,
  MAPTILER_STYLE_URL,
  PARK_LAYER,
  POLISH_LABEL,
  RASTER_TILES,
  hasMapTiler,
  readMapPalette,
} from '../../lib/mapTiles';
import { registerGlMap, unregisterGlMap } from '../../lib/mapPoi';

type Mode = 'vector' | 'raster';

const supportsWebGL = (): boolean => {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
};

/** Czy etykieta warstwy pokazuje nazwę miejsca (a nie np. numer domu czy drogi). */
const isNameLabel = (textField: unknown): boolean => /name/.test(JSON.stringify(textField ?? ''));

/**
 * Wektorowy podkład MapTiler (MapLibre GL) w Leaflecie – z polskimi nazwami miejsc.
 * MapLibre ładujemy dynamicznie, żeby nie powiększał głównej paczki aplikacji.
 */
function VectorBaseLayer({ onFail }: { onFail: () => void }) {
  const map = useMap();

  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};

    (async () => {
      try {
        const [plugin, maplibre, worker] = await Promise.all([
          import('@maplibre/maplibre-gl-leaflet'),
          import('maplibre-gl'),
          // Worker MapLibre budowany przez Vite – bez tego biblioteka nie znajduje go po zbudowaniu.
          import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
          import('maplibre-gl/dist/maplibre-gl.css'),
        ]);
        if (cancelled) return;
        maplibre.setWorkerUrl(worker.default);

        const layer = plugin.maplibreGL({ style: MAPTILER_STYLE_URL, attributionControl: false });
        layer.addTo(map); // mapa MapLibre powstaje dopiero przy dodaniu warstwy
        map.attributionControl?.addAttribution(MAPTILER_ATTRIBUTION);
        cleanup = () => {
          map.attributionControl?.removeAttribution(MAPTILER_ATTRIBUTION);
          map.removeLayer(layer);
        };

        const gl = layer.getMaplibreMap();
        // Udostępniamy mapę wektorową do rozpoznawania klikniętych atrakcji (lib/mapPoi.ts)
        // _update() wtyczki ustawia widok MapLibre na bieżący środek/zoom Leafleta (metoda wewnętrzna, stąd rzutowanie)
        registerGlMap(map, gl, () => (layer as unknown as { _update?: () => void })._update?.());
        const removeLayer = cleanup;
        cleanup = () => {
          unregisterGlMap(map);
          removeLayer();
        };
        // Etykiety po polsku + kolory podkładu z palety aplikacji (woda, ląd, zieleń).
        const applyStyle = () => {
          const palette = readMapPalette();
          for (const styleLayer of gl.getStyle().layers ?? []) {
            const { id, type } = styleLayer;
            const sourceLayer = (styleLayer as { 'source-layer'?: string })['source-layer'];
            if (type === 'symbol') {
              const textField = gl.getLayoutProperty(id, 'text-field');
              if (textField && isNameLabel(textField)) {
                gl.setLayoutProperty(id, 'text-field', POLISH_LABEL as never);
              }
            } else if (type === 'background') {
              gl.setPaintProperty(id, 'background-color', palette.land);
            } else if (type === 'fill' && sourceLayer === 'water') {
              gl.setPaintProperty(id, 'fill-color', palette.water);
            } else if (type === 'line' && sourceLayer === 'waterway' && /river|stream|canal/i.test(id)) {
              gl.setPaintProperty(id, 'line-color', palette.waterLine);
            } else if (type === 'line' && /ferry/i.test(id)) {
              // Trasy promów zostają, ale wyciszone – na jasnym morzu inaczej tworzą „pajęczynę”
              gl.setPaintProperty(id, 'line-color', palette.waterLine);
              gl.setPaintProperty(id, 'line-opacity', 0.7);
            } else if (type === 'fill' && PARK_LAYER.test(id)) {
              gl.setPaintProperty(id, 'fill-color', palette.park);
            }
          }
        };
        gl.on('style.load', applyStyle);
        // Styl mógł się wczytać, zanim podpięliśmy nasłuch (np. z pamięci podręcznej przeglądarki)
        if (gl.isStyleLoaded()) applyStyle();
        // Błąd przed załadowaniem stylu (np. klucz odrzucony dla tej domeny) → kafelki rastrowe.
        let loaded = false;
        gl.once('load', () => { loaded = true; });
        gl.on('error', (e) => {
          if (loaded || cancelled) return;
          console.warn('[BaseMapLayer] Mapa wektorowa niedostępna – przechodzę na kafelki rastrowe:', e.error);
          onFail();
        });
      } catch (err) {
        console.warn('[BaseMapLayer] Nie udało się załadować MapLibre – przechodzę na kafelki rastrowe:', err);
        if (!cancelled) onFail();
      }
    })();

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [map, onFail]);

  return null;
}

/** Podkład mapy: MapTiler wektorowo (polskie nazwy) → MapTiler rastrowo → OpenStreetMap (bez klucza). */
export function BaseMapLayer() {
  const [mode, setMode] = useState<Mode>(() => (hasMapTiler && supportsWebGL() ? 'vector' : 'raster'));
  const fallbackToRaster = useCallback(() => setMode('raster'), []);

  if (mode === 'vector') return <VectorBaseLayer onFail={fallbackToRaster} />;
  return <TileLayer url={RASTER_TILES.url} attribution={RASTER_TILES.attribution} maxZoom={19} />;
}
