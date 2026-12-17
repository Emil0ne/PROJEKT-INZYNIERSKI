/**
 * Podróże, harmonogram, budżet, lista rzeczy i odwiedzone miejsca – kontrakt z backendem:
 *
 *   GET    /api/trips                 → TripSummary[] (status liczony z dat)
 *   POST   /api/trips                 {title,location,startDate,endDate,lat,lng,zoom,budget,currency,imageUrl?,days?} → 201 Trip
 *   GET    /api/trips/{id}            → Trip (z dniami i punktami)
 *   PUT    /api/trips/{id}            pola podróży → Trip
 *   DELETE /api/trips/{id}            → 204
 *   PUT    /api/trips/{id}/days       TripDay[] (cały harmonogram naraz – drag&drop między dniami)
 *   GET    /api/trips/{id}/budget     → TripBudget
 *   PUT    /api/trips/{id}/budget     TripBudget
 *   GET    /api/trips/{id}/packing    → PackingItem[]
 *   PUT    /api/trips/{id}/packing    PackingItem[]
 *   GET    /api/visited-places        → Place[]
 *   POST   /api/visited-places        {name,displayName,lat,lng} → 201 Place
 *   DELETE /api/visited-places/{id}   → 204
 *
 * Bez backendu (albo gdy endpoint jeszcze nie istnieje / serwer nie odpowiada) działa tryb demo:
 * dane startowe z `mocks/trips.ts` + zmiany zapisywane w localStorage tej przeglądarki.
 */
import { getTripStatus } from '../lib/dates';
import { newId } from '../lib/ids';
import { MOCK_TRIPS, VISITED_PLACES, getTripBudgetItems, getTripPackingItems } from '../mocks/trips';
import type { TripBudget } from '../types/budget';
import type { Place } from '../types/place';
import type { PackingItem, Trip, TripDay, TripSummary } from '../types/trip';
import { ApiError, deleteRequest, getJson, isApiEnabled, isBackendUnavailable, postJson, putJson } from './apiClient';
import { removeTripAiInfo } from './tripAiInfo';

export type NewTripInput = Omit<TripSummary, 'id' | 'status'> & { days?: TripDay[] };
export type TripFieldsUpdate = Partial<Omit<TripSummary, 'id' | 'status'>>;

// ---------- tryb demo: dane w localStorage ----------

interface DemoDb {
  /** Podróże utworzone lub zmienione w przeglądarce (nadpisują dane startowe z mocków). */
  trips: Record<string, Trip>;
  deletedTripIds: string[];
  budgets: Record<string, TripBudget>;
  packing: Record<string, PackingItem[]>;
  /** null – jeszcze bez zmian, pokazujemy dane startowe. */
  visited: Place[] | null;
}

const DB_KEY = 'ta.demo.db.v1';
const EMPTY_DB: DemoDb = { trips: {}, deletedTripIds: [], budgets: {}, packing: {}, visited: null };

const loadDb = (): DemoDb => {
  try {
    const raw = localStorage.getItem(DB_KEY);
    return raw ? { ...EMPTY_DB, ...(JSON.parse(raw) as Partial<DemoDb>) } : { ...EMPTY_DB };
  } catch {
    return { ...EMPTY_DB };
  }
};

let memoryDb: DemoDb | null = null;
const db = (): DemoDb => (memoryDb ??= loadDb());
const persist = () => {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db()));
  } catch {
    /* brak storage – zmiany zostają tylko w pamięci do odświeżenia */
  }
};

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const summaryOf = (trip: Trip): TripSummary => {
  const summary: Partial<Trip> = { ...trip };
  delete summary.days;
  return { ...(summary as TripSummary), status: getTripStatus(trip.startDate, trip.endDate) };
};

const demoTrip = (id: string): Trip | undefined => {
  const store = db();
  if (store.deletedTripIds.includes(id)) return undefined;
  const trip = store.trips[id] ?? MOCK_TRIPS.find((t) => t.id === id);
  return trip ? clone(trip) : undefined;
};

const STATUS_ORDER: Record<TripSummary['status'], number> = { ongoing: 0, upcoming: 1, past: 2 };

const demo = {
  getTrips(): TripSummary[] {
    const store = db();
    const ids = [...new Set([...MOCK_TRIPS.map((t) => t.id), ...Object.keys(store.trips)])];
    return ids
      .map(demoTrip)
      .filter((t): t is Trip => !!t)
      .map(summaryOf)
      .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.startDate.localeCompare(b.startDate));
  },
  getTrip(id: string): Trip {
    const trip = demoTrip(id);
    if (!trip) throw new ApiError('Nie znaleziono podróży.', 404);
    return { ...trip, status: getTripStatus(trip.startDate, trip.endDate) };
  },
  createTrip(input: NewTripInput): Trip {
    const id = newId('trip');
    const trip: Trip = { ...clone(input), id, days: clone(input.days ?? []), status: getTripStatus(input.startDate, input.endDate) };
    const store = db();
    store.trips[id] = trip;
    store.budgets[id] = { totalBudget: input.budget, currency: input.currency, fixedExpenses: [] };
    store.packing[id] = [];
    persist();
    return clone(trip);
  },
  updateTrip(id: string, fields: TripFieldsUpdate): Trip {
    const trip = demo.getTrip(id);
    const updated = { ...trip, ...fields };
    db().trips[id] = updated;
    persist();
    return clone(updated);
  },
  deleteTrip(id: string): void {
    const store = db();
    delete store.trips[id];
    delete store.budgets[id];
    delete store.packing[id];
    if (!store.deletedTripIds.includes(id)) store.deletedTripIds.push(id);
    persist();
  },
  saveDays(id: string, days: TripDay[]): void {
    const trip = demo.getTrip(id);
    db().trips[id] = { ...trip, days: clone(days) };
    persist();
  },
  getBudget(id: string): TripBudget {
    const stored = db().budgets[id];
    if (stored) return clone(stored);
    const trip = demo.getTrip(id);
    return { totalBudget: trip.budget, currency: trip.currency, fixedExpenses: clone(getTripBudgetItems(id)) };
  },
  saveBudget(id: string, budget: TripBudget): void {
    db().budgets[id] = clone(budget);
    persist();
  },
  getPacking(id: string): PackingItem[] {
    return clone(db().packing[id] ?? getTripPackingItems(id));
  },
  savePacking(id: string, items: PackingItem[]): void {
    db().packing[id] = clone(items);
    persist();
  },
  getVisitedPlaces(): Place[] {
    return clone(db().visited ?? VISITED_PLACES);
  },
  addVisitedPlace(place: Omit<Place, 'id'> & { id?: string }): Place {
    const store = db();
    const list = store.visited ?? clone(VISITED_PLACES);
    const created: Place = { ...place, id: place.id ?? newId('v') };
    store.visited = [...list.filter((p) => p.id !== created.id), created];
    persist();
    return clone(created);
  },
  deleteVisitedPlace(id: string): void {
    const store = db();
    store.visited = (store.visited ?? clone(VISITED_PLACES)).filter((p) => p.id !== id);
    persist();
  },
};

// ---------- backend z przejściem na demo ----------

/**
 * Woła backend, a gdy jest wyłączony, nie odpowiada albo nie ma jeszcze endpointu (404) – tryb demo.
 * Inne błędy (np. 400, 403, 500) są przekazywane dalej, żeby nie maskować problemów z danymi.
 */
async function withFallback<T>(name: string, backend: () => Promise<T>, local: () => T): Promise<T> {
  if (!isApiEnabled) return local();
  try {
    return await backend();
  } catch (err) {
    if (!isBackendUnavailable(err)) throw err;
    console.warn(`[tripsApi] ${name}: backend niedostępny – używam danych demo.`, err);
    return local();
  }
}

const withStatus = <T extends TripSummary>(trip: T): T => ({ ...trip, status: getTripStatus(trip.startDate, trip.endDate) });
const tripPath = (id: string) => `/api/trips/${encodeURIComponent(id)}`;

export const getTrips = () =>
  withFallback('getTrips', async () => (await getJson<TripSummary[]>('/api/trips')).map(withStatus), demo.getTrips);

export const getTrip = (id: string) =>
  withFallback('getTrip', async () => withStatus(await getJson<Trip>(tripPath(id))), () => demo.getTrip(id));

export const createTrip = (input: NewTripInput) =>
  withFallback('createTrip', async () => withStatus(await postJson<Trip>('/api/trips', input)), () => demo.createTrip(input));

export const updateTrip = (id: string, fields: TripFieldsUpdate) =>
  withFallback('updateTrip', async () => withStatus(await putJson<Trip>(tripPath(id), fields)), () => demo.updateTrip(id, fields));

export const deleteTrip = async (id: string): Promise<void> => {
  await withFallback('deleteTrip', () => deleteRequest(tripPath(id)), () => demo.deleteTrip(id));
  // treści AI trzymane w przeglądarce znikają razem z podróżą
  removeTripAiInfo(id);
};

export const saveTripDays = (id: string, days: TripDay[]) =>
  withFallback('saveTripDays', async () => { await putJson<unknown>(`${tripPath(id)}/days`, days); }, () => demo.saveDays(id, days));

export const getTripBudget = (id: string) =>
  withFallback('getTripBudget', () => getJson<TripBudget>(`${tripPath(id)}/budget`), () => demo.getBudget(id));

export const saveTripBudget = (id: string, budget: TripBudget) =>
  withFallback('saveTripBudget', async () => { await putJson<unknown>(`${tripPath(id)}/budget`, budget); }, () => demo.saveBudget(id, budget));

export const getPackingItems = (id: string) =>
  withFallback('getPackingItems', () => getJson<PackingItem[]>(`${tripPath(id)}/packing`), () => demo.getPacking(id));

export const savePackingItems = (id: string, items: PackingItem[]) =>
  withFallback('savePackingItems', async () => { await putJson<unknown>(`${tripPath(id)}/packing`, items); }, () => demo.savePacking(id, items));

export const getVisitedPlaces = () =>
  withFallback('getVisitedPlaces', () => getJson<Place[]>('/api/visited-places'), demo.getVisitedPlaces);

export const addVisitedPlace = (place: Omit<Place, 'id'> & { id?: string }) =>
  withFallback(
    'addVisitedPlace',
    () => postJson<Place>('/api/visited-places', { name: place.name, displayName: place.displayName, lat: place.lat, lng: place.lng }),
    () => demo.addVisitedPlace(place),
  );

export const deleteVisitedPlace = (id: string) =>
  withFallback('deleteVisitedPlace', () => deleteRequest(`/api/visited-places/${encodeURIComponent(id)}`), () => demo.deleteVisitedPlace(id));
