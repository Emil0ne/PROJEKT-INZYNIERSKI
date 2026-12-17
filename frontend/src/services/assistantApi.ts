/**
 * Warstwa serwisu Asystenta AI.
 *
 * Sygnatury i typy są kontraktem z backendem (.NET 8 + OpenAI Structured Outputs).
 * Gdy ustawiono `VITE_API_URL`, funkcje wołają backend; przy błędzie (lub bez zmiennej)
 * działa „inteligentny mock”: realistyczne opóźnienie + deterministyczne algorytmy na
 * prawdziwych współrzędnych. Aktualny tryb jest widoczny przez `useAiMode()`.
 */
import { DAY_COLORS, DEFAULT_TOTAL_BUDGET } from '../lib/constants';
import { countTripDays, generateTripDays } from '../lib/dates';
import { centroid, distanceKm, routeLengthKm, sortByNearestNeighbor, type LatLng } from '../lib/geo';
import { PROFILE_LABEL, chooseProfile, compareRoutes, fetchOptimalOrder } from '../lib/routing';
import { retimeAfterReorder } from '../lib/schedule';
import { geocodeAddress, searchPlaces } from '../lib/geocoding';
import { describePlanCheck, isValidCoordinate, maxDistanceForKind, medianCenter, validatePlanCoordinates, type PointLocator } from '../lib/planValidation';
import {
  CURATED_CITIES,
  INTEREST_IDS,
  INTEREST_LABELS,
  findCuratedCity,
  type Attraction,
  type InterestId,
} from '../mocks/attractions';
import type { ScheduleItem, Trip, TripDay } from '../types/trip';
import { isApiEnabled, postJson, setAiMode } from './apiClient';
import { parseAiLocalInfo, type AiLocalInfo } from './tripAiInfo';

export type TripPace = 'relaxed' | 'balanced' | 'intensive';

/** Środek transportu z kreatora (pole `transportMode` w TripRequestDto). */
export type TransportMode = 'plane' | 'train' | 'car' | 'bus' | 'any';

export const TRANSPORT_OPTIONS: { id: TransportMode; label: string }[] = [
  { id: 'plane', label: 'Samolot' },
  { id: 'train', label: 'Pociąg' },
  { id: 'car', label: 'Samochód' },
  { id: 'bus', label: 'Autobus' },
  { id: 'any', label: 'Bez preferencji' },
];

export interface GenerateTripPlanParams {
  /** Cel podróży; pusty/brak – AI dobiera optymalny kierunek (budżet, preferencje, transport). */
  destination?: string;
  /** Wskazówka dla wyboru kierunku, np. „ciepło, nad morzem” (tylko gdy brak `destination`). */
  destinationHint?: string;
  transportMode: TransportMode;
  /** Data w formacie 'YYYY-MM-DD'. */
  startDate: string;
  /** Data w formacie 'YYYY-MM-DD'. */
  endDate: string;
  /** Orientacyjny budżet na miejscu; gdy brak – `DEFAULT_TOTAL_BUDGET`. */
  budget?: number;
  /** Kod waluty ISO 4217. */
  currency: string;
  pace: TripPace;
  /** Identyfikatory zainteresowań (zob. `InterestId`); puste = wszystkie. */
  interests: string[];
  /** Z kim podróżuje użytkownik, np. „Rodzinnie”, „Ze znajomymi” lub własny opis. */
  companion?: string;
  /** Dodatkowe życzenia w wolnym tekście, np. „mniej chodzenia”, „bez porannego pośpiechu”. */
  notes?: string;
  /** Współrzędne celu – gdy brak, mock geokoduje `destination`. */
  lat?: number;
  lng?: number;
  /**
   * Rodzaj celu z wyszukiwarki ('city' | 'region' | 'country') – od niego zależy, jak daleko od celu
   * mogą leżeć punkty planu. Nie jest wysyłany do backendu.
   */
  destinationKind?: string | null;
}

/** Wynik generowania planu: harmonogram + cel (podany albo dobrany przez AI) + lista rzeczy. */
export interface GeneratedTripPlan {
  days: TripDay[];
  /** Nazwa celu, np. „Barcelona, Hiszpania”. */
  destination: string;
  lat: number;
  lng: number;
  /** Propozycja AI (pole `packingList` z odpowiedzi backendu); w trybie demo pusta. */
  packingList: string[];
  /** Krótki opis celu od AI (`destinationSummary`); w trybie demo pusty. */
  summary: string;
  /** Łączny koszt wyjazdu oszacowany przez AI (`totalEstimatedCost`); null, gdy brak. */
  estimatedCost: number | null;
  /** Informacje lokalne od AI (`localInfo`); null w trybie demo lub gdy model ich nie podał. */
  localInfo: AiLocalInfo | null;
  /** Uwagi po kontroli współrzędnych (poprawione / pominięte punkty) – do pokazania użytkownikowi. */
  warnings: string[];
}

export interface AskTripAssistantParams {
  trip: Trip;
  activeDayId: string;
  prompt: string;
}

export interface AskTripAssistantResult {
  message: string;
  suggestedItems?: ScheduleItem[];
  reorderedDayItems?: ScheduleItem[];
}

export const PACE_CONFIG: Record<TripPace, { itemsPerDay: number; spacingMin: number; startHour: number }> = {
  relaxed: { itemsPerDay: 2, spacingMin: 180, startHour: 10 },
  balanced: { itemsPerDay: 3, spacingMin: 150, startHour: 9.5 },
  intensive: { itemsPerDay: 5, spacingMin: 105, startHour: 9 },
};

// --- Pomocnicze ---

const wait = (min: number, max: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, min + Math.random() * (max - min)));

const simulateLatency = () => wait(800, 1200);

let idCounter = 0;
const newItemId = () => `ai-${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

const formatTime = (minutes: number): string => {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const parseTime = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return (Number.isFinite(h) ? h : 12) * 60 + (Number.isFinite(m) ? m : 0);
};

const toScheduleItem = (spot: Attraction, time: string): ScheduleItem => ({
  id: newItemId(),
  title: spot.title,
  time,
  type: 'activity',
  lat: spot.lat,
  lng: spot.lng,
  cost: spot.cost,
});

const GENERIC_TEMPLATES: Record<InterestId, { title: string; cost: number }[]> = {
  monuments: [
    { title: 'Stare Miasto – spacer', cost: 0 },
    { title: 'Główny kościół lub katedra', cost: 15 },
    { title: 'Zamek lub pałac', cost: 40 },
    { title: 'Główny plac miejski', cost: 0 },
  ],
  food: [
    { title: 'Lokalna restauracja – lunch', cost: 70 },
    { title: 'Targ lub hala targowa', cost: 40 },
    { title: 'Kawiarnia z widokiem', cost: 30 },
    { title: 'Kolacja w kuchni regionalnej', cost: 100 },
  ],
  nature: [
    { title: 'Park miejski', cost: 0 },
    { title: 'Ogród botaniczny', cost: 20 },
    { title: 'Nabrzeże – spacer', cost: 0 },
    { title: 'Punkt widokowy', cost: 0 },
  ],
  museums: [
    { title: 'Muzeum miejskie', cost: 30 },
    { title: 'Galeria sztuki', cost: 35 },
    { title: 'Muzeum historii regionu', cost: 25 },
    { title: 'Centrum nauki', cost: 40 },
  ],
  nightlife: [
    { title: 'Bary w centrum', cost: 70 },
    { title: 'Klub muzyczny', cost: 60 },
    { title: 'Dzielnica barowa', cost: 70 },
    { title: 'Taras z koktajlami', cost: 80 },
  ],
};

/** Punkty rozmieszczone spiralą wokół `center` (do ~4 km) dla miast bez ręcznej listy atrakcji. */
const generateGenericSpots = (
  center: LatLng,
  cityName: string,
  count: number,
  categories: InterestId[],
  startIndex = 0,
): Attraction[] => {
  const GOLDEN_ANGLE = 2.399963;
  const cats = categories.length > 0 ? categories : INTEREST_IDS;
  return Array.from({ length: count }).map((_, k) => {
    const idx = startIndex + k;
    const category = cats[idx % cats.length];
    const templates = GENERIC_TEMPLATES[category];
    const tpl = templates[Math.floor(idx / cats.length) % templates.length];
    const angle = idx * GOLDEN_ANGLE;
    const radiusKm = 0.6 + (idx % 6) * 0.65;
    return {
      title: `${tpl.title} – ${cityName}`,
      category,
      cost: tpl.cost,
      lat: center.lat + (radiusKm * Math.cos(angle)) / 111,
      lng: center.lng + (radiusKm * Math.sin(angle)) / (111 * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180))),
    };
  });
};

const toInterestIds = (raw: string[]): InterestId[] =>
  raw.filter((x): x is InterestId => (INTEREST_IDS as string[]).includes(x));

const shortCityName = (destination: string) => destination.split(',')[0].trim() || destination;

// --- generateTripPlan ---

/** Mock: generuje harmonogram dni z atrakcjami i współrzędnymi dla podanego celu. */
/** Profile miast z ręczną listą atrakcji – do wyboru kierunku przez mock („AI wybierze kierunek”). */
const DESTINATION_PROFILES: {
  city: string;
  name: string;
  interests: InterestId[];
  /** Orientacyjny minimalny budżet na dzień na miejscu (PLN). */
  minDailyBudget: number;
  transport: TransportMode[];
  warm: boolean;
  keywords: RegExp;
}[] = [
  { city: 'Barcelona', name: 'Barcelona, Hiszpania', interests: ['food', 'nightlife', 'nature', 'monuments'], minDailyBudget: 350, transport: ['plane', 'bus', 'car'], warm: true, keywords: /hiszpani|katalon|barcelon/i },
  { city: 'Palermo (Sycylia)', name: 'Palermo, Sycylia, Włochy', interests: ['food', 'nature', 'monuments'], minDailyBudget: 300, transport: ['plane'], warm: true, keywords: /włoch|wloch|sycyli|wysp/i },
  { city: 'Rzym', name: 'Rzym, Włochy', interests: ['monuments', 'food', 'museums'], minDailyBudget: 400, transport: ['plane', 'bus', 'car', 'train'], warm: true, keywords: /włoch|wloch|rzym|antyk/i },
  { city: 'Paryż', name: 'Paryż, Francja', interests: ['museums', 'monuments', 'food'], minDailyBudget: 500, transport: ['plane', 'train', 'bus', 'car'], warm: false, keywords: /franc|paryż|paryz/i },
  { city: 'Londyn', name: 'Londyn, Wielka Brytania', interests: ['museums', 'monuments', 'nightlife'], minDailyBudget: 550, transport: ['plane', 'bus'], warm: false, keywords: /angli|bryt|londyn|uk\b/i },
  { city: 'Kraków', name: 'Kraków, Polska', interests: ['monuments', 'food', 'nightlife'], minDailyBudget: 200, transport: ['train', 'car', 'bus', 'plane'], warm: false, keywords: /polsk|kraj|blisko|kraków|krakow/i },
  { city: 'Warszawa', name: 'Warszawa, Polska', interests: ['museums', 'monuments', 'nightlife'], minDailyBudget: 220, transport: ['train', 'car', 'bus', 'plane'], warm: false, keywords: /polsk|kraj|blisko|stolic|warszaw/i },
];

/** Mock wyboru kierunku: punkty za zainteresowania, budżet, transport i wskazówkę użytkownika. */
const suggestDestination = (params: GenerateTripPlanParams): { name: string; center: LatLng } => {
  const days = countTripDays(params.startDate, params.endDate);
  const dailyBudget = (params.budget && params.budget > 0 ? params.budget : DEFAULT_TOTAL_BUDGET) / Math.max(1, days);
  const hint = `${params.destinationHint ?? ''} ${params.notes ?? ''}`;
  const wantsWarm = /ciepł|ciepl|słońc|slonc|morz|plaż|plaz|upał|upal/i.test(hint);
  const interests = toInterestIds(params.interests);

  const scored = DESTINATION_PROFILES.map((p, order) => {
    let score = interests.filter((i) => p.interests.includes(i)).length * 2;
    if (params.transportMode !== 'any' && !p.transport.includes(params.transportMode)) score -= 5;
    if (dailyBudget < p.minDailyBudget) score -= 3;
    if (wantsWarm && p.warm) score += 3;
    if (p.keywords.test(hint)) score += 6;
    return { p, score, order };
  }).sort((a, b) => b.score - a.score || a.order - b.order);

  const best = scored[0].p;
  const city = CURATED_CITIES.find((c) => c.name === best.city);
  return { name: best.name, center: city ? { lat: city.lat, lng: city.lng } : { lat: 52.2297, lng: 21.0122 } };
};

async function generateTripPlanMock(params: GenerateTripPlanParams): Promise<GeneratedTripPlan> {
  const latencyPromise = simulateLatency();

  let destination = params.destination?.trim() ?? '';
  let center: LatLng | null =
    params.lat != null && params.lng != null && Number.isFinite(params.lat) && Number.isFinite(params.lng)
      ? { lat: params.lat, lng: params.lng }
      : null;
  if (!destination) {
    // „Zaproponuj kierunek” – w demo wybieramy jedno z miast z gotową listą atrakcji
    const suggestion = suggestDestination(params);
    destination = suggestion.name;
    center = suggestion.center;
  }
  if (!center) {
    const place = await geocodeAddress(destination).catch(() => null);
    if (place) center = { lat: place.lat, lng: place.lng };
  }
  if (!center) throw new Error('Nie udało się ustalić lokalizacji celu podróży.');

  const days = generateTripDays(params.startDate, params.endDate);
  if (days.length === 0) throw new Error('Nieprawidłowy zakres dat podróży.');

  const base = PACE_CONFIG[params.pace] ?? PACE_CONFIG.balanced;
  let { itemsPerDay, startHour } = base;
  const { spacingMin } = base;

  // Towarzystwo i życzenia w wolnym tekście modyfikują tempo oraz dobór miejsc
  const companion = params.companion ?? '';
  const notes = params.notes ?? '';
  const isFamily = /rodzin|dzieci/i.test(companion);
  const wantsSlower = isFamily || /mniej chodz|spokojn|bez presji|bez pośpiech|bez pospiech|luz/i.test(notes);
  const wantsLateStart = /poranne|rano|pośpiech|pospiech|późn|pozn|wyspa/i.test(notes);
  const avoidNightlife = isFamily || /bez (bar|klub|nocn|imprez|alkohol)/i.test(notes);
  if (wantsSlower) itemsPerDay = Math.max(2, itemsPerDay - 1);
  if (wantsLateStart) startHour = Math.max(startHour, 10.5);

  const allowedCategories = INTEREST_IDS.filter((c) => !(avoidNightlife && c === 'nightlife'));
  const interests = toInterestIds(params.interests).filter((c) => allowedCategories.includes(c));
  const cityName = shortCityName(destination);
  const needed = days.length * itemsPerDay;

  const curated = findCuratedCity(center);
  const pool: Attraction[] = curated ? curated.attractions.filter((a) => allowedCategories.includes(a.category)) : [];
  if (pool.length < needed) {
    const genericCategories = interests.length > 0 ? interests : allowedCategories;
    pool.push(...generateGenericSpots(center, cityName, needed - pool.length + itemsPerDay, genericCategories, pool.length));
  }

  // Skala kosztów: łączny koszt atrakcji nie powinien przekraczać ~60% budżetu
  const budget = params.budget != null && Number.isFinite(params.budget) && params.budget > 0 ? params.budget : DEFAULT_TOTAL_BUDGET;
  const costScale = (spots: Attraction[]) => {
    const total = spots.reduce((s, x) => s + x.cost, 0);
    return total > 0 ? Math.min(1, (budget * 0.6) / total) : 1;
  };

  const used = new Set<Attraction>();
  const planned: Attraction[][] = [];

  days.forEach((_, dayIdx) => {
    const unused = pool.filter((p) => !used.has(p));
    const preferred = interests.length > 0 ? unused.filter((p) => interests.includes(p.category)) : unused;
    // Zaczynamy od preferowanej kategorii (rotacja po dniach), by dni były zróżnicowane
    const seedPool = preferred.length > 0 ? preferred : unused;
    const rotation = interests.length > 0 ? interests : allowedCategories;
    const wanted = rotation[dayIdx % rotation.length];
    const seed = seedPool.find((p) => p.category === wanted) ?? seedPool[0];
    if (!seed) {
      planned.push([]);
      return;
    }

    const rest = [...preferred, ...unused.filter((p) => !preferred.includes(p))]
      .filter((p) => p !== seed)
      .sort((x, y) => distanceKm(seed, x) - distanceKm(seed, y))
      .slice(0, itemsPerDay - 1);

    const picked = [seed, ...rest];
    const night = picked.filter((p) => p.category === 'nightlife');
    const daytime = sortByNearestNeighbor(picked.filter((p) => p.category !== 'nightlife'));
    picked.forEach((p) => used.add(p));
    planned.push([...daytime, ...night]);
  });

  const scale = costScale(planned.flat());

  await latencyPromise;

  const plannedDays = days.map((day, i) => {
    const spots = planned[i];
    const labels = [...new Set(spots.map((s) => INTEREST_LABELS[s.category]))].slice(0, 2);
    return {
      ...day,
      color: DAY_COLORS[i % DAY_COLORS.length],
      customTitle: labels.join(' · '),
      items: spots.map((spot, k) => {
        const isNight = spot.category === 'nightlife';
        const nightIndex = spots.slice(0, k).filter((s) => s.category === 'nightlife').length;
        const minutes = isNight
          ? Math.max(20.5 * 60 + nightIndex * 90, startHour * 60 + k * spacingMin)
          : startHour * 60 + k * spacingMin;
        return toScheduleItem({ ...spot, cost: Math.round(spot.cost * scale) }, formatTime(minutes));
      }),
    };
  });
  return { days: plannedDays, destination, lat: center.lat, lng: center.lng, packingList: [], summary: '', estimatedCost: null, localInfo: null, warnings: [] };
}

// --- askTripAssistant ---

const OPTIMIZE_RE = /optymal|kolejn|tras[aęe]|sortuj|posortuj|uporządk|uporzadk|przeorganiz|skróć|skroc|reorder|optimi[sz]e/i;

const INTEREST_KEYWORDS: [InterestId, RegExp][] = [
  ['food', /restaur|jedz|jedzen|kolacj|lunch|obiad|śniadan|sniadan|kawiar|głodn|glodn|kuchni/i],
  ['nature', /park|natur|zieleń|zielen|spacer|ogród|ogrod|plaż|plaz|widok/i],
  ['museums', /muze|galeri|wystaw/i],
  ['monuments', /zabytk|histor|kościół|koscio|zamek|pałac|palac|katedr/i],
  ['nightlife', /bar|klub|nocn|wieczor|imprez|drink/i],
];

const NEARBY_LIMIT_KM = 6;

/** Od tej godziny punkt jest „wieczorny” – optymalizacja nie przenosi go na dzień. */
const EVENING_FROM = 18 * 60;

const optimizeDay = async (trip: Trip, day: TripDay): Promise<AskTripAssistantResult> => {
  const dayName = day.customTitle || `Dzień ${day.dayNumber}`;
  if (day.items.length < 3) {
    return {
      message: `W planie „${dayName}” jest za mało punktów (${day.items.length}), żeby było co optymalizować. Dodaj kilka miejsc, a ułożę z nich najkrótszą trasę.`,
    };
  }

  // Pora dnia zostaje: punkty dzienne i wieczorne (od 18:00) układamy osobno – inaczej optymalizacja
  // samej odległości wrzuciłaby bar z koktajlami na przedpołudnie, bo leży obok parku.
  const byTime = [...day.items].sort((x, y) => parseTime(x.time) - parseTime(y.time));
  const daytime = byTime.filter((i) => parseTime(i.time) < EVENING_FROM);
  const evening = byTime.filter((i) => parseTime(i.time) >= EVENING_FROM);
  const profile = chooseProfile(day.items);

  let viaStreets = true;
  /** Optymalna kolejność bloku; anchor = punkt, z którego wychodzimy (zostaje na miejscu, nie wchodzi do wyniku). */
  const orderBlock = async (block: ScheduleItem[], anchor: ScheduleItem | null): Promise<ScheduleItem[]> => {
    const points = anchor ? [anchor, ...block] : block;
    if (points.length < 3) return block;
    try {
      const order = await fetchOptimalOrder(points, profile);
      const ordered = order.map((i) => points[i]);
      return anchor ? ordered.slice(1) : ordered;
    } catch {
      viaStreets = false;
      const ordered = sortByNearestNeighbor(points);
      return anchor ? ordered.slice(1) : ordered;
    }
  };

  const daySorted = await orderBlock(daytime, null);
  const eveningSorted = await orderBlock(evening, daySorted[daySorted.length - 1] ?? null);
  const sorted = [...daySorted, ...eveningSorted];
  const method = viaStreets
    ? `liczę po drogach (${PROFILE_LABEL[profile]}), osobno dla dnia i wieczoru, a godziny przeliczam: pobyt jak dotąd + czas dojścia`
    : 'serwis tras jest niedostępny, więc układam od najbliższego sąsiada w linii prostej (osobno dzień i wieczór)';
  const { beforeKm: before, afterKm: after } = await compareRoutes(day.items, sorted);

  if (before - after < 0.05) {
    return { message: `Kolejność punktów w „${dayName}” jest już praktycznie optymalna (ok. ${before.toFixed(1)} km trasy).` };
  }

  // Godziny: pobyty jak w dotychczasowym planie, dojazdy dla nowej kolejności; wieczór startuje o swojej porze
  const reorderedDayItems = [
    ...retimeAfterReorder(daytime, daySorted, null),
    ...retimeAfterReorder(evening, eveningSorted, null),
  ];
  const savedPct = Math.round(((before - after) / before) * 100);

  return {
    message: `Zoptymalizowałem trasę w „${dayName}” (${trip.title}): z ${before.toFixed(1)} km do ${after.toFixed(1)} km (−${savedPct}%). Pierwszy punkt zostaje bez zmian, a kolejne – ${method}.`,
    reorderedDayItems,
  };
};

const suggestNearby = (trip: Trip, day: TripDay, prompt: string): AskTripAssistantResult => {
  const dayName = day.customTitle || `Dzień ${day.dayNumber}`;
  const center: LatLng = day.items.length > 0 ? centroid(day.items) : { lat: trip.lat, lng: trip.lng };
  const wantedCategories = INTEREST_KEYWORDS.filter(([, re]) => re.test(prompt)).map(([id]) => id);

  const curated = findCuratedCity(center);
  const cityName = shortCityName(trip.location);
  const existing = trip.days.flatMap((d) => d.items);
  const isKnown = (spot: LatLng & { title: string }) =>
    existing.some((e) => e.title === spot.title || distanceKm(e, spot) < 0.08);

  let candidates: Attraction[] = curated ? curated.attractions : [];
  if (wantedCategories.length > 0) candidates = candidates.filter((c) => wantedCategories.includes(c.category));
  candidates = candidates
    .filter((c) => !isKnown(c) && distanceKm(center, c) <= NEARBY_LIMIT_KM)
    .sort((x, y) => distanceKm(center, x) - distanceKm(center, y));

  if (candidates.length < 3) {
    const generic = generateGenericSpots(center, cityName, 6, wantedCategories, existing.length).filter((g) => !isKnown(g));
    candidates = [...candidates, ...generic];
  }

  const picks = candidates.slice(0, 3);
  const last = day.items.length > 0 ? Math.max(...day.items.map((i) => parseTime(i.time))) : 9 * 60;
  const suggestedItems = picks.map((spot, k) => {
    const base = spot.category === 'nightlife' ? 20.5 * 60 : last + 120 * (k + 1);
    return toScheduleItem(spot, formatTime(Math.min(base, 22 * 60)));
  });

  const list = picks.map((p) => `${p.title} (${distanceKm(center, p).toFixed(1)} km od środka planu)`).join('; ');
  return {
    message: `Propozycje w okolicy dla „${dayName}”: ${list}. Kliknij, aby dodać wybrane punkty do harmonogramu.`,
    suggestedItems,
  };
};

const ASSESS_RE = /temp|budżet|budzet|koszt|ocen|ile wydam|wydatk/i;

/** Ocena tempa (liczba punktów, dystans) i kosztów dnia względem dziennego budżetu podróży. */
const assessDay = (trip: Trip, day: TripDay): AskTripAssistantResult => {
  const dayName = day.customTitle || `Dzień ${day.dayNumber}`;
  if (day.items.length === 0) {
    return { message: `„${dayName}” jest pusty – nie mam czego oceniać. Dodaj kilka miejsc albo poproś o propozycje.` };
  }

  const km = routeLengthKm(day.items);
  const cost = day.items.reduce((s, i) => s + i.cost, 0);
  const n = day.items.length;
  const dailyBudget = trip.days.length > 0 ? trip.budget / trip.days.length : trip.budget;

  const pace = n <= 2 ? 'spokojne' : n <= 4 ? 'umiarkowane' : 'intensywne';
  const paceNote =
    n >= 6 ? ' To dużo punktów – rozważ przeniesienie części na inny dzień.' : n === 1 ? ' Zmieści się tu jeszcze coś.' : '';
  const walkNote = km > 8 ? ' Dystans jest długi – warto skorzystać z komunikacji miejskiej.' : '';

  const share = dailyBudget > 0 ? Math.round((cost / dailyBudget) * 100) : 0;
  const budgetNote =
    dailyBudget <= 0
      ? ''
      : share > 100
        ? ` Same atrakcje to ${share}% dziennego budżetu (${Math.round(dailyBudget)} ${trip.currency}) – to ponad limit.`
        : ` Atrakcje to ${share}% dziennego budżetu (${Math.round(dailyBudget)} ${trip.currency}), więc zostaje zapas na jedzenie i transport.`;

  return {
    message: `Tempo „${dayName}” jest ${pace}: ${n} ${n === 1 ? 'punkt' : n < 5 ? 'punkty' : 'punktów'}, trasa ok. ${km.toFixed(1)} km, koszt atrakcji ${cost} ${trip.currency}.${paceNote}${walkNote}${budgetNote}`,
  };
};

/** Mock: odpowiada na polecenie w kontekście aktywnego dnia (optymalizacja trasy / propozycje). */
async function askTripAssistantMock(params: AskTripAssistantParams): Promise<AskTripAssistantResult> {
  const { trip, activeDayId, prompt } = params;
  await simulateLatency();

  const day = trip.days.find((d) => d.id === activeDayId);
  if (!day) return { message: 'Wybierz dzień planu, a pomogę Ci go ulepszyć.' };

  if (OPTIMIZE_RE.test(prompt)) return optimizeDay(trip, day);
  if (ASSESS_RE.test(prompt)) return assessDay(trip, day);
  return suggestNearby(trip, day, prompt);
}

// --- Integracja z backendem ---

interface BackendActivity {
  id?: string;
  time?: string;
  title?: string;
  estimatedCost?: number;
  latitude?: number;
  longitude?: number;
  type?: string;
}

interface BackendDay {
  dayNumber?: number;
  theme?: string;
  activities?: BackendActivity[];
}

interface BackendPlan {
  /** Cel podany przez użytkownika albo dobrany przez AI. */
  destination?: string;
  destinationSummary?: string;
  totalEstimatedCost?: number;
  days?: BackendDay[];
  packingList?: string[];
  /** Trzy pola tekstowe: culture, law, averageCosts. */
  localInfo?: unknown;
}

const normalizeTime = (raw: string | undefined): string =>
  raw && /^\d{1,2}:\d{2}/.test(raw) ? formatTime(parseTime(raw)) : '12:00';

/**
 * Mapuje odpowiedź `TripPlanResponseDto` na `TripDay[]` (id, kolory i daty uzupełnia frontend).
 * `dropped` – tytuły punktów odrzuconych z powodu niepoprawnych współrzędnych.
 */
const mapBackendPlan = (plan: BackendPlan, params: GenerateTripPlanParams): { days: TripDay[]; dropped: string[] } => {
  const baseDays = generateTripDays(params.startDate, params.endDate);
  if (baseDays.length === 0) throw new Error('Nieprawidłowy zakres dat podróży.');
  const backendDays = Array.isArray(plan.days) ? plan.days : [];
  const dropped: string[] = [];

  const days = baseDays.map((base, i) => {
    const src = backendDays.find((d) => d.dayNumber === base.dayNumber) ?? backendDays[i];
    const named = (src?.activities ?? []).filter((a) => typeof a.title === 'string' && a.title.trim() !== '');
    // Współrzędne poza zakresem albo (0, 0) to błąd modelu – taki punkt nie trafia na mapę
    dropped.push(...named.filter((a) => !isValidCoordinate(a.latitude, a.longitude)).map((a) => String(a.title)));
    const items: ScheduleItem[] = named
      .filter((a) => isValidCoordinate(a.latitude, a.longitude))
      .map((a) => ({
        id: a.id || newItemId(),
        title: String(a.title),
        time: normalizeTime(a.time),
        type: a.type === 'transport' ? ('transport' as const) : ('activity' as const),
        lat: Number(a.latitude),
        lng: Number(a.longitude),
        cost: Number.isFinite(a.estimatedCost) ? Math.max(0, Math.round(Number(a.estimatedCost))) : 0,
      }));
    return { ...base, customTitle: src?.theme ?? '', items };
  });

  if (days.every((d) => d.items.length === 0)) throw new Error('Backend zwrócił pusty plan.');
  return { days, dropped };
};

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sprawdzenie punktu w serwisie mapowym (Nominatim): nazwa punktu + miasto, z preferencją okolicy celu.
 * Publiczny serwis dopuszcza ok. 1 zapytanie na sekundę – stąd krótka przerwa przed każdym.
 */
const locateNear = (cityName: string): PointLocator => async (title, near) => {
  await pause(1100);
  const results = await searchPlaces(`${title}, ${cityName}`, { limit: 1, bias: { lat: near.lat, lng: near.lng, delta: 0.5 } });
  return results[0] ? { lat: results[0].lat, lng: results[0].lng } : null;
};

/** Generuje plan podróży: z backendu (`POST /api/trips/generate`), a przy błędzie – z mocka. */
export async function generateTripPlan(params: GenerateTripPlanParams): Promise<GeneratedTripPlan> {
  if (!isApiEnabled) {
    setAiMode('demo');
    return generateTripPlanMock(params);
  }
  try {
    const budget = params.budget != null && params.budget > 0 ? params.budget : DEFAULT_TOTAL_BUDGET;
    const destination = params.destination?.trim() || undefined;
    const { destinationKind, ...requestParams } = params;
    const plan = await postJson<BackendPlan>(
      '/api/trips/generate',
      {
        ...requestParams,
        destination,
        budget,
        durationDays: countTripDays(params.startDate, params.endDate),
        transportMode: params.transportMode,
        preferences: [
          ...params.interests,
          params.companion,
          params.notes,
          !destination && params.destinationHint ? `kierunek: ${params.destinationHint}` : undefined,
        ].filter(Boolean),
      },
      60_000,
    );
    const { days: mapped, dropped } = mapBackendPlan(plan, params);
    const name = destination ?? (plan.destination?.trim() || 'Proponowany kierunek');
    // Cel dobrany przez AI nie ma współrzędnych w odpowiedzi – pytamy serwis mapowy o nazwę celu,
    // a gdy go nie zna, bierzemy medianę punktów planu (odporna na pojedynczy błędny punkt)
    const known = isValidCoordinate(params.lat, params.lng) ? { lat: params.lat as number, lng: params.lng as number } : null;
    const geocoded = known ? null : await geocodeAddress(name).catch(() => null);
    const center = known ?? geocoded ?? medianCenter(mapped.flatMap((d) => d.items));
    if (!center) throw new Error('Nie udało się ustalić lokalizacji celu podróży.');

    // Kontrola współrzędnych z AI: punkty daleko od celu sprawdzamy w serwisie mapowym
    const kind = destinationKind ?? geocoded?.kind ?? null;
    const { days, report } = await validatePlanCoordinates(mapped, center, {
      maxKm: maxDistanceForKind(kind),
      locate: locateNear(shortCityName(name)),
    });
    if (days.every((d) => d.items.length === 0)) throw new Error('Plan z backendu nie zawiera poprawnych lokalizacji.');

    setAiMode('backend');
    return {
      days,
      destination: name,
      lat: center.lat,
      lng: center.lng,
      packingList: Array.isArray(plan.packingList) ? plan.packingList.filter((t): t is string => typeof t === 'string' && t.trim() !== '') : [],
      summary: typeof plan.destinationSummary === 'string' ? plan.destinationSummary.trim() : '',
      estimatedCost: Number.isFinite(plan.totalEstimatedCost) && Number(plan.totalEstimatedCost) > 0 ? Math.round(Number(plan.totalEstimatedCost)) : null,
      localInfo: parseAiLocalInfo(plan.localInfo),
      warnings: describePlanCheck({ ...report, removed: [...dropped, ...report.removed] }),
    };
  } catch (err) {
    console.warn('[assistantApi] Backend generate nie powiódł się – używam mocka:', err);
    setAiMode('fallback');
    return generateTripPlanMock(params);
  }
}

/**
 * Punkty z odpowiedzi asystenta: tylko z poprawnymi współrzędnymi. Dla nowych propozycji (`near`)
 * dodatkowo odrzucamy miejsca leżące za daleko od celu podróży.
 */
const sanitizeItems = (raw: unknown, near?: { center: LatLng; maxKm: number }): ScheduleItem[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  return (raw as Partial<ScheduleItem>[])
    .filter((i) => !!i && isValidCoordinate(i.lat, i.lng) && typeof i.title === 'string')
    .filter((i) => !near || distanceKm(near.center, { lat: Number(i.lat), lng: Number(i.lng) }) <= near.maxKm)
    .map((i) => ({
      id: i.id || newItemId(),
      title: String(i.title),
      time: normalizeTime(i.time),
      type: i.type === 'transport' ? ('transport' as const) : ('activity' as const),
      lat: Number(i.lat),
      lng: Number(i.lng),
      cost: Number.isFinite(i.cost) ? Math.max(0, Number(i.cost)) : 0,
    }));
};

/** Odpowiada na polecenie w kontekście aktywnego dnia: z backendu (`POST /api/assistant/ask`), a przy błędzie – z mocka. */
export async function askTripAssistant(params: AskTripAssistantParams): Promise<AskTripAssistantResult> {
  if (!isApiEnabled) {
    setAiMode('demo');
    return askTripAssistantMock(params);
  }
  try {
    const res = await postJson<Partial<AskTripAssistantResult>>('/api/assistant/ask', params, 30_000);
    if (typeof res.message !== 'string' || !res.message) throw new Error('Nieprawidłowa odpowiedź asystenta.');
    setAiMode('backend');
    return {
      message: res.message,
      suggestedItems: sanitizeItems(res.suggestedItems, {
        center: { lat: params.trip.lat, lng: params.trip.lng },
        // przybliżenie mapy mówi, czy cel to miasto, region czy kraj (zob. zoomForKind)
        maxKm: maxDistanceForKind(params.trip.zoom <= 5 ? 'country' : params.trip.zoom <= 8 ? 'region' : 'city'),
      }),
      reorderedDayItems: sanitizeItems(res.reorderedDayItems),
    };
  } catch (err) {
    console.warn('[assistantApi] Backend assistant nie powiódł się – używam mocka:', err);
    setAiMode('fallback');
    return askTripAssistantMock(params);
  }
}
