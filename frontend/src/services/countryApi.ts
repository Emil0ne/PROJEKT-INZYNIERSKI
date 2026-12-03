/**
 * Fakty o kraju (nazwa, flaga, języki, waluta, ruch drogowy, strefy czasowe).
 *
 * Z backendem: `GET /api/countries/{kod}` – backend pobiera dane z REST Countries (v5) z kluczem
 * trzymanym na serwerze i cache'uje je per kraj. Bez backendu (lub przy błędzie) frontend wylicza
 * fakty lokalnie z Intl i tabel w `lib/countries.ts` – widok działa tak samo w obu trybach.
 */
import { buildCountryFactsLocally, flagUrl } from '../lib/countries';
import type { CountryFacts } from '../types/localInfo';
import { getJson, isApiEnabled } from './apiClient';

export type CountryFactsSource = 'backend' | 'local';

export interface CountryFactsResult {
  facts: CountryFacts;
  source: CountryFactsSource;
}

const strings = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];

/** Sprawdza i uzupełnia odpowiedź backendu brakującymi danymi z wersji lokalnej. */
const sanitize = (raw: Partial<CountryFacts>, code: string): CountryFacts => {
  const local = buildCountryFactsLocally(code);
  const currencies = Array.isArray(raw.currencies)
    ? raw.currencies.filter((c) => !!c && typeof c.code === 'string').map((c) => ({ code: c.code.toUpperCase(), name: c.name || c.code }))
    : [];
  return {
    code: local.code,
    name: typeof raw.name === 'string' && raw.name ? raw.name : local.name,
    flagUrl: typeof raw.flagUrl === 'string' && raw.flagUrl ? raw.flagUrl : flagUrl(code),
    capital: typeof raw.capital === 'string' ? raw.capital : undefined,
    languages: strings(raw.languages).length > 0 ? strings(raw.languages) : local.languages,
    currencies: currencies.length > 0 ? currencies : local.currencies,
    drivingSide: raw.drivingSide === 'left' || raw.drivingSide === 'right' ? raw.drivingSide : local.drivingSide,
    timezones: strings(raw.timezones),
  };
};

const cache = new Map<string, Promise<CountryFactsResult>>();

export function getCountryFacts(code: string): Promise<CountryFactsResult> {
  const upper = code.toUpperCase();
  const cached = cache.get(upper);
  if (cached) return cached;

  const local = (): CountryFactsResult => ({ facts: buildCountryFactsLocally(upper), source: 'local' });
  const promise = !isApiEnabled
    ? Promise.resolve(local())
    : getJson<Partial<CountryFacts>>(`/api/countries/${encodeURIComponent(upper)}`)
        .then((raw): CountryFactsResult => ({ facts: sanitize(raw, upper), source: 'backend' }))
        .catch((err: unknown) => {
          console.warn('[countryApi] Backend countries niedostępny – używam danych lokalnych:', err);
          return local();
        });
  cache.set(upper, promise);
  return promise;
}
