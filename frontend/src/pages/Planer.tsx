import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useLocation, useNavigate, Navigate, Link } from 'react-router-dom';
import { MapPin, Search, Loader2, Plus, Sparkles, Check, CloudOff, Info, TriangleAlert, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// DND-KIT IMPORTS
import { DndContext, DragOverlay, closestCenter, pointerWithin, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragOverEvent, type DragStartEvent } from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';

import { TravelMap, type MapRoute } from '../components/TravelMap';
import { AssistantDrawer } from '../components/planer/AssistantDrawer';
import { AppHeader } from '../components/AppHeader';
import { DayTabs, SectionTabs, type PlanerSection } from '../components/planer/PlanerNav';
import { DayScheduleView } from '../components/planer/DayScheduleView';
import { estimateLeg, estimateStay, formatTime, parseTime, retimeAfterReorder } from '../lib/schedule';
import { chooseProfile, type RouteMode } from '../lib/routing';
import { PackingView } from '../components/planer/PackingView';
import { Button, IconButton, Input, SheetHandle, cx } from '../components/ui';
import { SHEET_HEIGHT, useBottomSheet } from '../hooks/useBottomSheet';
import { LAYER } from '../lib/layers';
import { OverviewView } from './OverviewView';
import { BudgetView } from './BudgetView';
import { FlightsAndHotelView } from './FlightsAndHotelView';
import { LocalInfoView } from './LocalInfoView';
import { useTripWeather } from '../hooks/useTripWeather';
import { useCountryCode } from '../hooks/useCountryCode';
import { useStreetRoute } from '../hooks/useStreetRoute';
import { useRouteMode } from '../hooks/useRouteMode';
import type { MapPoi } from '../lib/mapPoi';
import { suggestPackingItems } from '../services/tripInfoApi';
import { getTripAiInfo, saveTripAiInfo } from '../services/tripAiInfo';
import { planBudgetOverrun } from '../lib/budget';
import { createTrip, getPackingItems, getTrip, getTripBudget, savePackingItems, saveTripBudget, saveTripDays } from '../services/tripsApi';
import { ApiError } from '../services/apiClient';
import { combineSaveStatus, useAutoSave, type SaveStatus } from '../hooks/useAutoSave';
import { DEFAULT_CENTER, DEFAULT_CURRENCY, DEFAULT_PIN_COLOR, DEFAULT_TOTAL_BUDGET } from '../lib/constants';
import { generateTripDays } from '../lib/dates';
import { newId } from '../lib/ids';
import { biasDeltaForZoom, geocodeAddress, reverseGeocode, searchPlaces, zoomForKind } from '../lib/geocoding';
import { TRANSPORT_OPTIONS, generateTripPlan, type GeneratedTripPlan } from '../services/assistantApi';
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
  /** Uwagi po kontroli współrzędnych z AI (poprawione / pominięte punkty). */
  notices?: string[];
  /** true – plan tej podróży wygenerowało AI (sprawdzamy wtedy, czy mieści się w budżecie). */
  aiGenerated?: boolean;
}

interface LoadedTrip {
  trip: Trip;
  budget: TripBudget;
  packing: PackingItem[];
}

/** Przybliżenie mapy dobrane do rozpiętości punktów dnia (w stopniach). */
const zoomForSpan = (span: number): number => {
  const steps: [number, number][] = [[0.01, 15], [0.03, 14], [0.06, 13], [0.12, 12], [0.25, 11], [0.5, 10], [1, 9], [2, 8], [4, 7]];
  return steps.find(([max]) => span < max)?.[1] ?? 6;
};

/**
 * Wykrywanie celu upuszczenia: atrakcja trafia na dzień w pasku, gdy KURSOR jest nad zakładką dnia
 * (karta atrakcji jest szeroka – jej środek mijałby pasek). W pozostałych przypadkach – najbliższy środek.
 */
const planerCollisions: CollisionDetection = (args) => {
  if (args.active.data.current?.type === 'item') {
    const dayHits = pointerWithin(args).filter((hit) => hit.data?.droppableContainer?.data.current?.type === 'day');
    if (dayHits.length > 0) return dayHits;
  }
  return closestCenter(args);
};

/** Środek i przybliżenie mapy obejmujące wszystkie punkty dnia (null, gdy dzień jest pusty). */
const dayFocus = (day: TripDay | undefined): { center: [number, number]; zoom: number } | null => {
  const points = day?.items.filter(i => Number.isFinite(i.lat) && Number.isFinite(i.lng)) ?? [];
  if (points.length === 0) return null;
  const lats = points.map(i => i.lat);
  const lngs = points.map(i => i.lng);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  return {
    center: [(minLat + maxLat) / 2, (minLng + maxLng) / 2],
    zoom: zoomForSpan(Math.max(maxLat - minLat, maxLng - minLng)),
  };
};

/**
 * Godzina dla punktu dopisywanego na koniec dnia: ostatni punkt + jego szacowany pobyt + dojazd.
 * Pusty dzień zaczyna się o 9:00.
 */
const nextFreeTime = (items: ScheduleItem[], next: { title: string; lat: number; lng: number }, mode: RouteMode = 'auto'): string => {
  const last = items[items.length - 1];
  if (!last) return '09:00';
  const leg = estimateLeg(last, next, chooseProfile([last, next], mode));
  const minutes = Math.ceil((parseTime(last.time) + estimateStay(last.title) + leg.minutes) / 5) * 5;
  return formatTime(minutes);
};

const PLANER_BG = 'h-screen flex items-center justify-center bg-stone-50 px-4';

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
      notices={created.notices}
      aiGenerated={created.aiGenerated}
    />
  );
}

interface CreationResult {
  trip: Trip;
  generationError: string;
  preferences: TripPreferences;
  notices: string[];
  aiGenerated: boolean;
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
  let aiPlan: GeneratedTripPlan | null = null;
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
        destinationKind: suggestDestination ? null : params.get('kind'),
      });
      aiPlan = plan;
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
  // Treści z AI, których backend nie zapisuje przy podróży: opis celu, szacowany koszt, informacje lokalne
  if (aiPlan) {
    saveTripAiInfo(trip.id, {
      summary: aiPlan.summary || undefined,
      estimatedCost: aiPlan.estimatedCost ?? undefined,
      localInfo: aiPlan.localInfo ?? undefined,
    });
  }
  return { trip, generationError, preferences, notices: aiPlan?.warnings ?? [], aiGenerated: aiPlan !== null };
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
      .then(({ trip, generationError, preferences, notices, aiGenerated }) => {
        if (cancelled) return;
        const state: CreatedTripState = {
          generationError: generationError || undefined,
          preferences,
          notices: notices.length > 0 ? notices : undefined,
          aiGenerated: aiGenerated || undefined,
        };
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
  notices?: string[];
  aiGenerated?: boolean;
}

const NO_NOTICES: string[] = [];

function PlanerWorkspace({ trip, initialBudget, initialPacking, generationError = '', preferences, notices = NO_NOTICES, aiGenerated = false }: PlanerWorkspaceProps) {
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

  const [activeSection, setActiveSection] = useState<string>(() => tripDays[0]?.id ?? 'overview');
  const [lastDayId, setLastDayId] = useState<string | null>(() => tripDays[0]?.id ?? null);
  // Widok startowy: punkty pierwszego dnia (gdy są), inaczej cel podróży
  const [firstDayFocus] = useState(() => dayFocus(tripDays[0]));
  const [mapCenter, setMapCenter] = useState<[number, number]>(firstDayFocus?.center ?? (hasDestCoords ? [destLat, destLng] : DEFAULT_CENTER));
  const [mapZoom, setMapZoom] = useState(firstDayFocus?.zoom ?? 4);

  // Współrzędne celu z geokodowania (gdy nie przyszły w URL/mocku) – punkt odniesienia dla pogody.
  const [geocodedDest, setGeocodedDest] = useState<{ lat: number; lng: number } | null>(null);
  const weatherPoint = hasDestCoords ? { lat: destLat, lng: destLng } : geocodedDest;
  const { weather, isLoading: isWeatherLoading } = useTripWeather(weatherPoint?.lat ?? null, weatherPoint?.lng ?? null, startDate, endDate);
  // Kraj celu ze współrzędnych – działa dla dowolnego miejsca, niezależnie od wpisanej nazwy.
  const countryCode = useCountryCode(weatherPoint?.lat ?? null, weatherPoint?.lng ?? null);

  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const sheet = useBottomSheet('half');

  // Treści z AI zapamiętane przy tej podróży (opis celu, szacowany koszt)
  const [aiInfo] = useState(() => getTripAiInfo(trip.id));
  // Komunikaty po wygenerowaniu planu: uwagi z kontroli współrzędnych i przekroczenie budżetu
  const [openNotices, setOpenNotices] = useState(notices);
  const [budgetOverrun, setBudgetOverrun] = useState(() =>
    aiGenerated ? planBudgetOverrun(initialBudget.totalBudget, trip.days.flatMap(d => d.items), aiInfo?.estimatedCost) : null,
  );
  const [assistantDraft, setAssistantDraft] = useState<{ id: number; text: string } | null>(null);
  const askForCheaperPlan = () => {
    if (!budgetOverrun) return;
    setAssistantDraft({ id: Date.now(), text: `Plan przekracza budżet o ${budgetOverrun.over} ${currency}. Zaproponuj tańsze zamienniki dla tego dnia.` });
    setIsAssistantOpen(true);
    setBudgetOverrun(null);
  };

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

  // Tryb planu dnia = aktywna sekcja to jeden z dni (id dni z backendu nie muszą zaczynać się od „d”)
  const isScheduleMode = tripDays.some(d => d.id === activeSection);

  const sensors = useSensors(
    // Mysz: przeciąganie po przesunięciu o 5 px. Dotyk: po przytrzymaniu palca (250 ms) – zwykłe
    // przesunięcie palcem dalej przewija pasek dni i listę punktów.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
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
        if (day.id === toDayId) return { ...day, items: [...day.items, { ...item, time: nextFreeTime(day.items, item) }] };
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
            const reordered = arrayMove(day.items, oldIndex, newIndex);
            return { ...day, items: retimeAfterReorder(day.items, reordered, streetRoute.route, routeMode) };
          }
        }
        return day;
      });
    });
  };

  useEffect(() => {
    if (hasDestCoords) {
      if (!firstDayFocus) {
        // Celowe: ustawienie widoku mapy po zmianie współrzędnych celu podróży (gdy pierwszy dzień jest pusty).
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setMapCenter([destLat, destLng]);
        setMapZoom(destZoom);
      }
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
  }, [hasDestCoords, destLat, destLng, destZoom, tripDestination, firstDayFocus]);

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
    if (!isScheduleMode) return;

    const target = tripDays.find(d => d.id === activeSection);
    const newItem: ScheduleItem = {
      id: newId('i'),
      title: placeName,
      time: nextFreeTime(target?.items ?? [], { title: placeName, lat, lng }, routeMode),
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

  const handleMapClick = async (lat: number, lng: number, poi: MapPoi | null) => {
    if (!isScheduleMode) return;
    // Kliknięta atrakcja z mapy (np. Sukiennice) – jej nazwa i dokładne położenie, bez zgadywania adresu
    if (poi) {
      setClickedMapPoint({ lat: poi.lat, lng: poi.lng, name: poi.name, isLoading: false });
      return;
    }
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
  // Trasa dnia po ulicach (serwis tras); do czasu odpowiedzi albo przy błędzie – linia prosta jak dotąd
  // Pieszo / autem / automatycznie – wybór użytkownika dla aktywnego dnia (zapisywany lokalnie)
  const [routeMode, setRouteMode] = useRouteMode(tripId, isScheduleMode && currentDay ? currentDay.date : null);
  const streetRoute = useStreetRoute(isScheduleMode && currentDay ? currentDay.items : [], routeMode);
  const activeRoute: MapRoute | null = isScheduleMode && currentDay && currentDay.items.length > 1
    ? streetRoute.route
      ? { points: streetRoute.route.path, color: currentDay.color || DEFAULT_PIN_COLOR, followsStreets: true }
      : { points: currentDay.items.map((i): [number, number] => [i.lat, i.lng]), color: currentDay.color || DEFAULT_PIN_COLOR }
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

  // Wybór dnia: przełącza plan i ustawia mapę tak, żeby było widać wszystkie punkty dnia
  const focusDay = (day: TripDay | undefined) => {
    const focus = dayFocus(day);
    if (!focus) return;
    setMapCenter(focus.center);
    setMapZoom(focus.zoom);
  };

  const selectDay = (dayId: string) => {
    setActiveSection(dayId);
    setLastDayId(dayId);
    setClickedMapPoint(null);
    focusDay(tripDays.find(d => d.id === dayId));
  };

  // Z osi czasu w Przeglądzie: otwórz plan dnia i pokaż wybrany punkt na mapie
  const openItemInDay = (dayId: string, item: ScheduleItem) => {
    setActiveSection(dayId);
    setLastDayId(dayId);
    setClickedMapPoint(null);
    handleFocusOnMap(item.lat, item.lng);
  };

  const selectSection = (section: PlanerSection) => {
    if (section !== 'plan') {
      setActiveSection(section);
      if (sheet.snap === 'peek') sheet.setSnap('half');
      return;
    }
    const dayId = lastDayId && tripDays.some(d => d.id === lastDayId) ? lastDayId : tripDays[0]?.id;
    if (dayId) selectDay(dayId);
  };

  // Gdzie na mapie jest wolne miejsce: desktop – na prawo od panelu planu; telefon – nad dolnym arkuszem
  const isDesktop = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
  const mapViewOffset: [number, number] = isDesktop ? [243, 0] : [0, -Math.round(window.innerHeight * 0.2)];

  const navSection: PlanerSection = isScheduleMode ? 'plan' : (activeSection as PlanerSection);

  return (
    <div className="h-[100dvh] flex flex-col bg-stone-50 overflow-hidden font-sans text-zinc-900">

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
              // na telefonie widać samą ikonę – nazwa dla czytników ekranu i podpowiedź
              aria-label="Asystent AI"
              title="Asystent AI"
              onClick={() => setIsAssistantOpen(open => !open)}
            >
              <Sparkles className="w-4 h-4" />
              <span className="hidden sm:block">Asystent AI</span>
            </Button>
          </>
        }
      />

      <DndContext sensors={sensors} collisionDetection={planerCollisions} onDragStart={handleDragStart} onDragOver={handleDragOver} onDragEnd={handleDragEnd} onDragCancel={handleDragCancel}>
        {/* Overlay, bo lista punktów ma overflow i przycięłaby przeciąganą kartę nad paskiem dni */}
        <DragOverlay dropAnimation={null}>
          {draggedItem && (
            <div className="px-3.5 py-2 rounded-2xl bg-white shadow-float border border-emerald-200 text-sm cursor-grabbing">
              <div className="font-semibold text-zinc-900">{draggedItem.item.title}</div>
              <div className="text-xs text-stone-500 tabular-nums">{draggedItem.item.time} · upuść na dzień w pasku u góry</div>
            </div>
          )}
        </DragOverlay>

        {/* MAPA NA CAŁY EKRAN + PŁYWAJĄCE PANELE */}
        <div className="relative flex-1 min-h-0">
          <TravelMap
            route={activeRoute}
            places={allMapPlaces}
            visitedPlaces={[]}
            onTogglePlace={() => {}}
            className="absolute inset-0 w-full h-full"
            center={mapCenter}
            zoom={mapZoom}
            viewOffset={mapViewOffset}
            isPlannerMode={true}
            onMapClick={handleMapClick}
            clickedPoint={clickedMapPoint}
            onAddClickedPoint={handleAddClickedPointToPlan}
            onCloseClickedPoint={() => setClickedMapPoint(null)}
          />

          {/* PANEL PLANU – wąski przy planie dnia, szerszy przy budżecie, lotach itd. (mapa zostaje obok) */}
          <section
            aria-label="Plan podróży"
            className={cx(
              'absolute flex flex-col bg-white/95 backdrop-blur-md shadow-float border border-stone-200/70',
              'transition-[width,height] duration-300 ease-out',
              // telefon: dolny arkusz (3 wysokości); desktop: pływający panel po lewej na całą wysokość
              'inset-x-0 bottom-0 rounded-t-3xl border-b-0',
              SHEET_HEIGHT[sheet.snap],
              'lg:inset-x-auto lg:left-4 lg:top-4 lg:bottom-4 lg:rounded-3xl lg:border-b',
              isScheduleMode ? 'lg:w-[470px]' : 'lg:w-[min(880px,calc(100%-2rem))]',
              LAYER.floating,
            )}
          >
            <SheetHandle snap={sheet.snap} handleProps={sheet.handleProps} label="Plan podróży" />
            <div className="p-3 pt-0 lg:pt-3 pb-2 shrink-0 space-y-2.5">
              <SectionTabs active={navSection} onSelect={selectSection} />

              {isScheduleMode && (
                <>
                  <DayTabs
                    days={tripDays}
                    activeDayId={currentDay?.id ?? null}
                    onSelect={selectDay}
                    dropTargetDayId={dropTargetDayId}
                    isDraggingItem={!!draggedItem}
                  />

                  <div className="relative">
                    <Input
                      type="text"
                      aria-label="Szukaj miejsc"
                      icon={isSearching ? <Loader2 className="text-emerald-600 animate-spin" /> : <Search />}
                      value={placeQuery}
                      onChange={(e) => handleSearchPlace(e.target.value)}
                      placeholder="Dodaj miejsce: wpisz nazwę albo kliknij na mapie…"
                      className="rounded-full bg-stone-50"
                    />

                    {placeResults.length > 0 && placeQuery.trim() !== '' && (
                      <div className={`absolute top-full inset-x-0 mt-2 bg-white rounded-2xl shadow-float border border-stone-200 overflow-hidden max-h-[300px] overflow-y-auto ${LAYER.dropdown}`}>
                        {placeResults.map((place) => (
                          <button
                            key={place.id}
                            onClick={() => handleAddPlaceFromSearch(place)}
                            className="w-full text-left px-4 py-3 border-b border-stone-100 last:border-0 hover:bg-emerald-50 transition-colors flex items-start gap-3 group cursor-pointer"
                          >
                            <div className="bg-emerald-50 p-1.5 rounded-xl text-emerald-700 mt-0.5 shrink-0 group-hover:bg-white">
                              <Plus className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold text-zinc-900 text-sm">{place.name}</div>
                              <div className="text-xs text-stone-500 mt-0.5 line-clamp-1">{place.displayName}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {generationError && (
              <div role="alert" className="mx-3 mb-2 p-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl shrink-0">
                {generationError} Możesz zaplanować podróż ręcznie.
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 pb-4 pt-2">
              {/* Komunikaty po wygenerowaniu planu przez AI – przewijają się razem z treścią panelu */}
              {budgetOverrun && (
                <div role="alert" className="mb-3 p-3 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl">
                  <div className="flex items-start gap-2">
                    <TriangleAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <p className="flex-1 min-w-0">
                      Plan od AI kosztuje ok. <strong className="font-semibold tabular-nums">{budgetOverrun.planned} {currency}</strong> – o{' '}
                      <strong className="font-semibold tabular-nums">{budgetOverrun.over} {currency}</strong> więcej niż budżet ({initialBudget.totalBudget} {currency}).
                    </p>
                    <IconButton label="Zamknij ostrzeżenie o budżecie" onClick={() => setBudgetOverrun(null)} className="-m-1"><X className="w-4 h-4" /></IconButton>
                  </div>
                  <Button variant="secondary" size="sm" onClick={askForCheaperPlan} className="mt-2.5">
                    <Sparkles className="w-3.5 h-3.5" /> Zapytaj asystenta o tańszy plan
                  </Button>
                </div>
              )}

              {openNotices.length > 0 && (
                <div role="status" className="mb-3 p-3 text-sm text-sky-900 bg-sky-50 border border-sky-200 rounded-xl">
                  <div className="flex items-start gap-2">
                    <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="font-semibold">Sprawdziliśmy lokalizacje z planu AI</p>
                      {openNotices.map(note => <p key={note}>{note}</p>)}
                    </div>
                    <IconButton label="Zamknij uwagi o lokalizacjach" onClick={() => setOpenNotices(NO_NOTICES)} className="-m-1"><X className="w-4 h-4" /></IconButton>
                  </div>
                </div>
              )}

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeSection}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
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
                      onSelectDay={selectDay}
                      onOpenItem={openItemInDay}
                      weather={weather}
                      isWeatherLoading={isWeatherLoading}
                      aiSummary={aiInfo?.summary}
                    />
                  ) : activeSection === 'local-info' ? (
                    <LocalInfoView destination={tripDestination} tripId={tripId} countryCode={countryCode} timeZone={weather?.timezone} travelDate={startDate} />
                  ) : activeSection === 'flights-hotel' ? (
                    <FlightsAndHotelView customItems={customBudgetItems} setCustomItems={setCustomBudgetItems} currency={currency} />
                  ) : activeSection === 'budget' ? (
                    <BudgetView currency={currency} budget={totalBudget} setBudget={setTotalBudget} customItems={customBudgetItems} setCustomItems={setCustomBudgetItems} scheduleItems={tripDays.flatMap(day => day.items)} />
                  ) : activeSection === 'packing' ? (
                    <PackingView items={packingItems} onToggle={togglePackingItem} onDelete={deletePackingItem} onAdd={addPackingItem} loadSuggestions={loadPackingSuggestions} />
                  ) : currentDay ? (
                    <DayScheduleView
                      key={currentDay.id}
                      day={currentDay}
                      otherDays={tripDays.filter(d => d.id !== currentDay.id).map(d => ({ id: d.id, label: d.customTitle || `Dzień ${d.dayNumber}`, date: d.date, color: d.color }))}
                      onMoveItem={moveScheduleItem}
                      currency={currency}
                      onFocusOnMap={handleFocusOnMap}
                      onApplyItems={applyReorderedItems}
                      onDeleteItem={deleteScheduleItem}
                      onRenameDay={renameDay}
                      onChangeColor={changeDayColor}
                      weather={weather?.byDate[currentDay.date]}
                      weatherSource={weather?.source}
                      streetRoute={streetRoute.route}
                      isRouteLoading={streetRoute.status === 'loading'}
                      routeMode={routeMode}
                      onChangeRouteMode={setRouteMode}
                    />
                  ) : null}
                </motion.div>
              </AnimatePresence>
            </div>
          </section>

          <AssistantDrawer
            isOpen={isAssistantOpen}
            onClose={() => setIsAssistantOpen(false)}
            trip={assistantTrip}
            activeDay={currentDay}
            onApplyReorder={applyReorderedItems}
            onAddItems={addItemsToDay}
            draft={assistantDraft}
          />
        </div>
      </DndContext>
    </div>
  );
}
