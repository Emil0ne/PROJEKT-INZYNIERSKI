import { MapContainer, Marker, Polyline, Popup, ZoomControl, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Plus, Loader2, MapPin, Maximize2, Trash2 } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import 'leaflet/dist/leaflet.css';
import { useState, useEffect, useRef } from 'react';
import { DEFAULT_CENTER, DEFAULT_PIN_COLOR } from '../lib/constants';
import { BaseMapLayer } from './map/BaseMapLayer';
import { Button } from './ui';
import type { ClickedPoint, Place } from '../types/place';
import { findPoiAt, type MapPoi } from '../lib/mapPoi';

/**
 * Pinezka odwiedzonego miejsca (mapa odkrywcy w Dashboardzie): turkusowa „łezka” z białym środkiem,
 * nazwa miasta w dymku po najechaniu, przy dodaniu krótka animacja „wpadnięcia”.
 * Ikony trzymamy w pamięci podręcznej – nowa ikona przy każdym renderze restartowałaby animację.
 */
const visitedPinCache = new Map<string, L.DivIcon>();

const getVisitedPin = (label: string): L.DivIcon => {
  const cached = visitedPinCache.get(label);
  if (cached) return cached;
  const html = renderToStaticMarkup(
    <div className="visited-pin group relative w-[28px] h-[36px]">
      <svg viewBox="0 0 28 36" width="28" height="36" className="drop-shadow-md transition-transform duration-200 origin-bottom group-hover:scale-110" aria-hidden="true">
        <path
          d="M14 34.5S2 23.2 2 13.8a12 12 0 0 1 24 0C26 23.2 14 34.5 14 34.5z"
          className="fill-emerald-600 stroke-white"
          strokeWidth="2.5"
        />
        <circle cx="14" cy="13.8" r="4.6" className="fill-white" />
      </svg>
      <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 whitespace-nowrap rounded-full bg-zinc-900 text-white text-[11px] font-semibold px-2.5 py-0.5 opacity-0 translate-y-1 transition-all duration-150 group-hover:opacity-100 group-hover:translate-y-0">
        {label}
      </span>
    </div>,
  );
  const icon = L.divIcon({
    html,
    className: 'visited-leaflet-icon bg-transparent border-0',
    iconSize: [28, 36],
    iconAnchor: [14, 35],
    popupAnchor: [0, -36],
  });
  visitedPinCache.set(label, icon);
  return icon;
};

// Generator pinezki obsługujący zarówno klasy Tailwinda jak i kolory HEX / RGB
// Pinezki planu w pamięci podręcznej (po kolorze): nowa ikona przy każdym renderze podmieniałaby element
// pod kursorem i dymek otwierany po najechaniu migotałby
const plannerPinCache = new Map<string, L.DivIcon>();
const createPlannerPin = (colorValue: string) => {
  const cached = plannerPinCache.get(colorValue);
  if (cached) return cached;
  const icon = buildPlannerPin(colorValue);
  plannerPinCache.set(colorValue, icon);
  return icon;
};

const buildPlannerPin = (colorValue: string) => {
  const isCustomColor = colorValue && colorValue.startsWith('#');
  const style = isCustomColor ? { backgroundColor: colorValue } : {};
  const className = isCustomColor 
    ? "w-6 h-6 text-white rounded-full shadow-sm border-2 border-white flex items-center justify-center transform transition-transform hover:scale-125"
    : `w-6 h-6 ${colorValue || 'bg-emerald-600'} text-white rounded-full shadow-sm border-2 border-white flex items-center justify-center transform transition-transform hover:scale-125`;

  const html = renderToStaticMarkup(
    <div className={className} style={style}>
      <div className="w-2 h-2 bg-white rounded-full"></div>
    </div>
  );
  return L.divIcon({
    html,
    className: 'custom-planner-leaflet-icon bg-transparent border-0',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
  });
};

/** Zakres przesuwania mapy: szerokości jak w projekcji Web Mercator (±85°), długości z zapasem na „zawinięcie” świata. */
const WORLD_BOUNDS: L.LatLngBoundsExpression = [[-85, -540], [85, 540]];
const MIN_ZOOM = 2;

/** Linia trasy łącząca punkty dnia w kolejności odwiedzania. */
export interface MapRoute {
  /** Punkty [lat, lng] w kolejności przejścia. */
  points: [number, number][];
  /** Kolor HEX linii (np. kolor aktywnego dnia). */
  color: string;
  /** true – linia biegnie po drogach (ciągła); false – odcinki w linii prostej (przerywana). */
  followsStreets?: boolean;
}

interface TravelMapProps {
  route?: MapRoute | null;
  places: Place[];
  visitedPlaces: Place[];
  onTogglePlace: (place: Place) => void;
  className?: string;
  zoomControl?: boolean;
  center?: [number, number];
  zoom?: number;
  isPlannerMode?: boolean;
  /** Kliknięcie w mapę; poi – atrakcja z podkładu pod kursorem (nazwa + dokładne położenie), jeśli była. */
  onMapClick?: (lat: number, lng: number, poi: MapPoi | null) => void;
  clickedPoint?: ClickedPoint | null;
  onAddClickedPoint?: () => void;
  onCloseClickedPoint?: () => void;
  /**
   * Punkty, do których mapa dopasowuje widok (zamiast center/zoom): raz przy wejściu, potem tylko
   * dosuwa do nowo dodanego punktu. Pokazuje też przycisk „Pokaż wszystkie miejsca”.
   */
  fitTo?: [number, number][];
  /** Odstępy od krawędzi przy dopasowaniu w px: [lewo, góra] i [prawo, dół] – np. miejsce na pływający panel. */
  fitPadding?: { topLeft: [number, number]; bottomRight: [number, number] };
  /** Przesunięcie w px, o które punkt center ma być odsunięty od środka mapy (np. [240, 0] – w prawo od panelu). */
  viewOffset?: [number, number];
}

// Komponent do płynnego przesuwania mapy
function MapUpdater({ center, zoom, offset }: { center: [number, number], zoom: number, offset?: [number, number] }) {
  const map = useMap();
  const [lat, lng] = center;
  const [dx, dy] = offset ?? [0, 0];

  useEffect(() => {
    if (!isNaN(lat) && !isNaN(lng)) {
      // Przesunięcie: punkt ma wylądować na środku WOLNEJ części mapy (obok panelu / nad dolnym arkuszem)
      const target = dx || dy ? map.unproject(map.project([lat, lng], zoom).subtract([dx, dy]), zoom) : L.latLng(lat, lng);
      map.flyTo(target, zoom, { animate: true, duration: 1.2 });
    }
  }, [lat, lng, zoom, map, dx, dy]);
  
  return null;
}

/**
 * Leaflet mierzy kontener tylko przy starcie. Gdy mapa montuje się w trakcie animacji
 * (np. wysuwany panel w Planerze) albo kontener zmienia rozmiar, trzeba przeliczyć wymiary –
 * inaczej kafelki dociągają się tylko dla pierwotnego, wąskiego obszaru.
 */
function MapResizeWatcher() {
  const map = useMap();

  useEffect(() => {
    const container = map.getContainer();
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => map.invalidateSize({ animate: false }));
    });
    observer.observe(container);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);

  return null;
}

/** Najbliższe przybliżenie przy dopasowaniu – sama jedna pinezka pokazuje region (np. Europę Środkową), nie miasto. */
const FIT_MAX_ZOOM = 5;

type FitPadding = NonNullable<TravelMapProps['fitPadding']>;
const DEFAULT_FIT_PADDING: FitPadding = { topLeft: [40, 40], bottomRight: [40, 40] };

const pointKey = ([lat, lng]: [number, number]) => `${lat.toFixed(4)},${lng.toFixed(4)}`;
const parseKey = (key: string) => key.split(',').map(Number) as [number, number];

/** Pokazuje wszystkie punkty naraz, z miejscem na pływające panele. */
const fitAllPoints = (map: L.Map, points: [number, number][], padding: FitPadding) => {
  if (points.length === 0) return;
  map.flyToBounds(L.latLngBounds(points), {
    paddingTopLeft: padding.topLeft,
    paddingBottomRight: padding.bottomRight,
    maxZoom: FIT_MAX_ZOOM,
    duration: 1.2,
  });
};

/**
 * Gdy punkt jest poza wolną częścią mapy (bez pływających paneli), płynnie ustawia go na jej środku,
 * nie zmieniając przybliżenia. Gdy jest widoczny – nic nie robi.
 */
const centerIfOutside = (map: L.Map, point: [number, number], padding: FitPadding) => {
  const [padLeft, padTop] = padding.topLeft;
  const [padRight, padBottom] = padding.bottomRight;
  const size = map.getSize();
  const p = map.latLngToContainerPoint(point);
  const inside = p.x >= padLeft && p.x <= size.x - padRight && p.y >= padTop && p.y <= size.y - padBottom;
  if (inside) return;
  // Przesunięcie środka wolnego obszaru względem środka całej mapy
  const offset = L.point((padLeft - padRight) / 2, (padTop - padBottom) / 2);
  const zoom = map.getZoom();
  const target = map.unproject(map.project(point, zoom).subtract(offset), zoom);
  map.flyTo(target, zoom, { duration: 1 });
};

/**
 * Sterowanie widokiem mapy odkrywcy:
 *  - przy wejściu (pierwsze wczytanie punktów) – raz pokazuje wszystkie pinezki,
 *  - po dodaniu – nie zmienia zoomu; gdy nowa pinezka jest poza widokiem, ustawia ją na środku,
 *  - po usunięciu – nic nie robi (użytkownik nie traci tego, co oglądał).
 */
function MapFitter({ points, padding }: { points: [number, number][]; padding: FitPadding }) {
  const map = useMap();
  const key = points.map(pointKey).join(';');
  const hasFittedRef = useRef(false);
  const previousRef = useRef<Set<string>>(new Set());
  const [padLeft, padTop] = padding.topLeft;
  const [padRight, padBottom] = padding.bottomRight;

  useEffect(() => {
    const keys = key ? key.split(';') : [];
    const previous = previousRef.current;
    previousRef.current = new Set(keys);
    if (keys.length === 0) return;

    const pad: FitPadding = { topLeft: [padLeft, padTop], bottomRight: [padRight, padBottom] };
    if (!hasFittedRef.current) {
      hasFittedRef.current = true;
      fitAllPoints(map, keys.map(parseKey), pad);
      return;
    }

    const added = keys.filter((k) => !previous.has(k));
    if (added.length > 0) centerIfOutside(map, parseKey(added[added.length - 1]), pad);
  }, [key, map, padLeft, padTop, padRight, padBottom]);

  return null;
}

/** Okrągły przycisk nad kontrolkami zoomu: „Pokaż wszystkie miejsca”. */
function FitAllButton({ points, padding }: { points: [number, number][]; padding: FitPadding }) {
  const map = useMap();
  const ref = useRef<HTMLButtonElement>(null);

  // Kliknięcie w przycisk nie może przejść do mapy (np. jako kliknięcie w punkt w Planerze)
  useEffect(() => {
    if (ref.current) {
      L.DomEvent.disableClickPropagation(ref.current);
      L.DomEvent.disableScrollPropagation(ref.current);
    }
  }, []);

  if (points.length === 0) return null;
  return (
    <button
      ref={ref}
      type="button"
      aria-label="Pokaż wszystkie miejsca"
      title="Pokaż wszystkie miejsca"
      onClick={() => fitAllPoints(map, points, padding)}
      className="absolute right-3 top-[84px] lg:top-auto lg:right-[10px] lg:bottom-[98px] z-[1000] w-[38px] h-[38px] rounded-full bg-white border border-stone-200 shadow-float text-zinc-900 flex items-center justify-center cursor-pointer transition-colors hover:bg-emerald-50 hover:text-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40"
    >
      <Maximize2 className="w-4 h-4" />
    </button>
  );
}

interface MapEventsHandlerProps {
  onMapClick?: TravelMapProps['onMapClick'];
  clickedPoint?: ClickedPoint | null;
  onCloseClickedPoint?: () => void;
}

function MapEventsHandler({ onMapClick, clickedPoint, onCloseClickedPoint }: MapEventsHandlerProps) {
  const map = useMapEvents({
    click(e) {
      if (onMapClick) onMapClick(e.latlng.lat, e.latlng.lng, findPoiAt(map, e.latlng.lat, e.latlng.lng));
    },
    // Użytkownik zaczął przesuwać mapę – porzuca wybrane miejsce, więc dymek „Dodaj do planu” znika
    dragstart() {
      if (clickedPoint) onCloseClickedPoint?.();
    },
    // Po przybliżeniu/oddaleniu wybrane miejsce wypadło poza widok – też zamykamy dymek
    moveend() {
      if (clickedPoint && !map.getBounds().contains([clickedPoint.lat, clickedPoint.lng])) onCloseClickedPoint?.();
    },
  });
  return null;
}

/** Znacznik atrakcji pod kursorem: łezka nad ikonką + nazwa i podpowiedź, że kliknięcie ją doda. */
const hoverPinCache = new Map<string, L.DivIcon>();
const getHoverPin = (name: string): L.DivIcon => {
  const cached = hoverPinCache.get(name);
  if (cached) return cached;
  const html = renderToStaticMarkup(
    <div className="pointer-events-none relative w-[28px] h-[36px]">
      <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 whitespace-nowrap rounded-xl bg-zinc-900 text-white px-2.5 py-1 shadow-float text-center">
        <span className="block text-[12px] font-bold leading-tight">{name}</span>
        <span className="block text-[10px] text-emerald-200 leading-tight">kliknij, aby dodać do planu</span>
      </span>
      <svg viewBox="0 0 28 36" width="28" height="36" className="drop-shadow-md" aria-hidden="true">
        <path d="M14 34.5S2 23.2 2 13.8a12 12 0 0 1 24 0C26 23.2 14 34.5 14 34.5z" className="fill-emerald-600 stroke-white" strokeWidth="2.5" />
        <circle cx="14" cy="13.8" r="4.6" className="fill-white" />
      </svg>
    </div>,
  );
  const icon = L.divIcon({ html, className: 'bg-transparent border-0', iconSize: [28, 36], iconAnchor: [14, 44] });
  hoverPinCache.set(name, icon);
  return icon;
};

/**
 * Podgląd atrakcji pod kursorem (Planer): po najechaniu na ikonkę atrakcji na mapie pokazujemy nad nią
 * pinezkę z nazwą, a kursor zmienia się w „rączkę” – widać, co zostanie dodane, zanim użytkownik kliknie.
 */
function PoiHoverPreview() {
  const [hovered, setHovered] = useState<MapPoi | null>(null);
  const frame = useRef(0);

  const map = useMapEvents({
    mousemove(e) {
      cancelAnimationFrame(frame.current);
      const { lat, lng } = e.latlng;
      frame.current = requestAnimationFrame(() => {
        const poi = findPoiAt(map, lat, lng, 12, { hover: true });
        setHovered((prev) => (prev?.name === poi?.name && prev?.lat === poi?.lat ? prev : poi));
      });
    },
    mouseout() { setHovered(null); },
    dragstart() { setHovered(null); },
    zoomstart() { setHovered(null); },
  });

  useEffect(() => {
    const container = map.getContainer();
    container.style.cursor = hovered ? 'pointer' : '';
    return () => { container.style.cursor = ''; };
  }, [hovered, map]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  if (!hovered) return null;
  return <Marker position={[hovered.lat, hovered.lng]} icon={getHoverPin(hovered.name)} interactive={false} zIndexOffset={2000} />;
}

export function TravelMap({
  route,
  places,
  visitedPlaces, 
  onTogglePlace, 
  className = "w-full h-full", 
  zoomControl = true, 
  center = DEFAULT_CENTER, 
  zoom = 4,
  isPlannerMode = false,
  onMapClick,
  clickedPoint,
  onAddClickedPoint,
  onCloseClickedPoint,
  fitTo,
  fitPadding,
  viewOffset,
}: TravelMapProps) {
  const [openPopupPlace, setOpenPopupPlace] = useState<Place | null>(null);

  const displayedPlacesMap = new Map<string, Place>();
  visitedPlaces.forEach(p => displayedPlacesMap.set(p.id, p));
  places.forEach(p => displayedPlacesMap.set(p.id, p));
  if (openPopupPlace) {
    displayedPlacesMap.set(openPopupPlace.id, openPopupPlace);
  }
  const displayedPlaces = Array.from(displayedPlacesMap.values());

  return (
    <MapContainer
      center={center}
      zoom={zoom}
      className={`z-0 ${className}`}
      zoomControl={false}
      // Granica świata: podkład MapLibre sam nie wychodzi poza bieguny, więc Leaflet (pinezki) też nie może –
      // inaczej przy oddaleniu i przeciągnięciu pinezki „uciekały” od mapy. W poziomie zostaje swoboda (±1,5 świata).
      maxBounds={WORLD_BOUNDS}
      maxBoundsViscosity={1}
      // Przy największym oddaleniu świat wypełnia wysokość ekranu – bez szarych pasów nad i pod mapą
      minZoom={MIN_ZOOM}
      worldCopyJump
    >
      {fitTo ? (
        <>
          <MapFitter points={fitTo} padding={fitPadding ?? DEFAULT_FIT_PADDING} />
          <FitAllButton points={fitTo} padding={fitPadding ?? DEFAULT_FIT_PADDING} />
        </>
      ) : (
        <MapUpdater center={center} zoom={zoom} offset={viewOffset} />
      )}
      <MapResizeWatcher />
      <MapEventsHandler onMapClick={onMapClick} clickedPoint={clickedPoint} onCloseClickedPoint={onCloseClickedPoint} />
      {isPlannerMode && onMapClick && <PoiHoverPreview />}
      {zoomControl && <ZoomControl position="bottomright" />}
      
      <BaseMapLayer />
      
      {route && route.points.length > 1 && (route.followsStreets ? (
        <>
          {/* Trasa po ulicach: ciągła linia w kolorze dnia na białym obrysie (czytelna na każdym tle) */}
          <Polyline
            positions={route.points}
            pathOptions={{ color: '#ffffff', weight: 8, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }}
            interactive={false}
          />
          <Polyline
            positions={route.points}
            pathOptions={{
              color: route.color.startsWith('#') ? route.color : DEFAULT_PIN_COLOR,
              weight: 4.5,
              opacity: 0.95,
              lineCap: 'round',
              lineJoin: 'round',
            }}
            interactive={false}
          />
        </>
      ) : (
        <Polyline
          positions={route.points}
          pathOptions={{
            color: route.color.startsWith('#') ? route.color : DEFAULT_PIN_COLOR,
            weight: 4,
            opacity: 0.75,
            dashArray: '8 8',
            lineCap: 'round',
            lineJoin: 'round',
          }}
          interactive={false}
        />
      ))}

      {displayedPlaces.map(place => {
        const isVisited = visitedPlaces.some(p => p.id === place.id);
        const currentPin = isPlannerMode
          ? createPlannerPin(place.color || 'bg-emerald-600')
          : getVisitedPin(place.name || place.displayName);

        return (
          <Marker 
            key={place.id} 
            position={[place.lat, place.lng]} 
            icon={currentPin}
            eventHandlers={{
              popupopen: () => setOpenPopupPlace(place),
              popupclose: () => setOpenPopupPlace(null),
              // Planer: nazwa punktu pokazuje się po najechaniu (dymek bez przycisków), znika po zjechaniu
              ...(isPlannerMode
                ? {
                    mouseover: (e: L.LeafletMouseEvent) => e.target.openPopup(),
                    mouseout: (e: L.LeafletMouseEvent) => e.target.closePopup(),
                  }
                : {}),
            }}
          >
            <Popup autoPan={!isPlannerMode} autoPanPadding={[24, 72]} closeButton={false} className="app-popup">
              <div className="bg-white rounded-2xl p-3 shadow-float border border-stone-200/80 min-w-[240px] flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <div className="bg-emerald-50 p-2 rounded-xl shrink-0">
                    <MapPin className="w-4 h-4 text-emerald-700" />
                  </div>
                  <span className="font-bold text-zinc-900 text-xs truncate leading-snug">
                    {place.displayName || place.name}
                  </span>
                </div>
                {!isPlannerMode && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={(e) => { e.stopPropagation(); onTogglePlace(place); }}
                    className={`px-3 py-1.5 text-xs shrink-0 ${isVisited ? 'hover:!bg-red-50 hover:!border-red-200 hover:text-red-700' : ''}`}
                  >
                    {isVisited ? (
                      <><Trash2 className="w-3.5 h-3.5" /> <span>Usuń</span></>
                    ) : (
                      <><Plus className="w-3.5 h-3.5 text-emerald-700" /> <span>Dodaj</span></>
                    )}
                  </Button>
                )}
              </div>
            </Popup>
          </Marker>
        );
      })}

      {clickedPoint && (
        <Popup 
          position={[clickedPoint.lat, clickedPoint.lng]} 
          eventHandlers={{
            remove: () => onCloseClickedPoint?.()
          }}
          autoPan
          autoPanPadding={[24, 72]}
          className="app-popup"
        >
          <div className="bg-white rounded-2xl p-4 shadow-float border border-stone-200/80 min-w-[220px] flex flex-col gap-3">
            {clickedPoint.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-2">
                <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                <span className="font-bold text-stone-700 text-xs">Pobieranie lokacji...</span>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2.5">
                  <div className="bg-emerald-50 p-2 rounded-xl shrink-0 mt-0.5">
                    <MapPin className="w-4 h-4 text-emerald-700" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-wider text-stone-400">Wybrane miejsce</div>
                    <div className="font-bold text-zinc-900 text-sm leading-tight mt-0.5">
                      {clickedPoint.name}
                    </div>
                  </div>
                </div>
                <Button
                  size="sm"
                  fullWidth
                  onClick={(e) => { e.stopPropagation(); onAddClickedPoint?.(); }}
                  className="text-xs"
                >
                  <Plus className="w-4 h-4" /> Dodaj do planu dnia
                </Button>
              </>
            )}
          </div>
        </Popup>
      )}
    </MapContainer>
  );
}