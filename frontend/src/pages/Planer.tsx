import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useLocation, useNavigate, Navigate, Link } from 'react-router-dom';
import { MapPin, Search, Loader2, ChevronRight, ChevronLeft, Sparkles, Check, CloudOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// DND-KIT IMPORTS
import { DndContext, DragOverlay, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';

import { TravelMap, type MapRoute } from '../components/TravelMap';
import { AssistantDrawer } from '../components/planer/AssistantDrawer';
import { AppHeader } from '../components/AppHeader';
import { PlanerSidebar } from '../components/planer/PlanerSidebar';
import { DayScheduleView, type ScheduleItemChanges } from '../components/planer/DayScheduleView';
import { PackingView } from '../components/planer/PackingView';
import { Button, Input } from '../components/ui';
import { LAYER } from '../lib/layers';
import { OverviewView } from './OverviewView';
import { BudgetView } from './BudgetView';
import { FlightsAndHotelView } from './FlightsAndHotelView';
import { LocalInfoView } from './LocalInfoView';
import { useTripWeather } from '../hooks/useTripWeather';
import { useCountryCode } from '../hooks/useCountryCode';
import { suggestPackingItems } from '../services/tripInfoApi';
import { createTrip, getPackingItems, getTrip, getTripBudget, savePackingItems, saveTripBudget, saveTripDays } from '../services/tripsApi';
import { ApiError } from '../services/apiClient';
import { combineSaveStatus, useAutoSave, type SaveStatus } from '../hooks/useAutoSave';
import { DEFAULT_CENTER, DEFAULT_CURRENCY, DEFAULT_PIN_COLOR, DEFAULT_TOTAL_BUDGET } from '../lib/constants';
import { generateTripDays } from '../lib/dates';
import { newId } from '../lib/ids';
import { biasDeltaForZoom, geocodeAddress, reverseGeocode, searchPlaces, zoomForKind } from '../lib/geocoding';
import { TRANSPORT_OPTIONS, generateTripPlan } from '../services/assistantApi';
import type { BudgetItem, TripBudget } from '../types/budget';
import type { ClickedPoint, GeocodedPlace, Place } from '../types/place';
import type { PackingItem, ScheduleItem, Trip, TripDay } from '../types/trip';

// ============================================================================
// Ładowanie podróży i tworzenie nowej
// ============================================================================

/** Preferencje z kreatora – przydają się do propozycji listy rzeczy. */
interface TripPreferences {
  interests: string[];
  companion?: string;
}

/** Stan przekazywany po utworzeniu nowej podróży (/planer/nowy → /planer/{id}). */
interface CreatedTripState {
  generationError?: string;
  preferences?: TripPreferences;
}

interface LoadedTrip {
  trip: Trip;
  budget: TripBudget;
  packing: PackingItem[];
}

const PLANER_BG = 'h-screen flex items-center justify-center bg-[#FAF9F6] px-4';

/** Planer: /planer/nowy tworzy podróż (z planem AI albo pustą), /planer/{id} ją wczytuje. */
export function Planer() {
  const { id = '' } = useParams();
  const location = useLocation();
  if (id === 'nowy') return <NewTripCreator key={location.key} search={location.search} />;
  return <TripLoader key={id} tripId={id} />;
}

function TripLoader({ tripId }: { tripId: string }) {
  const location = useLocation();
  const [result, setResult] = useState<{ data: LoadedTrip } | { error: string; notFound: boolean } | null>(null);
  const created = (location.state ?? {}) as CreatedTripState;

  useEffect(() => {
    let cancelled = false;
    // GET /api/trips/{id}, …/budget, …/packing – równolegle
    Promise.all([getTrip(tripId), getTripBudget(tripId), getPackingItems(tripId)])
      .then(([trip, budget, packing]) => {
        if (!cancelled) setResult({ data: { trip, budget, packing } });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const notFound = err instanceof ApiError && err.status === 404;
        setResult({ error: err instanceof Error ? err.message : 'Nie udało się wczytać podróży.', notFound });
      });
    return () => { cancelled = true; };
  }, [tripId]);

  if (!result) {
    return (
      <div className={PLANER_BG} role="status">
        <div className="flex items-center gap-2 text-sm text-stone-500"><Loader2 className="w-4 h-4 animate-spin" /> Wczytuję podróż…</div>
      </div>
    );
  }
  if ('error' in result) {
    if (result.notFound) return <Navigate to="/dashboard" replace />;
    return (
      <div className={PLANER_BG}>
        <div role="alert" className="bg-white rounded-xl border border-stone-200 shadow-md p-6 max-w-sm w-full text-center">
          <p className="text-sm text-red-600">{result.error}</p>
          <Link to="/dashboard" className="inline-block mt-4 text-sm font-medium text-zinc-900 underline underline-offset-4">Wróć do listy podróży</Link>
        </div>
      </div>
    );
  }
  return (
    <PlanerWorkspace
      trip={result.data.trip}
      initialBudget={result.data.budget}
      initialPacking={result.data.packing}
      generationError={created.generationError}
      preferences={created.preferences}
    />
  );
}

interface CreationResult {
  trip: Trip;
  generationError: string;
  preferences: TripPreferences;
}

// Zabezpieczenie przed podwójnym utworzeniem podróży (StrictMode uruchamia efekty dwukrotnie).
const creations = new Map<string, Promise<CreationResult>>();

/** Tworzy podróż z parametrów kreatora (POST /api/trips), opcjonalnie z planem wygenerowanym przez AI. */
async function createTripFromSearch(search: string): Promise<CreationResult> {
  const params = new URLSearchParams(search);
  // suggest=1 – użytkownik nie podał celu, kierunek dobiera Asystent AI
  const suggestDestination = params.get('ai') === '1' && params.get('suggest') === '1';
  let destination = suggestDestination ? '' : params.get('dest') || 'Kraków, Polska';
  const today = new Date().toISOString().split('T')[0];
  const startDate = params.get('start') || today;
  const endDate = params.get('end') || startDate;
  const urlBudget = parseFloat(params.get('budget') ?? '');
  const budget = urlBudget > 0 ? urlBudget : DEFAULT_TOTAL_BUDGET;
  const preferences: TripPreferences = {
    interests: (params.get('interests') ?? '').split(',').filter(Boolean),
    companion: params.get('companion') ?? undefined,
  };

  let lat = parseFloat(params.get('lat') ?? '');
  let lng = parseFloat(params.get('lng') ?? '');
  if (!suggestDestination && (!Number.isFinite(lat) || !Number.isFinite(lng))) {
    const place = await geocodeAddress(destination).catch(() => null);
    [lat, lng] = place ? [place.lat, place.lng] : DEFAULT_CENTER;
  }

  let days = generateTripDays(startDate, endDate);
  let generationError = '';
  let packingList: string[] = [];
  if (params.get('ai') === '1') {
    try {
      const plan = await generateTripPlan({
        destination: destination || undefined,
        destinationHint: params.get('hint') ?? undefined,
        transportMode: TRANSPORT_OPTIONS.find(t => t.id === params.get('transport'))?.id ?? 'any',
        startDate,
        endDate,
        budget,
        currency: DEFAULT_CURRENCY,
        pace: (['relaxed', 'balanced', 'intensive'] as const).find(p => p === params.get('pace')) ?? 'balanced',
        interests: preferences.interests,
        companion: preferences.companion,
        notes: params.get('notes') ?? undefined,
        lat: suggestDestination ? undefined : lat,
        lng: suggestDestination ? undefined : lng,
      });
      days = plan.days;
      destination = plan.destination;
      [lat, lng] = [plan.lat, plan.lng];
      packingList = plan.packingList;
    } catch (err) {
      generationError = err instanceof Error ? err.message : 'Nie udało się wygenerować planu.';
    }
  }
  if (!destination) {
    // Generowanie z propozycją kierunku nie powiodło się – zaczynamy od pustego planu w domyślnym miejscu
    destination = 'Kraków, Polska';
    [lat, lng] = DEFAULT_CENTER;
  }

  const trip = await createTrip({
    title: `Wyjazd: ${destination.split(',')[0]}`,
    location: destination,
    startDate,
    endDate,
    imageUrl: '',
    lat,
    lng,
    zoom: zoomForKind(params.get('kind')),
    budget,
    currency: DEFAULT_CURRENCY,
    days,
  });
  // Lista rzeczy zaproponowana przez AI (packingList z odpowiedzi /api/trips/generate)
  if (packingList.length > 0) {
    await savePackingItems(trip.id, packingList.map(text => ({ id: newId('p'), text, packed: false }))).catch(() => undefined);
  }
  return { trip, generationError, preferences };
}

function NewTripCreator({ search }: { search: string }) {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const wantsAi = new URLSearchParams(search).get('ai') === '1';
  const suggests = wantsAi && new URLSearchParams(search).get('suggest') === '1';
  const destination = (new URLSearchParams(search).get('dest') || '').split(',')[0];

  useEffect(() => {
    let cancelled = false;
    let creation = creations.get(search);
    if (!creation) {
      creation = createTripFromSearch(search);
      creations.set(search, creation);
      creation.finally(() => setTimeout(() => creations.delete(search), 5000));
    }
    creation
      .then(({ trip, generationError, preferences }) => {
        if (cancelled) return;
        const state: CreatedTripState = { generationError: generationError || undefined, preferences };
        navigate(`/planer/${encodeURIComponent(trip.id)}`, { replace: true, state });
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Nie udało się utworzyć podróży.');
      });
    return () => { cancelled = true; };
  }, [search, navigate]);

  return (
    <div className={PLANER_BG}>
      {error ? (
        <div role="alert" className="bg-white rounded-xl border border-stone-200 shadow-md p-6 max-w-sm w-full text-center">
          <p className="text-sm text-red-600">{error}</p>
          <Link to="/dashboard" className="inline-block mt-4 text-sm font-medium text-zinc-900 underline underline-offset-4">Wróć do listy podróży</Link>
        </div>
      ) : (
        <div role="status" aria-live="polite" className="bg-white rounded-xl border border-stone-200 shadow-md p-6 max-w-sm w-full text-center">
          <div className="mx-auto mb-4 w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center">
            <Sparkles className="w-6 h-6 text-emerald-600 animate-pulse" />
          </div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-900">{wantsAi ? 'Asystent AI układa Twój plan' : 'Tworzę podróż'}</h2>
          <p className="text-sm text-stone-500 mt-1">
            {suggests
              ? 'Wybieram kierunek pasujący do Twojego budżetu, terminu i zainteresowań, a potem układam trasę…'
              : wantsAi
                ? `Dobieram atrakcje w ${destination} i układam je w sensowną trasę…`
                : `Przygotowuję harmonogram wyjazdu do ${destination}…`}
          </p>
          <Loader2 className="w-5 h-5 text-stone-500 animate-spin mx-auto mt-4" />
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Obszar roboczy planera
// ============================================================================

const SAVE_LABELS: Record<Exclude<SaveStatus, 'idle'>, string> = {
  saving: 'Zapisywanie…',
  saved: 'Zapisano',
  error: 'Błąd zapisu',
};

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === 'idle') return null;
  return (
    <span
      role="status"
      className={`hidden md:flex items-center gap-1.5 text-xs ${status === 'error' ? 'text-red-600' : 'text-stone-500'}`}
      title={status === 'error' ? 'Zmiany nie zostały zapisane – spróbuj ponownie za chwilę.' : undefined}
    >
      {status === 'saving' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
      {status === 'saved' && <Check className="w-3.5 h-3.5 text-emerald-600" />}
      {status === 'error' && <CloudOff className="w-3.5 h-3.5" />}
      {SAVE_LABELS[status]}
    </span>
  );
}

interface PlanerWorkspaceProps {
  trip: Trip;
  initialBudget: TripBudget;
  initialPacking: PackingItem[];
  generationError?: string;
  preferences?: TripPreferences;
}

function PlanerWorkspace({ trip, initialBudget, initialPacking, generationError = '', preferences }: PlanerWorkspaceProps) {
  const tripDestination = trip.location;
  const tripTitle = trip.title;
  const currency = initialBudget.currency || trip.currency || DEFAULT_CURRENCY;
  const startDate: string | null = trip.startDate || null;
  const endDate: string | null = trip.endDate || null;

  const destLat = trip.lat;
  const destLng = trip.lng;
  const destZoom = trip.zoom;
  const hasDestCoords = Number.isFinite(destLat) && Number.isFinite(destLng);

  const [tripDays, setTripDays] = useState<TripDay[]>(() => {
    if (trip.days.length > 0) return trip.days;
    return generateTripDays(startDate, endDate);
  });

  const aiInterests = preferences?.interests ?? [];
  const aiCompanion = preferences?.companion;

  const [activeSection, setActiveSection] = useState<string>('d1');
  const [mapCenter, setMapCenter] = useState<[number, number]>(hasDestCoords ? [destLat, destLng] : DEFAULT_CENTER);
  const [mapZoom, setMapZoom] = useState(4);

  // Współrzędne celu z geokodowania (gdy nie przyszły w URL/mocku) – punkt odniesienia dla pogody.
  const [geocodedDest, setGeocodedDest] = useState<{ lat: number; lng: number } | null>(null);
  const weatherPoint = hasDestCoords ? { lat: destLat, lng: destLng } : geocodedDest;
  const { weather, isLoading: isWeatherLoading } = useTripWeather(weatherPoint?.lat ?? null, weatherPoint?.lng ?? null, startDate, endDate);
  // Kraj celu ze współrzędnych – działa dla dowolnego miejsca, niezależnie od wpisanej nazwy.
  const countryCode = useCountryCode(weatherPoint?.lat ?? null, weatherPoint?.lng ?? null);

  const [isMapVisible, setIsMapVisible] = useState(true);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);

  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<GeocodedPlace[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const placeRequestId = useRef(0);
  const searchBias = useRef<{ lat: number; lng: number; delta: number } | null>(null);

  const [clickedMapPoint, setClickedMapPoint] = useState<ClickedPoint | null>(null);

  const [totalBudget, setTotalBudget] = useState<number>(initialBudget.totalBudget);
  const [customBudgetItems, setCustomBudgetItems] = useState<BudgetItem[]>(initialBudget.fixedExpenses);

  const [packingItems, setPackingItems] = useState<PackingItem[]>(initialPacking);

  // Automatyczny zapis zmian: PUT …/days, …/budget, …/packing (backend albo tryb demo)
  const tripId = trip.id;
  const budgetPayload = useMemo<TripBudget>(
    () => ({ totalBudget, currency, fixedExpenses: customBudgetItems }),
    [totalBudget, currency, customBudgetItems],
  );
  const daysSave = useAutoSave(tripDays, (days) => saveTripDays(tripId, days));
  const budgetSave = useAutoSave(budgetPayload, (budget) => saveTripBudget(tripId, budget));
  const packingSave = useAutoSave(packingItems, (items) => savePackingItems(tripId, items));
  const saveStatus = combineSaveStatus(daysSave, budgetSave, packingSave);

  const isScheduleMode = activeSection.startsWith('d');

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Aktualnie przeciągana atrakcja (null, gdy przeciągamy dzień lub nic) + dzień-cel upuszczenia
  const [draggedItem, setDraggedItem] = useState<{ item: ScheduleItem; dayId: string } | null>(null);
  const [dropTargetDayId, setDropTargetDayId] = useState<string | null>(null);

  const moveScheduleItem = (fromDayId: string, itemId: string, toDayId: string) => {
    if (fromDayId === toDayId) return;
    setTripDays(prevDays => {
      const item = prevDays.find(d => d.id === fromDayId)?.items.find(i => i.id === itemId);
      if (!item || !prevDays.some(d => d.id === toDayId)) return prevDays;
      return prevDays.map(day => {
        if (day.id === fromDayId) return { ...day, items: day.items.filter(i => i.id !== itemId) };
        if (day.id === toDayId) return { ...day, items: [...day.items, item] };
        return day;
      });
    });
  };

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current;
    if (data?.type === 'item') {
      const dayId = String(data.dayId);
      const item = tripDays.find(d => d.id === dayId)?.items.find(i => i.id === event.active.id);
      setDraggedItem(item ? { item, dayId } : null);
    }
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (active.data.current?.type !== 'item') return;
    const isValidTarget = over?.data.current?.type === 'day' && over.id !== active.data.current.dayId;
    setDropTargetDayId(isValidTarget && over ? String(over.id) : null);
  };

  const handleDragCancel = () => {
    setDraggedItem(null);
    setDropTargetDayId(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setDraggedItem(null);
    setDropTargetDayId(null);
    if (!over) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    const activeType = active.data.current?.type;
    const overType = over.data.current?.type;

    // Atrakcja upuszczona na dzień w panelu bocznym → przenieś na koniec tego dnia
    if (activeType === 'item' && overType === 'day') {
      moveScheduleItem(String(active.data.current?.dayId), activeId, overId);
      return;
    }

    // Dzień przeciągnięty nad atrakcję (lub odwrotnie) – ignorujemy
    if (activeType !== overType) return;

    if (activeType === 'day') {
      if (activeId !== overId) {
        setTripDays((items) => {
          const oldIndex = items.findIndex(d => d.id === activeId);
          const newIndex = items.findIndex(d => d.id === overId);
          // Daty i numery są przypisane do pozycji w kalendarzu – po zmianie kolejności
          // dzień przejmuje datę i numer miejsca, na które trafił (treść planu jedzie razem z nim).
          const slots = [...items].map(d => d.date).sort();
          return arrayMove(items, oldIndex, newIndex).map((day, i) => ({ ...day, date: slots[i] ?? day.date, dayNumber: i + 1 }));
        });
      }
      return;
    }

    setTripDays((items) => {
      return items.map(day => {
        if (day.id === activeSection) {
          const oldIndex = day.items.findIndex(i => i.id === activeId);
          const newIndex = day.items.findIndex(i => i.id === overId);
          if (oldIndex !== -1 && newIndex !== -1) {
            return { ...day, items: arrayMove(day.items, oldIndex, newIndex) };
          }
        }
        return day;
      });
    });
  };

  useEffect(() => {
    if (hasDestCoords) {
      // Celowe: ustawienie widoku mapy po zmianie współrzędnych celu podróży.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMapCenter([destLat, destLng]);
      setMapZoom(destZoom);
      searchBias.current = { lat: destLat, lng: destLng, delta: biasDeltaForZoom(destZoom) };
      return;
    }

    if (!tripDestination) return;
    let cancelled = false;
    geocodeAddress(tripDestination)
      .then((place) => {
        if (cancelled || !place) return;
        const zoom = place.kind === 'country' ? 5 : 11;
        setGeocodedDest({ lat: place.lat, lng: place.lng });
        setMapCenter([place.lat, place.lng]);
        setMapZoom(zoom);
        searchBias.current = { lat: place.lat, lng: place.lng, delta: biasDeltaForZoom(zoom) };
      })
      .catch(console.error);
    return () => { cancelled = true; };
  }, [hasDestCoords, destLat, destLng, destZoom, tripDestination]);

  const handleSearchPlace = (query: string) => {
    setPlaceQuery(query);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    const requestId = ++placeRequestId.current;
    
    if (query.trim().length < 3) {
      setPlaceResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    searchTimeout.current = setTimeout(async () => {
      try {
        const results = await searchPlaces(query, { limit: 6, bias: searchBias.current });
        if (requestId !== placeRequestId.current) return;
        setPlaceResults(results);
      } catch {
        if (requestId === placeRequestId.current) setPlaceResults([]);
      } finally {
        if (requestId === placeRequestId.current) setIsSearching(false);
      }
    }, 500);
  };

  const addItemToActiveDay = (placeName: string, lat: number, lng: number) => {
    if (!activeSection.startsWith('d')) return; 
    
    const newItem: ScheduleItem = {
      id: newId('i'),
      title: placeName,
      time: '12:00',
      type: 'activity',
      lat,
      lng,
      cost: 0
    };

    setTripDays(prevDays => prevDays.map(day => {
      if (day.id === activeSection) {
        return { ...day, items: [...day.items, newItem] };
      }
      return day;
    }));
  };

  const handleAddPlaceFromSearch = (place: GeocodedPlace) => {
    const { lat, lng } = place;
    if (isNaN(lat) || isNaN(lng)) return;

    const placeName = place.displayName ? place.name : 'Wybrane miejsce';
    addItemToActiveDay(placeName, lat, lng);
    setPlaceQuery('');
    setPlaceResults([]);
    setMapCenter([lat, lng]);
    setMapZoom(15); 
  };

  const handleMapClick = async (lat: number, lng: number) => {
    if (!activeSection.startsWith('d')) return; 
    setClickedMapPoint({ lat, lng, name: '', isLoading: true });

    try {
      const placeName = await reverseGeocode(lat, lng);
      setClickedMapPoint({ lat, lng, name: placeName, isLoading: false });
    } catch {
      setClickedMapPoint({ lat, lng, name: 'Wybrana lokalizacja', isLoading: false });
    }
  };

  const handleAddClickedPointToPlan = () => {
    if (clickedMapPoint && !clickedMapPoint.isLoading) {
      addItemToActiveDay(clickedMapPoint.name, clickedMapPoint.lat, clickedMapPoint.lng);
      setClickedMapPoint(null);
    }
  };

  const updateScheduleItem = (dayId: string, itemId: string, changes: ScheduleItemChanges) => {
    setTripDays(prevDays => prevDays.map(day => {
      if (day.id === dayId) {
        return {
          ...day,
          items: day.items.map(item => item.id === itemId ? { ...item, ...changes } : item)
        };
      }
      return day;
    }));
  };

  const deleteScheduleItem = (dayId: string, itemId: string) => {
    setTripDays(prevDays => prevDays.map(day => {
      if (day.id === dayId) {
        return { ...day, items: day.items.filter(item => item.id !== itemId) };
      }
      return day;
    }));
  };

  const applyReorderedItems = (dayId: string, items: ScheduleItem[]) => {
    setTripDays(prevDays => prevDays.map(day => day.id === dayId ? { ...day, items } : day));
  };

  const addItemsToDay = (dayId: string, items: ScheduleItem[]) => {
    setTripDays(prevDays => prevDays.map(day => {
      if (day.id !== dayId) return day;
      const known = new Set(day.items.map(i => i.id));
      return { ...day, items: [...day.items, ...items.filter(i => !known.has(i.id))] };
    }));
  };

  const renameDay = (dayId: string, title: string) => {
    setTripDays(prevDays => prevDays.map(day => day.id === dayId ? { ...day, customTitle: title } : day));
  };

  const changeDayColor = (dayId: string, color: string) => {
    setTripDays(prevDays => prevDays.map(day => {
      if (day.id === dayId) {
        return { ...day, color };
      }
      return day;
    }));
  };

  const togglePackingItem = (id: string) => setPackingItems(items => items.map(item => item.id === id ? { ...item, packed: !item.packed } : item));
  const deletePackingItem = (id: string) => setPackingItems(items => items.filter(item => item.id !== id));
  const addPackingItem = (text: string) => setPackingItems(items => [...items, { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text, packed: false }]);
  const loadPackingSuggestions = () => suggestPackingItems({
    destination: tripDestination,
    countryCode: countryCode ?? null,
    daysCount: tripDays.length,
    weather,
    interests: aiInterests,
    companion: aiCompanion,
  });

  // ZBIERAMY WSZYSTKIE PINEZKI ZE WSZYSTKICH DNI DO WYŚWIETLENIA NA MAPIE
  const allMapPlaces: Place[] = tripDays.flatMap(day =>
    day.items.map(item => ({
      id: item.id,
      name: item.title,
      displayName: `${item.time} - ${item.title} (${day.customTitle || `Dzień ${day.dayNumber}`})`,
      lat: item.lat,
      lng: item.lng,
      color: day.color || DEFAULT_PIN_COLOR
    }))
  );

  const currentDay = tripDays.find(d => d.id === activeSection);

  // Linia trasy aktywnego dnia (kolejność punktów = kolejność w harmonogramie)
  const activeRoute: MapRoute | null = isScheduleMode && currentDay && currentDay.items.length > 1
    ? { points: currentDay.items.map((i): [number, number] => [i.lat, i.lng]), color: currentDay.color || DEFAULT_PIN_COLOR }
    : null;

  // Kontekst podróży przekazywany do Asystenta (z bieżącym stanem dni)
  const assistantTrip: Trip = {
    id: trip.id,
    title: tripTitle,
    location: tripDestination,
    startDate: startDate ?? '',
    endDate: endDate ?? '',
    status: trip.status,
    imageUrl: trip.imageUrl,
    lat: hasDestCoords ? destLat : mapCenter[0],
    lng: hasDestCoords ? destLng : mapCenter[1],
    zoom: destZoom,
    budget: totalBudget,
    currency,
    days: tripDays,
  };

  // Funkcja centrowania mapy na wybranej atrakcji po kliknięciu
  const handleFocusOnMap = (lat: number, lng: number) => {
    if (!isNaN(lat) && !isNaN(lng)) {
      setMapCenter([lat, lng]);
      setMapZoom(15); // Dokładne przybliżenie na atrakcję
    }
  };

  return (
    <div className="h-screen flex flex-col bg-[#FAF9F6] overflow-hidden font-sans text-zinc-900">
      
      <AppHeader
        layout="workspace"
        backTo="/dashboard"
        title={tripTitle}
        subtitle={<span className="flex items-center gap-1"><MapPin className="w-3 h-3 text-emerald-600" /> {tripDestination}</span>}
        actions={
          <>
            <SaveIndicator status={saveStatus} />
            <Button
              variant={isAssistantOpen ? 'primary' : 'secondary'}
              size="sm"
              aria-pressed={isAssistantOpen}
              onClick={() => setIsAssistantOpen(open => !open)}
            >
              <Sparkles className="w-4 h-4" />
              <span className="hidden sm:block">Asystent AI</span>
            </Button>
          </>
        }
      />

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragOver={handleDragOver} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
        {/* Overlay, bo oś czasu ma overflow i przycięłaby przeciąganą kartę nad panelem bocznym */}
        <DragOverlay dropAnimation={null}>
          {draggedItem && (
            <div className="px-3 py-2 rounded-lg bg-white shadow-lg border border-stone-300 text-sm cursor-grabbing">
              <div className="font-medium text-zinc-900">{draggedItem.item.title}</div>
              <div className="text-xs text-stone-500 tabular-nums">{draggedItem.item.time}</div>
            </div>
          )}
        </DragOverlay>
        {/* min-h-0: bez tego wiersz rośnie do wysokości treści i kolumny (panel dni, treść) nie przewijają się */}
        <div className="flex-1 min-h-0 flex overflow-clip relative">

          <PlanerSidebar
            dropTargetDayId={dropTargetDayId}
            isDraggingItem={!!draggedItem}
            tripDays={tripDays}
            activeSection={activeSection}
            setActiveSection={setActiveSection}
            onFocusOnMap={handleFocusOnMap}
          />

          <div className="flex-1 bg-[#FAF9F6] flex flex-col h-full min-w-[400px] relative z-20 overflow-x-hidden">
            <div className="flex-1 flex flex-col overflow-y-auto overflow-x-hidden relative">
              {generationError && (
                <div role="alert" className="m-3 mb-0 p-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg shrink-0">
                  {generationError} Możesz zaplanować podróż ręcznie.
                </div>
              )}

              {isScheduleMode && (
                <div className="p-3 border-b border-stone-200 bg-white shrink-0 relative">
                  <Input
                    type="text"
                    aria-label="Szukaj miejsc"
                    icon={isSearching ? <Loader2 className="text-stone-500 animate-spin" /> : <Search />}
                    value={placeQuery}
                    onChange={(e) => handleSearchPlace(e.target.value)}
                    placeholder="Szukaj miejsc lub dodawaj je klikając na mapie..."
                  />

                  {placeResults.length > 0 && placeQuery.trim() !== '' && (
                    <div className={`absolute top-full left-3 right-3 mt-1 bg-white rounded-lg shadow-md border border-stone-200 overflow-hidden max-h-[300px] overflow-y-auto ${LAYER.dropdown}`}>
                      {placeResults.map((place) => (
                        <button
                          key={place.id}
                          onClick={() => handleAddPlaceFromSearch(place)}
                          className="w-full text-left px-4 py-3 border-b border-stone-100 last:border-0 hover:bg-stone-50 transition-colors flex items-start gap-3 group cursor-pointer"
                        >
                          <div className="bg-stone-100 p-1.5 rounded-md text-stone-500 group-hover:text-emerald-600 transition-colors mt-0.5 shrink-0">
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="font-medium text-zinc-900 text-sm">
                              {place.name}
                            </div>
                            <div className="text-xs text-stone-500 mt-0.5 line-clamp-1">
                              {place.displayName}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex-1 p-5">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeSection}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="h-full"
                  >
                    {activeSection === 'overview' ? (
                      <OverviewView 
                        tripTitle={tripTitle} 
                        destination={tripDestination} 
                        startDate={startDate ?? ''}
                        endDate={endDate ?? ''}
                        totalDays={tripDays.length}
                        totalBudget={totalBudget}
                        currency={currency}
                        customItems={customBudgetItems}
                        scheduleItems={tripDays.flatMap(day => day.items)}
                        packingItemsCount={packingItems.length}
                        packedItemsCount={packingItems.filter(i => i.packed).length}
                        days={tripDays}
                        onSelectDay={setActiveSection}
                        weather={weather}
                        isWeatherLoading={isWeatherLoading}
                      />
                    ) : activeSection === 'local-info' ? (
                      <LocalInfoView destination={tripDestination} countryCode={countryCode} timeZone={weather?.timezone} travelDate={startDate} />
                    ) : activeSection === 'flights-hotel' ? (
                      <FlightsAndHotelView customItems={customBudgetItems} setCustomItems={setCustomBudgetItems} currency={currency} />
                    ) : activeSection === 'budget' ? (
                      <BudgetView currency={currency} budget={totalBudget} setBudget={setTotalBudget} customItems={customBudgetItems} setCustomItems={setCustomBudgetItems} scheduleItems={tripDays.flatMap(day => day.items)} />
                    ) : activeSection === 'packing' ? (
                      <PackingView items={packingItems} onToggle={togglePackingItem} onDelete={deletePackingItem} onAdd={addPackingItem} loadSuggestions={loadPackingSuggestions} />
                    ) : activeSection.startsWith('d') && currentDay ? (
                      <DayScheduleView
                        key={currentDay.id}
                        day={currentDay}
                        otherDays={tripDays.filter(d => d.id !== currentDay.id).map(d => ({ id: d.id, label: `${d.customTitle || `Dzień ${d.dayNumber}`} (${d.date})` }))}
                        onMoveItem={moveScheduleItem}
                        currency={currency}
                        onFocusOnMap={handleFocusOnMap}
                        onUpdateItem={updateScheduleItem}
                        onDeleteItem={deleteScheduleItem}
                        onRenameDay={renameDay}
                        onChangeColor={changeDayColor}
                        weather={weather?.byDate[currentDay.date]}
                        weatherSource={weather?.source}
                      />
                    ) : null}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {isScheduleMode && (
              <button onClick={() => setIsMapVisible(!isMapVisible)} aria-label={isMapVisible ? "Ukryj mapę" : "Pokaż mapę"} className={`absolute right-[-14px] top-1/2 -translate-y-1/2 ${LAYER.floating} bg-white border border-stone-200 shadow-sm p-1.5 rounded-full text-stone-500 hover:text-zinc-900 hover:border-stone-300 transition-colors cursor-pointer`} title={isMapVisible ? "Ukryj mapę" : "Pokaż mapę"}>
                {isMapVisible ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
              </button>
            )}
          </div>

          <AnimatePresence initial={false}>
            {isScheduleMode && isMapVisible && (
              <motion.div initial={{ width: 0, minWidth: 0, opacity: 0 }} animate={{ width: '45%', minWidth: '380px', opacity: 1 }} exit={{ width: 0, minWidth: 0, opacity: 0 }} transition={{ duration: 0.3, ease: "easeInOut" }} className="border-l border-stone-200 relative bg-stone-200 shrink-0 z-10 overflow-hidden h-full flex flex-col">
                <div className="w-full h-full min-w-[380px]">
                  <TravelMap
                    route={activeRoute}
                    places={allMapPlaces}
                    visitedPlaces={[]} 
                    onTogglePlace={() => {}} 
                    className="w-full h-full" 
                    center={mapCenter} 
                    zoom={mapZoom} 
                    isPlannerMode={true} 
                    onMapClick={handleMapClick} 
                    clickedPoint={clickedMapPoint} 
                    onAddClickedPoint={handleAddClickedPointToPlan} 
                    onCloseClickedPoint={() => setClickedMapPoint(null)} 
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AssistantDrawer
            isOpen={isAssistantOpen}
            onClose={() => setIsAssistantOpen(false)}
            trip={assistantTrip}
            activeDay={currentDay}
            onApplyReorder={applyReorderedItems}
            onAddItems={addItemsToDay}
          />
        </div>
      </DndContext>
    </div>
  );
}