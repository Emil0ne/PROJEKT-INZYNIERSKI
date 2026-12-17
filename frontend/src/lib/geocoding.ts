import type { GeocodedPlace, PlaceKind } from '../types/place';

/**
 * Wspólny serwis geokodowania:
 *  - Open-Meteo  → miasta, regiony, państwa (searchCities),
 *  - Nominatim   → adresy, lotniska, miejsca, reverse geocoding.
 * Funkcje rzucają wyjątek przy błędzie sieci – obsługa leży po stronie wywołującego.
 */

// ---------- helpery współdzielone ----------

const fetchJson = async <T>(url: string, signal?: AbortSignal): Promise<T> => {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Geocoding HTTP ${res.status}`);
  return res.json() as Promise<T>;
};

const uniqueStrings = (v: string, i: number, arr: string[]) => arr.indexOf(v) === i;

const dedupeByDisplayName = (places: GeocodedPlace[]) =>
  places.filter((item, i, arr) => i === arr.findIndex((t) => t.displayName === item.displayName));

/** Zoom mapy dla rodzaju miejsca (kraj → daleko, miasto → blisko). */
export const zoomForKind = (kind: PlaceKind | string | null): number =>
  kind === 'country' ? 5 : kind === 'region' ? 8 : 11;

/** Połowa boku obszaru (w stopniach) preferowanego przy wyszukiwaniu, zależnie od zoomu. */
export const biasDeltaForZoom = (zoom: number): number => (zoom >= 10 ? 0.4 : zoom >= 7 ? 2 : 10);

// ---------- Open-Meteo (miasta) ----------

interface OpenMeteoResult {
  id: number;
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  feature_code?: string;
}

const fromOpenMeteo = (r: OpenMeteoResult, includeAdmin1: boolean): GeocodedPlace => {
  const code = r.feature_code || '';
  const kind: PlaceKind = code.startsWith('PCL') ? 'country' : code === 'ADM1' ? 'region' : 'city';
  const parts = includeAdmin1 && kind !== 'country' ? [r.name, r.admin1, r.country] : [r.name, r.country];
  const displayName =
    includeAdmin1 && kind === 'country'
      ? r.name
      : parts.filter((v): v is string => Boolean(v)).filter(uniqueStrings).join(', ');
  return { id: String(r.id), name: r.name, displayName, lat: r.latitude, lng: r.longitude, kind };
};

export interface SearchCitiesOptions {
  /** Maks. liczba zwracanych wyników. */
  limit?: number;
  /**
   * true  → tryb „cel podróży”: tylko miejscowości/państwa/regiony, nazwa z regionem (admin1),
   *         kraje na górze listy.
   * false → tryb „odwiedzone miejsca”: nazwa + kraj, bez filtrowania.
   */
  destinationMode?: boolean;
}

/** Wyszukuje miasta/regiony/państwa (Open-Meteo, od 3 znaków, wyniki po polsku). */
export async function searchCities(query: string, options: SearchCitiesOptions = {}): Promise<GeocodedPlace[]> {
  const { limit = 6, destinationMode = false } = options;
  const count = destinationMode ? 15 : limit;
  const data = await fetchJson<{ results?: OpenMeteoResult[] }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=${count}&language=pl&format=json`,
  );
  let results = data?.results ?? [];

  if (destinationMode) {
    results = results.filter((r) => {
      const code = r.feature_code || '';
      return !code || code.startsWith('PPL') || code.startsWith('PCL') || code === 'ADM1';
    });
  }

  const unique = dedupeByDisplayName(results.map((r) => fromOpenMeteo(r, destinationMode)));
  if (destinationMode) {
    unique.sort((a, b) => (a.kind === 'country' ? 0 : 1) - (b.kind === 'country' ? 0 : 1));
  }
  return unique.slice(0, limit);
}

// ---------- Nominatim (adresy, lotniska, reverse) ----------

interface NominatimSearchResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  addresstype?: string;
  class?: string;
  type?: string;
  /** Nazwa w różnych językach (przy `namedetails=1`), np. { name: '阪急西院駅', 'name:en': 'Hankyu Saiin Station' }. */
  namedetails?: Record<string, string> | null;
}

interface NominatimReverseResult {
  name?: string;
  display_name?: string;
  namedetails?: Record<string, string> | null;
  address?: {
    road?: string;
    pedestrian?: string;
    square?: string;
    footway?: string;
    house_number?: string;
    neighbourhood?: string;
    suburb?: string;
    city?: string;
    town?: string;
    village?: string;
    country_code?: string;
  };
}

/**
 * Nazwa czytelna dla polskiego użytkownika: polska → angielska → transliteracja łacińska → oryginalna.
 * Nominatim z `accept-language=pl` i tak zwraca nazwę lokalną, gdy brak polskiej (np. 阪急西院駅) –
 * dlatego prosimy o wszystkie warianty (namedetails) i wybieramy sami.
 */
const readableName = (details: Record<string, string> | null | undefined): string | null => {
  if (!details) return null;
  for (const key of ['name:pl', 'name:en', 'name:latin', 'int_name', 'name']) {
    const value = details[key]?.trim();
    if (value) return value;
  }
  // np. 'name:ja-Latn', 'name:zh-Latn-pinyin'
  const latn = Object.entries(details).find(([k, v]) => /^name:[a-z]{2,3}-Latn/.test(k) && v.trim());
  return latn ? latn[1].trim() : null;
};

const NOMINATIM = 'https://nominatim.openstreetmap.org';

const fromNominatim = (r: NominatimSearchResult): GeocodedPlace => {
  const parts = (r.display_name || '').split(',').map((x) => x.trim());
  const name = readableName(r.namedetails) ?? parts[0] ?? 'Miejsce';
  // Pierwszy człon adresu (nazwa obiektu) zastępujemy czytelną nazwą; reszta adresu bez zmian
  const displayName = parts.length > 0 && parts[0] ? [name, ...parts.slice(1)].join(', ') : name;
  return mapNominatim(r, name, displayName);
};

const mapNominatim = (r: NominatimSearchResult, name: string, displayName: string): GeocodedPlace => ({
  id: String(r.place_id),
  name,
  displayName,
  lat: parseFloat(r.lat),
  lng: parseFloat(r.lon),
  kind: r.addresstype === 'country' ? 'country' : 'other',
});

export interface SearchBias {
  lat: number;
  lng: number;
  /** Połowa boku obszaru preferowanego, w stopniach. */
  delta: number;
}

/** Wyszukuje miejsca/adresy (Nominatim), opcjonalnie z preferencją okolicy (viewbox). */
export async function searchPlaces(
  query: string,
  options: { limit?: number; bias?: SearchBias | null } = {},
): Promise<GeocodedPlace[]> {
  const { limit = 6, bias } = options;
  let url = `${NOMINATIM}/search?format=json&limit=${limit}&accept-language=pl&namedetails=1&q=${encodeURIComponent(query.trim())}`;
  if (bias) {
    const left = bias.lng - bias.delta;
    const right = bias.lng + bias.delta;
    const top = bias.lat + bias.delta;
    const bottom = bias.lat - bias.delta;
    url += `&viewbox=${left},${top},${right},${bottom}`;
  }
  const data = await fetchJson<NominatimSearchResult[] | null>(url);
  return (data || []).map(fromNominatim);
}

const isAirport = (r: NominatimSearchResult) => r.class === 'aeroway' && (r.type === 'aerodrome' || r.type === 'airport');

/**
 * Wyszukuje lotniska wyłącznie przez zewnętrzne API (Nominatim) – gotowe do przepięcia na endpoint backendu.
 * Dwa równoległe zapytania (z dopiskiem „airport” i „lotnisko”), żeby kody IATA oraz nazwy miast
 * zwracały lotniska; wyniki typu aeroway=aerodrome mają pierwszeństwo. Anulowanie przez `signal` rzuca AbortError.
 */
export async function searchAirports(query: string, limit = 5, signal?: AbortSignal): Promise<GeocodedPlace[]> {
  const q = query.trim();
  const url = (term: string) =>
    `${NOMINATIM}/search?format=json&q=${encodeURIComponent(term)}&limit=${limit}&accept-language=pl&namedetails=1`;

  const settled = await Promise.allSettled([
    fetchJson<NominatimSearchResult[] | null>(url(`${q} airport`), signal),
    fetchJson<NominatimSearchResult[] | null>(url(`${q} lotnisko`), signal),
  ]);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const fulfilled = settled.filter((s): s is PromiseFulfilledResult<NominatimSearchResult[] | null> => s.status === 'fulfilled');
  if (fulfilled.length === 0) throw new Error('Nie udało się wyszukać lotnisk.');

  const raw = fulfilled.flatMap(s => s.value ?? []);
  const uniqueRaw = raw.filter((r, idx) => idx === raw.findIndex(t => t.place_id === r.place_id));
  const airports = uniqueRaw.filter(isAirport);
  return dedupeByDisplayName((airports.length > 0 ? airports : uniqueRaw).map(fromNominatim)).slice(0, limit);
}

/** Zwraca pierwsze trafienie dla podanego adresu/nazwy albo null. */
export async function geocodeAddress(query: string): Promise<GeocodedPlace | null> {
  const results = await searchPlaces(query, { limit: 1 });
  return results[0] ?? null;
}

const countryCodeCache = new Map<string, Promise<string | null>>();

/**
 * Kod kraju (ISO 3166-1 alfa-2, np. 'JP') dla współrzędnych – działa dla dowolnego miejsca na świecie,
 * niezależnie od tego, jak użytkownik wpisał cel podróży. Null na morzu / przy braku danych.
 */
export function reverseCountryCode(lat: number, lng: number): Promise<string | null> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const cached = countryCodeCache.get(key);
  if (cached) return cached;
  const promise = fetchJson<NominatimReverseResult | null>(
    `${NOMINATIM}/reverse?format=json&lat=${lat}&lon=${lng}&zoom=3&addressdetails=1&accept-language=pl`,
  ).then((data) => data?.address?.country_code?.toUpperCase() ?? null);
  promise.catch(() => countryCodeCache.delete(key));
  countryCodeCache.set(key, promise);
  return promise;
}

/** Reverse geocoding: współrzędne → czytelna nazwa miejsca. */
export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const data = await fetchJson<NominatimReverseResult | null>(
    `${NOMINATIM}/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&namedetails=1&accept-language=pl`,
  );
  if (data && data.display_name) {
    // 1) nazwany obiekt (np. muzeum) – w czytelnej wersji językowej. Sam numer (np. „41” – numer stoiska
    //    w Sukiennicach z pola ref) to nie nazwa: wtedy lepszy jest adres.
    const named = readableName(data.namedetails) ?? data.name;
    if (named && !/^\d+[a-z]?$/i.test(named)) return named;
    // 2) adres: „Rynek Główny 11” zamiast samego „11”
    const a = data.address ?? {};
    const street = a.road || a.pedestrian || a.square || a.footway;
    if (street) return a.house_number ? `${street} ${a.house_number}` : street;
    // 3) okolica/miasto
    const area = a.neighbourhood || a.suburb || a.city || a.town || a.village;
    if (area) return area;
    return data.display_name.split(',')[0];
  }
  return 'Wybrane miejsce';
}
