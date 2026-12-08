import { distanceKm, type LatLng } from './geo';
import { chooseProfile, type RouteMode, type RouteProfile, type StreetRoute } from './routing';

/**
 * Godziny planu dnia liczone z czasu pobytu i dojazdów.
 *
 * Kontrakt danych się nie zmienia – w punkcie planu jest tylko godzina (`time`). Czas pobytu wynika z planu:
 *   pobyt[i] = godzina[i+1] − godzina[i] − dojazd[i]
 * a po zmianie kolejności / pobytu godziny wyliczamy z powrotem:
 *   godzina[i+1] = godzina[i] + pobyt[i] + dojazd[i]
 */

export interface TimedPoint extends LatLng {
  id: string;
  title: string;
  time: string;
}

export interface Leg {
  /** Czas dojścia/dojazdu w minutach. */
  minutes: number;
  /** Dystans w km. */
  km: number;
  profile: RouteProfile;
  /** true – z serwisu tras (po drogach); false – przybliżenie z odległości w linii prostej. */
  exact: boolean;
}

export const parseTime = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return (Number.isFinite(h) ? h : 12) * 60 + (Number.isFinite(m) ? m : 0);
};

export const formatTime = (minutes: number): string => {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** „45 min” / „1 h 30 min”. */
export const formatMinutes = (minutes: number): string => {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
};

/** Zaokrąglenie godziny w górę do 5 minut (czytelniejsze niż 11:07). */
const ceil5 = (minutes: number) => Math.ceil(minutes / 5) * 5;

/** Szacowany czas pobytu (min), gdy plan go nie mówi – po rodzaju miejsca zgadniętym z nazwy. */
export const estimateStay = (title: string): number => {
  if (/lot\b|lotnisk|przylot|wylot|przejazd|transfer|dworzec|pociąg|odbiór auta|zwrot auta/i.test(title)) return 30;
  if (/bar\b|klub|koktajl|drink|pub\b|imprez/i.test(title)) return 120;
  if (/kolacj|obiad|lunch|śniadan|sniadan|tapas|restaur|jedzen|targ|kawiarn|degustac/i.test(title)) return 75;
  if (/muzeum|galeri|zamek|katedr|bazylik|pałac|palac|teatr|ruiny|archeolog|wawel|koloseum|sagrada/i.test(title)) return 120;
  if (/park|ogród|ogrod|plaż|plaz|wzgórz|wzgorz|punkt widokowy|spacer|krater|szlak/i.test(title)) return 90;
  return 90;
};

/** Przybliżony czas przejścia/przejazdu z odległości w linii prostej (z zapasem na kręte drogi). */
export const estimateLeg = (a: LatLng, b: LatLng, profile: RouteProfile): Leg => {
  const km = distanceKm(a, b) * 1.3;
  return { km, minutes: (km / (profile === 'foot' ? 4.5 : 40)) * 60, profile, exact: false };
};

/** Do takiej odległości (km) odcinek pokazujemy jako przejście pieszo, nawet gdy dzień jest „samochodowy”. */
const WALKABLE_KM = 1.2;

/**
 * Odcinki między kolejnymi punktami: z trasy po drogach, jeśli dotyczy dokładnie tych punktów
 * w tej kolejności, w przeciwnym razie przybliżenie.
 */
export const legsFor = (points: LatLng[], route: StreetRoute | null, mode: RouteMode = 'auto'): Leg[] => {
  const profile = route?.profile ?? chooseProfile(points, mode);
  return points.slice(1).map((p, i) => {
    const leg = route && route.legs.length === points.length - 1 ? route.legs[i] : null;
    const result: Leg = leg
      ? { minutes: leg.durationS / 60, km: leg.distanceM / 1000, profile, exact: true }
      : estimateLeg(points[i], p, profile);
    // Krótki odcinek w dniu „samochodowym” (np. parking → kolejka na Etnie) i tak pokonuje się pieszo –
    // tylko w trybie automatycznym; gdy użytkownik wybrał „autem”, szanujemy wybór
    return mode === 'auto' && result.profile === 'car' && result.km < WALKABLE_KM
      ? { ...result, profile: 'foot', minutes: (result.km / 4.5) * 60 }
      : result;
  });
};

/**
 * Pobyt w każdym punkcie odczytany z planu: czas do kolejnego punktu minus dojazd.
 * Ostatni punkt (i ujemne/zerowe wyniki) – szacunek z rodzaju miejsca.
 */
export const deriveStays = (items: TimedPoint[], legs: Leg[]): number[] =>
  items.map((item, i) => {
    const next = items[i + 1];
    if (!next) return estimateStay(item.title);
    const stay = parseTime(next.time) - parseTime(item.time) - (legs[i]?.minutes ?? 0);
    return stay >= 10 ? stay : estimateStay(item.title);
  });

/** Godziny od `start`: kolejny punkt = poprzedni + pobyt + dojazd (zaokrąglone do 5 min). */
export const cascadeTimes = <T extends TimedPoint>(items: T[], stays: number[], legs: Leg[], start: number): T[] => {
  let clock = start;
  return items.map((item, i) => {
    if (i > 0) clock = ceil5(clock + stays[i - 1] + (legs[i - 1]?.minutes ?? 0));
    return { ...item, time: formatTime(clock) };
  });
};

/**
 * Nowa kolejność tych samych punktów → nowe godziny. Pobyty zostają takie jak w starym planie,
 * dojazdy liczymy dla nowej kolejności (przybliżenie – trasa po drogach dociągnie się po chwili).
 */
export const retimeAfterReorder = <T extends TimedPoint>(before: T[], after: T[], beforeRoute: StreetRoute | null, mode: RouteMode = 'auto'): T[] => {
  if (after.length === 0) return after;
  const stays = deriveStays(before, legsFor(before, beforeRoute, mode));
  const stayById = new Map(before.map((item, i) => [item.id, stays[i]]));
  const start = Math.min(...before.map((i) => parseTime(i.time)));
  const afterStays = after.map((item) => stayById.get(item.id) ?? estimateStay(item.title));
  return cascadeTimes(after, afterStays, legsFor(after, null, mode), start);
};

/** Czy godziny w planie odbiegają od wyliczonych z pobytów i dojazdów (np. za mało czasu na dojazd). */
export const hasTooTightLegs = (items: TimedPoint[], legs: Leg[]): boolean =>
  items.some((item, i) => {
    const next = items[i + 1];
    return !!next && parseTime(next.time) - parseTime(item.time) < (legs[i]?.minutes ?? 0) - 5;
  });
