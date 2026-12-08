import { routeLengthKm, type LatLng } from './geo';

/**
 * Trasy po prawdziwych drogach (OSRM na serwerach FOSSGIS – routing.openstreetmap.de):
 *  - route: linia trasy dnia po ulicach + dystans i czas,
 *  - trip:  optymalna kolejność punktów (problem komiwojażera), pierwszy punkt zostaje na miejscu.
 *
 * Serwis jest darmowy i bez klucza, ale publiczny („fair use”) – dlatego wyniki zapamiętujemy,
 * a wywołujący odpytują z opóźnieniem. Docelowo zapytania mogą iść przez backend (ten sam kontrakt).
 * Przy błędzie funkcje rzucają wyjątek – wywołujący wraca wtedy do linii prostej.
 */

export type RouteProfile = 'foot' | 'car';

export interface StreetRoute {
  /** Punkty linii trasy [lat, lng] po drogach. */
  path: [number, number][];
  distanceM: number;
  durationS: number;
  profile: RouteProfile;
  /** Odcinki między kolejnymi punktami (legs[i] = z punktu i do i+1). */
  legs: { distanceM: number; durationS: number }[];
}

const BASE = 'https://routing.openstreetmap.de';
const SERVICE: Record<RouteProfile, string> = { foot: 'routed-foot', car: 'routed-car' };

/** OSRM przyjmuje maks. ok. 100 punktów; dzień planu ma ich kilka–kilkanaście. */
const MAX_POINTS = 60;

/** Wybór użytkownika dla dnia: automatycznie albo wymuszony sposób przemieszczania. */
export type RouteMode = 'auto' | RouteProfile;

/** Odcinek dłuższy niż tyle km (w linii prostej) nie jest już „spacerem” – liczymy go autem. */
const WALK_LEG_MAX_KM = 2.5;
/** Cały dzień dłuższy niż tyle km pieszo to za dużo – też autem. */
const WALK_DAY_MAX_KM = 8;

/**
 * Sposób przemieszczania dla dnia. Tryb 'auto': pieszo po mieście, autem gdy którykolwiek odcinek
 * jest dłuższy niż 2,5 km albo cały dzień ponad 8 km (np. dojazd na Zakrzówek czy wycieczka na Etnę).
 * Wybór użytkownika ('foot' / 'car') ma pierwszeństwo.
 */
export const chooseProfile = (points: LatLng[], mode: RouteMode = 'auto'): RouteProfile => {
  if (mode !== 'auto') return mode;
  const legs = points.slice(1).map((p, i) => routeLengthKm([points[i], p]));
  const total = legs.reduce((a, b) => a + b, 0);
  return total > WALK_DAY_MAX_KM || legs.some((km) => km > WALK_LEG_MAX_KM) ? 'car' : 'foot';
};

const coordsParam = (points: LatLng[]) =>
  points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(';');

const routeCache = new Map<string, Promise<StreetRoute>>();

/** Publiczny serwis bywa chwilowo przeciążony (429/5xx, zerwane połączenie) – ponawiamy raz po krótkiej przerwie. */
const fetchWithRetry = async (url: string): Promise<Response> => {
  try {
    const res = await fetch(url);
    if (res.ok || res.status === 400) return res; // 400 = błędne dane (np. punkt na morzu) – ponowienie nic nie da
  } catch {
    /* spróbujemy jeszcze raz */
  }
  await new Promise((r) => setTimeout(r, 1200));
  return fetch(url);
};

/** Trasa przez punkty w podanej kolejności – po drogach. */
export function fetchStreetRoute(points: LatLng[], profile: RouteProfile = chooseProfile(points)): Promise<StreetRoute> {
  if (points.length < 2) return Promise.reject(new Error('Za mało punktów na trasę'));
  if (points.length > MAX_POINTS) return Promise.reject(new Error('Za dużo punktów na trasę'));
  const key = `${profile}|${coordsParam(points)}`;
  const cached = routeCache.get(key);
  if (cached) return cached;

  const url = `${BASE}/${SERVICE[profile]}/route/v1/${profile === 'foot' ? 'foot' : 'driving'}/${coordsParam(points)}?overview=full&geometries=geojson`;
  const promise = fetchWithRetry(url)
    .then(async (res) => {
      if (!res.ok) throw new Error(`Routing HTTP ${res.status}`);
      const data = (await res.json()) as {
        code?: string;
        routes?: { distance: number; duration: number; legs?: { distance: number; duration: number }[]; geometry: { coordinates: [number, number][] } }[];
      };
      const route = data.routes?.[0];
      if (data.code !== 'Ok' || !route) throw new Error(`Routing: ${data.code ?? 'brak trasy'}`);
      return {
        path: route.geometry.coordinates.map(([lng, lat]) => [lat, lng] as [number, number]),
        distanceM: route.distance,
        durationS: route.duration,
        profile,
        legs: (route.legs ?? []).map((leg) => ({ distanceM: leg.distance, durationS: leg.duration })),
      };
    });
  // Błąd nie zostaje w pamięci – kolejna próba może się udać
  promise.catch(() => routeCache.delete(key));
  routeCache.set(key, promise);
  return promise;
}

/**
 * Optymalna kolejność odwiedzin (OSRM trip): start w pierwszym punkcie, koniec w dowolnym, bez powrotu.
 * Zwraca indeksy punktów wejściowych w nowej kolejności, np. [0, 3, 1, 2].
 */
export async function fetchOptimalOrder(points: LatLng[], profile: RouteProfile = chooseProfile(points)): Promise<number[]> {
  if (points.length < 3) return points.map((_, i) => i);
  if (points.length > MAX_POINTS) throw new Error('Za dużo punktów do optymalizacji');
  const url = `${BASE}/${SERVICE[profile]}/trip/v1/${profile === 'foot' ? 'foot' : 'driving'}/${coordsParam(points)}?source=first&roundtrip=false&overview=false`;
  const res = await fetchWithRetry(url);
  if (!res.ok) throw new Error(`Routing HTTP ${res.status}`);
  const data = (await res.json()) as { code?: string; waypoints?: { waypoint_index: number }[] };
  if (data.code !== 'Ok' || !data.waypoints || data.waypoints.length !== points.length) {
    throw new Error(`Optymalizacja: ${data.code ?? 'brak wyniku'}`);
  }
  // waypoints[i].waypoint_index = pozycja i-tego punktu wejściowego w trasie → odwracamy na kolejność
  const order = new Array<number>(points.length);
  data.waypoints.forEach((w, inputIndex) => { order[w.waypoint_index] = inputIndex; });
  return order;
}

/** „41 min” / „1 h 25 min”. */
export const formatDuration = (seconds: number): string => {
  const minutes = Math.max(1, Math.round(seconds / 60));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
};

export const PROFILE_LABEL: Record<RouteProfile, string> = { foot: 'pieszo', car: 'autem' };

/**
 * Porównanie długości trasy przed i po zmianie kolejności – po drogach (ten sam środek transportu),
 * a gdy serwis tras nie odpowiada – w linii prostej.
 */
export async function compareRoutes(before: LatLng[], after: LatLng[]): Promise<{ beforeKm: number; afterKm: number; viaStreets: boolean }> {
  const profile = chooseProfile(before);
  try {
    const [a, b] = await Promise.all([fetchStreetRoute(before, profile), fetchStreetRoute(after, profile)]);
    return { beforeKm: a.distanceM / 1000, afterKm: b.distanceM / 1000, viaStreets: true };
  } catch {
    return { beforeKm: routeLengthKm(before), afterKm: routeLengthKm(after), viaStreets: false };
  }
}
