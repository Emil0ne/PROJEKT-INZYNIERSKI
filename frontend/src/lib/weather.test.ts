import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildWeatherRequest, describeWeatherCode, fetchTripWeather, parseWeatherResponse, type WeatherRequest } from './weather';

/** Dzisiejsza data w testach: 17 grudnia 2026 (południe, żeby strefa czasowa nie zmieniała dnia). */
const TODAY = new Date(2026, 11, 17, 12, 0, 0);

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const param = (url: string, name: string) => new URL(url).searchParams.get(name);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(TODAY);
});

describe('describeWeatherCode', () => {
  it.each([
    [0, 'clear', 'Słonecznie'],
    [2, 'partly', 'Częściowe zachmurzenie'],
    [3, 'cloudy', 'Pochmurno'],
    [45, 'fog', 'Mgła'],
    [53, 'drizzle', 'Mżawka'],
    [63, 'rain', 'Deszcz'],
    [81, 'rain', 'Deszcz'],
    [73, 'snow', 'Śnieg'],
    [86, 'snow', 'Śnieg'],
    [95, 'storm', 'Burza'],
  ])('kod WMO %i → %s', (code, kind, label) => {
    expect(describeWeatherCode(code)).toEqual({ kind, label });
  });

  it('nieznany kod traktuje jako zachmurzenie', () => {
    expect(describeWeatherCode(30)).toEqual({ kind: 'cloudy', label: 'Pochmurno' });
  });
});

describe('buildWeatherRequest – wybór źródła danych', () => {
  it('wyjazd w oknie prognozy (16 dni) → prognoza dla dat podróży', () => {
    const request = buildWeatherRequest(41.3874, 2.1686, '2026-12-19', '2026-12-22')!;
    expect(request.source).toBe('forecast');
    expect(request.url).toContain('https://api.open-meteo.com/v1/forecast?');
    expect(param(request.url, 'start_date')).toBe('2026-12-19');
    expect(param(request.url, 'end_date')).toBe('2026-12-22');
    expect(param(request.url, 'latitude')).toBe('41.3874');
    expect(param(request.url, 'timezone')).toBe('auto');
    expect(request.tripDates).toEqual(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']);
  });

  it('trwający wyjazd (część dni minęła) → nadal prognoza', () => {
    expect(buildWeatherRequest(41.38, 2.17, '2026-12-12', '2026-12-20')!.source).toBe('forecast');
  });

  it('ostatni dzień prognozy (dziś + 15) mieści się w oknie, kolejny już nie', () => {
    expect(buildWeatherRequest(41.38, 2.17, '2026-12-30', '2027-01-01')!.source).toBe('forecast');
    expect(buildWeatherRequest(41.38, 2.17, '2026-12-30', '2027-01-02')!.source).toBe('typical');
  });

  it('wyjazd odległy → typowa pogoda: te same dni rok wcześniej z archiwum', () => {
    const request = buildWeatherRequest(41.38, 2.17, '2027-02-10', '2027-02-14')!;
    expect(request.source).toBe('typical');
    expect(request.url).toContain('https://archive-api.open-meteo.com/v1/archive?');
    expect(param(request.url, 'start_date')).toBe('2026-02-10');
    expect(param(request.url, 'end_date')).toBe('2026-02-14');
    // dni podróży zostają z prawdziwymi datami – mapowane po kolejności
    expect(request.tripDates[0]).toBe('2027-02-10');
  });

  it('wyjazd zakończony → dane archiwalne z tych samych dat', () => {
    const request = buildWeatherRequest(37.6, 14.0, '2026-05-25', '2026-05-29')!;
    expect(request.source).toBe('historical');
    expect(param(request.url, 'start_date')).toBe('2026-05-25');
    expect(param(request.url, 'end_date')).toBe('2026-05-29');
  });

  it('wyjazd zakończony niedawno (archiwum jeszcze niekompletne) → rok wcześniej', () => {
    const request = buildWeatherRequest(41.38, 2.17, '2026-11-01', '2026-12-14')!;
    expect(request.source).toBe('typical');
    expect(param(request.url, 'start_date')).toBe('2025-11-01');
  });

  it('niepoprawne albo odwrócone daty → null', () => {
    expect(buildWeatherRequest(41.38, 2.17, 'nie-data', '2026-12-20')).toBeNull();
    expect(buildWeatherRequest(41.38, 2.17, '2026-12-22', '2026-12-19')).toBeNull();
  });
});

describe('parseWeatherResponse', () => {
  const request: WeatherRequest = { url: 'x', source: 'forecast', tripDates: ['2026-12-19', '2026-12-20', '2026-12-21'] };

  it('mapuje dni po kolejności, zaokrągla temperatury i opady', () => {
    const weather = parseWeatherResponse(
      {
        timezone: 'Europe/Madrid',
        daily: { weather_code: [0, 63, 3], temperature_2m_max: [15.6, 12.2, 13], temperature_2m_min: [7.4, 9.5, 8], precipitation_sum: [0, 4.27, null] },
      },
      request,
    );
    expect(weather.source).toBe('forecast');
    expect(weather.timezone).toBe('Europe/Madrid');
    expect(weather.byDate['2026-12-19']).toEqual({ date: '2026-12-19', kind: 'clear', label: 'Słonecznie', tempMax: 16, tempMin: 7, precipitationMm: 0 });
    expect(weather.byDate['2026-12-20']).toMatchObject({ kind: 'rain', tempMax: 12, tempMin: 10, precipitationMm: 4.3 });
    expect(weather.byDate['2026-12-21'].precipitationMm).toBe(0);
  });

  it('pomija dni bez danych zamiast pokazywać puste wartości', () => {
    const weather = parseWeatherResponse(
      { daily: { weather_code: [0, null, 3], temperature_2m_max: [15, 12, null], temperature_2m_min: [7, 9, 8] } },
      request,
    );
    expect(Object.keys(weather.byDate)).toEqual(['2026-12-19']);
  });

  it('pusta odpowiedź → brak pogody, bez błędu', () => {
    expect(parseWeatherResponse({}, request).byDate).toEqual({});
  });
});

describe('fetchTripWeather', () => {
  const RESPONSE = { daily: { weather_code: [0], temperature_2m_max: [15], temperature_2m_min: [7], precipitation_sum: [0] } };

  it('pobiera i zwraca pogodę dni podróży', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(RESPONSE)));
    const weather = await fetchTripWeather(50.06, 19.94, '2026-12-19', '2026-12-19');
    expect(weather.byDate['2026-12-19']).toMatchObject({ kind: 'clear', tempMax: 15 });
  });

  it('to samo zapytanie wysyła tylko raz (pamięć wyników)', async () => {
    const fetchMock = vi.fn(async () => json(RESPONSE));
    vi.stubGlobal('fetch', fetchMock);
    await fetchTripWeather(50.07, 19.95, '2026-12-20', '2026-12-20');
    await fetchTripWeather(50.07, 19.95, '2026-12-20', '2026-12-20');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('błędu nie zapamiętuje – kolejna próba pyta serwis ponownie', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(RESPONSE));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchTripWeather(50.08, 19.96, '2026-12-21', '2026-12-21')).rejects.toThrow('Weather HTTP 503');
    await expect(fetchTripWeather(50.08, 19.96, '2026-12-21', '2026-12-21')).resolves.toMatchObject({ source: 'forecast' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('niepoprawny zakres dat odrzuca bez zapytania do sieci', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchTripWeather(50, 19, '2026-12-22', '2026-12-19')).rejects.toThrow('Nieprawidłowy zakres dat');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
