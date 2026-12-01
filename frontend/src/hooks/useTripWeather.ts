import { useEffect, useState } from 'react';
import { fetchTripWeather, type TripWeather } from '../lib/weather';

export interface TripWeatherState {
  weather: TripWeather | null;
  isLoading: boolean;
  error: string;
}

const EMPTY: TripWeatherState = { weather: null, isLoading: false, error: '' };

/**
 * Pogoda dla zakresu dat podróży w podanym punkcie (Open-Meteo).
 * Brak współrzędnych lub dat → brak danych, bez zapytania.
 */
export function useTripWeather(lat: number | null, lng: number | null, startDate: string | null, endDate: string | null): TripWeatherState {
  const key = lat != null && lng != null && startDate && endDate ? `${lat.toFixed(3)},${lng.toFixed(3)},${startDate},${endDate}` : '';
  // Wynik zapamiętujemy razem z kluczem – po zmianie parametrów stary wynik przestaje obowiązywać
  // bez synchronicznego setState w efekcie.
  const [result, setResult] = useState<{ key: string; weather: TripWeather | null; error: string } | null>(null);

  useEffect(() => {
    if (!key || lat == null || lng == null || !startDate || !endDate) return;
    let cancelled = false;
    fetchTripWeather(lat, lng, startDate, endDate)
      .then((weather) => {
        if (!cancelled) setResult({ key, weather, error: '' });
      })
      .catch(() => {
        if (!cancelled) setResult({ key, weather: null, error: 'Nie udało się pobrać pogody.' });
      });
    return () => {
      cancelled = true;
    };
  }, [key, lat, lng, startDate, endDate]);

  if (!key) return EMPTY;
  if (!result || result.key !== key) return { weather: null, isLoading: true, error: '' };
  return { weather: result.weather, isLoading: false, error: result.error };
}
