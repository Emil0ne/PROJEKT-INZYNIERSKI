/**
 * Informacje lokalne (kultura, przepisy, ceny) i sugestie listy rzeczy do spakowania.
 *
 * Kolejność źródeł informacji lokalnych:
 *  1. treść z AI – pole `localInfo` z odpowiedzi `/api/trips/generate`, zapamiętana przy podróży
 *     (zob. `tripAiInfo.ts`),
 *  2. dane demo dla kilku krajów,
 *  3. ogólne wskazówki.
 * Sygnatury są asynchroniczne, żeby podmiana na wywołanie API nie zmieniała komponentów.
 */
import type { TripWeather } from '../lib/weather';
import { findCountryDemoInfo } from '../mocks/localInfo';
import type { LocalInfo, PackingSuggestion } from '../types/localInfo';
import { getTripAiInfo } from './tripAiInfo';

const GENERIC_LOCAL_INFO: LocalInfo = {
  source: 'generic',
  culture: ['Sprawdź lokalne zwyczaje dotyczące napiwków oraz ubioru w miejscach kultu.'],
  law: ['Wymagania wjazdowe, ostrzeżenia i dane ambasady sprawdzisz w serwisie gov.pl/dyplomacja.'],
  averageCosts: [],
};

/**
 * Informacje lokalne o kraju celu podróży. Gdy podano `tripId` i plan tej podróży wygenerowało AI,
 * pierwszeństwo ma treść od modelu; brakujące w niej części uzupełniają dane demo / ogólne.
 */
export async function getLocalInfo(countryCode: string | null, destination: string, tripId?: string): Promise<LocalInfo> {
  const demo = findCountryDemoInfo(countryCode, destination);
  const fallback: LocalInfo = demo
    ? { source: 'demo', culture: demo.culture, law: demo.law, averageCosts: demo.averageCosts }
    : GENERIC_LOCAL_INFO;

  const ai = tripId ? getTripAiInfo(tripId)?.localInfo : null;
  if (!ai) return fallback;
  return {
    source: 'ai',
    culture: ai.culture.length > 0 ? ai.culture : fallback.culture,
    law: ai.law.length > 0 ? ai.law : fallback.law,
    // Ceny w postaci listy model podaje tekstem – listę z danych demo pokazujemy tylko, gdy tekstu brak
    averageCosts: ai.costsNote ? [] : fallback.averageCosts,
    costsNote: ai.costsNote || undefined,
  };
}

export interface SuggestPackingParams {
  destination: string;
  countryCode: string | null;
  daysCount: number;
  weather: TripWeather | null;
  /** Identyfikatory zainteresowań z kreatora (monuments, food, nature, museums, nightlife). */
  interests?: string[];
  companion?: string;
}

const pluralDays = (n: number) => (n === 1 ? 'dzień' : 'dni');

/** Propozycje rzeczy do spakowania z uzasadnieniem – na podstawie pogody, kraju i preferencji. */
export async function suggestPackingItems(params: SuggestPackingParams): Promise<PackingSuggestion[]> {
  const { destination, countryCode, daysCount, weather, interests = [], companion = '' } = params;
  const out: PackingSuggestion[] = [];
  const add = (text: string, reason: string) => {
    if (!out.some((s) => s.text.toLowerCase() === text.toLowerCase())) out.push({ text, reason });
  };

  const days = Math.max(1, daysCount);
  add(`Ubrania na ${days} ${pluralDays(days)}`, 'długość wyjazdu');

  const country = findCountryDemoInfo(countryCode, destination);
  if (!country?.packing.some((p) => /paszport/i.test(p.text))) add('Dowód osobisty lub paszport', 'dokument tożsamości');

  const forecast = weather ? Object.values(weather.byDate) : [];
  if (forecast.length > 0) {
    const minTemp = Math.min(...forecast.map((d) => d.tempMin));
    const maxTemp = Math.max(...forecast.map((d) => d.tempMax));
    const rainyDays = forecast.filter((d) => ['drizzle', 'rain', 'storm'].includes(d.kind) || d.precipitationMm >= 1).length;
    const snowyDays = forecast.filter((d) => d.kind === 'snow').length;
    const basis = weather?.source === 'forecast' ? 'prognoza' : weather?.source === 'historical' ? 'pogoda w tych dniach' : 'typowa pogoda';

    if (minTemp <= 5) {
      add('Ciepła kurtka', `${basis}: nawet ${minTemp}°C`);
      add('Czapka i rękawiczki', `${basis}: nawet ${minTemp}°C`);
    } else if (minTemp <= 12) {
      add('Kurtka lub ciepła bluza', `${basis}: chłodne wieczory (${minTemp}°C)`);
    }
    if (maxTemp >= 25) {
      add('Krem z filtrem SPF 30+', `${basis}: do ${maxTemp}°C`);
      add('Okulary przeciwsłoneczne', `${basis}: do ${maxTemp}°C`);
      add('Nakrycie głowy', `${basis}: do ${maxTemp}°C`);
    }
    if (rainyDays > 0) add('Parasol lub kurtka przeciwdeszczowa', `${basis}: opady w ${rainyDays} ${pluralDays(rainyDays)}`);
    if (snowyDays > 0) add('Nieprzemakalne buty', `${basis}: śnieg w ${snowyDays} ${pluralDays(snowyDays)}`);
  } else {
    add('Ubrania na warstwy', 'brak danych o pogodzie');
  }

  country?.packing.forEach((p) => add(p.text, p.reason));

  if (interests.some((i) => ['nature', 'monuments', 'museums'].includes(i))) {
    add('Wygodne buty do chodzenia', 'dużo zwiedzania na piechotę');
  }
  if (interests.includes('nature')) add('Butelka na wodę', 'wycieczki na łonie natury');
  if (interests.includes('nightlife')) add('Strój na wieczorne wyjścia', 'w planie nocne życie');

  if (/rodzin|dzieci|dziecko/i.test(companion)) {
    add('Przekąski i zajęcia dla dzieci', 'podróż z dziećmi');
    add('Apteczka z lekami dla dzieci', 'podróż z dziećmi');
  }

  return out;
}
