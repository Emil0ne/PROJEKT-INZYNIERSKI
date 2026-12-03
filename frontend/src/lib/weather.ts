/**
 * Pogoda dla dni podróży z Open-Meteo (darmowe, bez klucza; dane na licencji CC BY 4.0).
 *
 *  - forecast  → prognoza (api.open-meteo.com), gdy cały wyjazd mieści się w oknie prognozy (~16 dni),
 *  - historical → dane archiwalne dla tych samych dat, gdy wyjazd już się odbył,
 *  - typical   → „typowa pogoda”: dane archiwalne z tych samych dni rok (lub kilka lat) wcześniej,
 *                gdy wyjazd jest poza oknem prognozy.
 * Funkcje rzucają wyjątek przy błędzie sieci – obsługa leży po stronie wywołującego.
 */

export type WeatherSource = 'forecast' | 'historical' | 'typical';

export type WeatherKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

export interface DayWeather {
  /** Data dnia podróży w formacie 'YYYY-MM-DD' (nie data danych źródłowych). */
  date: string;
  kind: WeatherKind;
  label: string;
  tempMax: number;
  tempMin: number;
  /** Suma opadów w mm. */
  precipitationMm: number;
}

export interface TripWeather {
  source: WeatherSource;
  /** Pogoda po dacie dnia podróży. */
  byDate: Record<string, DayWeather>;
  /** Strefa czasowa miejsca (IANA, np. 'Asia/Tokyo') – Open-Meteo zwraca ją przy `timezone=auto`. */
  timezone?: string;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** Ile dni do przodu sięga prognoza Open-Meteo (dziś + 15 = limit 16 dni). */
export const FORECAST_DAYS_AHEAD = 15;
/**
 * Ile dni wstecz może zaczynać się wyjazd, żeby nadal brać dane z API prognozy
 * (trwający wyjazd: miniona część to dane z modelu, reszta to prognoza). API dopuszcza ok. 90 dni.
 */
const FORECAST_DAYS_BACK = 30;
/** Archiwum Open-Meteo ma kilka dni opóźnienia – starsze daty są już kompletne. */
const ARCHIVE_DELAY_DAYS = 7;

/** Opis pogody wg kodów WMO zwracanych przez Open-Meteo. */
export const describeWeatherCode = (code: number): { kind: WeatherKind; label: string } => {
  if (code === 0) return { kind: 'clear', label: 'Słonecznie' };
  if (code <= 2) return { kind: 'partly', label: 'Częściowe zachmurzenie' };
  if (code === 3) return { kind: 'cloudy', label: 'Pochmurno' };
  if (code === 45 || code === 48) return { kind: 'fog', label: 'Mgła' };
  if (code >= 51 && code <= 57) return { kind: 'drizzle', label: 'Mżawka' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { kind: 'rain', label: 'Deszcz' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { kind: 'snow', label: 'Śnieg' };
  if (code >= 95) return { kind: 'storm', label: 'Burza' };
  return { kind: 'cloudy', label: 'Pochmurno' };
};

export const WEATHER_SOURCE_LABELS: Record<WeatherSource, string> = {
  forecast: 'Prognoza pogody',
  historical: 'Pogoda w tych dniach (dane archiwalne)',
  typical: 'Typowa pogoda (te same dni w poprzednim roku)',
};

const parseIsoDate = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const toIsoDate = (date: Date): string => date.toISOString().split('T')[0];

const todayUtc = (): Date => {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
};

const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * MS_PER_DAY);

const shiftYears = (date: Date, years: number): Date => {
  const shifted = new Date(date);
  shifted.setUTCFullYear(shifted.getUTCFullYear() - years);
  return shifted;
};

export interface WeatherRequest {
  url: string;
  source: WeatherSource;
  /** Daty dni podróży w kolejności – odpowiedź mapujemy po indeksie. */
  tripDates: string[];
}

/** Buduje zapytanie do Open-Meteo dla zakresu dat podróży (null, gdy daty są niepoprawne). */
export const buildWeatherRequest = (lat: number, lng: number, startDate: string, endDate: string): WeatherRequest | null => {
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return null;

  const tripDates: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) tripDates.push(toIsoDate(d));

  const daily = 'daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum';
  const coords = `latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}`;
  const today = todayUtc();

  if (start >= addDays(today, -FORECAST_DAYS_BACK) && end >= today && end <= addDays(today, FORECAST_DAYS_AHEAD)) {
    return {
      source: 'forecast',
      tripDates,
      url: `https://api.open-meteo.com/v1/forecast?${coords}&${daily}&timezone=auto&start_date=${startDate}&end_date=${endDate}`,
    };
  }

  // Archiwum: te same daty (wyjazd w przeszłości) albo przesunięte o pełne lata wstecz.
  const archiveLimit = addDays(today, -ARCHIVE_DELAY_DAYS);
  let years = 0;
  while (shiftYears(end, years) > archiveLimit) years++;
  const from = toIsoDate(shiftYears(start, years));
  const to = toIsoDate(addDays(shiftYears(start, years), tripDates.length - 1));

  return {
    source: years === 0 ? 'historical' : 'typical',
    tripDates,
    url: `https://archive-api.open-meteo.com/v1/archive?${coords}&${daily}&timezone=auto&start_date=${from}&end_date=${to}`,
  };
};

interface OpenMeteoDaily {
  timezone?: string;
  daily?: {
    time?: string[];
    weather_code?: (number | null)[];
    temperature_2m_max?: (number | null)[];
    temperature_2m_min?: (number | null)[];
    precipitation_sum?: (number | null)[];
  };
}

/** Mapuje odpowiedź Open-Meteo na pogodę dni podróży (dni bez danych są pomijane). */
export const parseWeatherResponse = (data: OpenMeteoDaily, request: WeatherRequest): TripWeather => {
  const d = data.daily ?? {};
  const byDate: Record<string, DayWeather> = {};
  request.tripDates.forEach((date, i) => {
    const code = d.weather_code?.[i];
    const tempMax = d.temperature_2m_max?.[i];
    const tempMin = d.temperature_2m_min?.[i];
    if (code == null || tempMax == null || tempMin == null) return;
    byDate[date] = {
      date,
      ...describeWeatherCode(code),
      tempMax: Math.round(tempMax),
      tempMin: Math.round(tempMin),
      precipitationMm: Math.round((d.precipitation_sum?.[i] ?? 0) * 10) / 10,
    };
  });
  return { source: request.source, byDate, timezone: data.timezone };
};

const cache = new Map<string, Promise<TripWeather>>();

/** Pobiera pogodę dla dni podróży (wyniki cache'owane po adresie zapytania). */
export function fetchTripWeather(lat: number, lng: number, startDate: string, endDate: string): Promise<TripWeather> {
  const request = buildWeatherRequest(lat, lng, startDate, endDate);
  if (!request) return Promise.reject(new Error('Nieprawidłowy zakres dat podróży.'));

  const cached = cache.get(request.url);
  if (cached) return cached;

  const promise = fetch(request.url)
    .then((res) => {
      if (!res.ok) throw new Error(`Weather HTTP ${res.status}`);
      return res.json() as Promise<OpenMeteoDaily>;
    })
    .then((data) => parseWeatherResponse(data, request));
  // Błąd nie zostaje w cache – kolejna próba pobierze dane ponownie.
  promise.catch(() => cache.delete(request.url));
  cache.set(request.url, promise);
  return promise;
}
