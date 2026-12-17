/** Orientacyjny koszt na miejscu w lokalnej walucie, np. espresso przy barze 1,2–1,5 EUR. */
export interface AverageCost {
  label: string;
  min: number;
  max: number;
  /** Kod waluty ISO 4217. */
  currency: string;
}

/**
 * Skąd pochodzą informacje lokalne:
 * - `ai`      – wygenerowane przez model językowy (backend),
 * - `demo`    – ręcznie przygotowane dane przykładowe,
 * - `generic` – ogólne wskazówki (kraj nieznany lub bez danych).
 */
export type LocalInfoSource = 'ai' | 'demo' | 'generic';

/**
 * Informacje lokalne o celu podróży (kultura, prawo, koszty).
 * Kształt zgodny z planowaną kolumną `trip_plans.local_info` (jsonb) i odpowiedzią backendu –
 * do czasu jej dodania dane pochodzą z mocka.
 */
export interface LocalInfo {
  source: LocalInfoSource;
  culture: string[];
  law: string[];
  averageCosts: AverageCost[];
  /** Opis kosztów wolnym tekstem (z AI) – gdy model nie podał cen w postaci listy. */
  costsNote?: string;
}

/** Propozycja rzeczy do spakowania wraz z uzasadnieniem (pogoda, kraj, zainteresowania…). */
export interface PackingSuggestion {
  text: string;
  reason: string;
}

export interface CountryCurrency {
  /** Kod waluty ISO 4217, np. 'JPY'. */
  code: string;
  /** Nazwa po polsku, np. 'jen japoński'. */
  name: string;
}

/**
 * Podstawowe fakty o kraju – kontrakt `GET /api/countries/{kod}` (backend pobiera je z REST Countries
 * z kluczem trzymanym na serwerze). Bez backendu frontend wylicza je lokalnie (Intl + tabela).
 */
export interface CountryFacts {
  /** Kod kraju ISO 3166-1 alfa-2, np. 'JP'. */
  code: string;
  name: string;
  flagUrl: string;
  capital?: string;
  languages: string[];
  currencies: CountryCurrency[];
  drivingSide?: 'left' | 'right';
  /** Strefy czasowe w formacie 'UTC+09:00'. */
  timezones?: string[];
}
