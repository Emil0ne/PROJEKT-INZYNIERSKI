import { useState, useEffect, useMemo } from 'react';
import { Plus, Trophy, Search, MapPin, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AppHeader } from '../components/AppHeader';
import { TravelMap } from '../components/TravelMap';
import { TripCard } from '../components/dashboard/TripCard';
import { PlanTripModal } from '../components/dashboard/PlanTripModal';
import { Button, EmptyState, Input, SheetHandle, cx } from '../components/ui';
import { SHEET_HEIGHT, useBottomSheet } from '../hooks/useBottomSheet';
import { LAYER } from '../lib/layers';
import { searchCities } from '../lib/geocoding';
import { getTripStatus } from '../lib/dates';
import { useCoverImages } from '../hooks/useCoverImages';
import { addVisitedPlace, deleteTrip, deleteVisitedPlace, getTrips, getVisitedPlaces } from '../services/tripsApi';
import type { GeocodedPlace, Place } from '../types/place';
import type { TripSummary } from '../types/trip';

type TripFilter = 'all' | 'upcoming' | 'past';

const FILTERS: { id: TripFilter; label: string }[] = [
  { id: 'all', label: 'Wszystkie' },
  { id: 'upcoming', label: 'Nadchodzące' },
  { id: 'past', label: 'Minione' },
];

/** Polska odmiana liczebnika: 1 kraj, 2 kraje, 5 krajów. */
const plural = (n: number, one: string, few: string, many: string) => {
  if (n === 1) return one;
  const last = n % 10;
  const lastTwo = n % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? few : many;
};

const explorerRank = (countries: number) =>
  countries >= 10 ? 'Globtroter' : countries >= 4 ? 'Obieżyświat' : 'Początkujący odkrywca';

/** Kolejność na liście: trwające, potem nadchodzące (najbliższe pierwsze), na końcu minione (ostatnie pierwsze). */
const STATUS_ORDER = { ongoing: 0, upcoming: 1, past: 2 } as const;
const sortTrips = (list: TripSummary[]) =>
  [...list].sort((a, b) => {
    const sa = getTripStatus(a.startDate, a.endDate);
    const sb = getTripStatus(b.startDate, b.endDate);
    if (sa !== sb) return STATUS_ORDER[sa] - STATUS_ORDER[sb];
    return sa === 'past' ? b.startDate.localeCompare(a.startDate) : a.startDate.localeCompare(b.startDate);
  });

const isValidCoord = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);

export function Dashboard() {
  const navigate = useNavigate();

  // null = jeszcze wczytujemy (GET /api/trips, GET /api/visited-places)
  const [trips, setTrips] = useState<TripSummary[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [filter, setFilter] = useState<TripFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const sheet = useBottomSheet('half');

  const [visitedPlaces, setVisitedPlaces] = useState<Place[]>([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getTrips(), getVisitedPlaces()])
      .then(([loadedTrips, places]) => {
        if (cancelled) return;
        setTrips(loadedTrips);
        setVisitedPlaces(places);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setTrips([]);
        setLoadError(err instanceof Error ? err.message : 'Nie udało się wczytać podróży.');
      });
    return () => { cancelled = true; };
  }, []);

  const tripList = useMemo(() => sortTrips(trips ?? []), [trips]);
  const covers = useCoverImages(tripList);
  const visibleTrips = tripList.filter((t) => {
    if (filter === 'all') return true;
    const status = getTripStatus(t.startDate, t.endDate);
    return filter === 'past' ? status === 'past' : status !== 'past';
  });

  const citiesCount = visitedPlaces.length;
  const uniqueCountriesCount = new Set(
    visitedPlaces.map(p => {
      const parts = (p.displayName || p.name).split(',');
      return parts[parts.length - 1].trim();
    })
  ).size;

  // Mapa jest mapą odkrywcy – dopasowuje widok do pinezek miejsc, w których użytkownik był
  const fitTo: [number, number][] = visitedPlaces
    .filter((p) => isValidCoord(p.lat, p.lng))
    .map((p) => [p.lat, p.lng]);

  // Miejsce na pływające panele przy dopasowaniu widoku: panel podróży po lewej (desktop) albo na dole (telefon)
  const isWide = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;
  const fitPadding = isWide
    ? { topLeft: [430, 60] as [number, number], bottomRight: [60, 60] as [number, number] }
    : { topLeft: [30, 100] as [number, number], bottomRight: [30, Math.round(window.innerHeight * 0.55)] as [number, number] };

  // Kliknięcie gdziekolwiek zamyka otwarte menu opcji podróży
  useEffect(() => {
    if (!activeMenuId) return;
    const handleClickOutside = () => setActiveMenuId(null);
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeMenuId]);

  useEffect(() => {
    document.body.style.overflow = isPlanModalOpen ? 'hidden' : 'unset';
    return () => { document.body.style.overflow = 'unset'; };
  }, [isPlanModalOpen]);

  const handleToggleMenu = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setActiveMenuId(activeMenuId === id ? null : id);
  };

  const handleDeleteTrip = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setActiveMenuId(null);
    const previous = trips ?? [];
    const trip = previous.find(t => t.id === id);
    // Usunięcie jest trwałe (DELETE /api/trips/{id}) – pytamy o potwierdzenie
    if (!window.confirm(`Usunąć podróż „${trip?.title ?? ''}” razem z planem, budżetem i listą rzeczy? Tej operacji nie można cofnąć.`)) return;
    setActionError('');
    // Optymistycznie usuwamy z listy; przy błędzie przywracamy poprzedni stan
    setTrips(previous.filter(t => t.id !== id));
    deleteTrip(id).catch(() => {
      setTrips(previous);
      setActionError('Nie udało się usunąć podróży. Spróbuj ponownie.');
    });
  };

  const handleTripClick = (tripId: string) => {
    navigate(`/planer/${tripId}`);
  };

  const isSamePlace = (a: Place, b: Place) => a.id === b.id || (Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lng - b.lng) < 1e-4);

  const markVisited = (place: Place) => {
    if (visitedPlaces.some(p => isSamePlace(p, place))) return;
    setActionError('');
    // Tymczasowo z id z wyszukiwarki; po odpowiedzi API podmieniamy na id nadane przez serwer
    setVisitedPlaces(prev => [...prev, place]);
    addVisitedPlace(place)
      .then(saved => setVisitedPlaces(prev => prev.map(p => (p.id === place.id ? saved : p))))
      .catch(() => {
        setVisitedPlaces(prev => prev.filter(p => p.id !== place.id));
        setActionError('Nie udało się zapisać odwiedzonego miejsca.');
      });
  };

  const unmarkVisited = (place: Place) => {
    const stored = visitedPlaces.find(p => isSamePlace(p, place));
    if (!stored) return;
    setActionError('');
    setVisitedPlaces(prev => prev.filter(p => p.id !== stored.id));
    deleteVisitedPlace(stored.id).catch(() => {
      setVisitedPlaces(prev => [...prev, stored]);
      setActionError('Nie udało się usunąć odwiedzonego miejsca.');
    });
  };

  const handleAddPlaceFromSearch = (place: GeocodedPlace) => {
    markVisited({ id: place.id, name: place.name, displayName: place.displayName, lat: place.lat, lng: place.lng });
    setSearchQuery('');
  };

  const handleTogglePlaceStatus = (city: Place) => {
    if (visitedPlaces.some(p => isSamePlace(p, city))) unmarkVisited(city);
    else markVisited(city);
  };

  // Wyszukiwarka odwiedzonych miejsc (Open-Meteo)
  const [foundPlaces, setExplorerSearchResults] = useState<GeocodedPlace[]>([]);
  const explorerSearchResults = searchQuery.trim().length < 3 ? [] : foundPlaces;
  useEffect(() => {
    if (searchQuery.trim().length < 3) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      // Tylko nazwa i kraj (bez regionu)
      searchCities(searchQuery, { limit: 6 })
        .then(results => { if (!cancelled) setExplorerSearchResults(results); })
        .catch(() => { if (!cancelled) setExplorerSearchResults([]); });
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [searchQuery]);

  const tripCount = trips?.length ?? 0;

  return (
    <div className="h-[100dvh] bg-stone-50 font-sans text-zinc-900 flex flex-col overflow-hidden">
      <AppHeader layout="workspace" />

      <div className="relative flex-1 min-h-0">
        {/* MAPA NA CAŁY EKRAN: podróże jako pinezki ze zdjęciem + odwiedzone miejsca */}
        <TravelMap
          className="absolute inset-0 w-full h-full"
          places={[]}
          visitedPlaces={visitedPlaces}
          onTogglePlace={handleTogglePlaceStatus}
          fitTo={fitTo}
          fitPadding={fitPadding}
        />

        {/* PŁYWAJĄCY PANEL PODRÓŻY – po lewej (desktop) / na dole (telefon) */}
        <aside
          aria-label="Moje podróże"
          className={cx(
            // telefon: dolny arkusz na całą szerokość; desktop: pływający panel po lewej
            'absolute inset-x-0 bottom-0 rounded-t-3xl border-b-0 transition-[height] duration-300 ease-out',
            SHEET_HEIGHT[sheet.snap],
            'lg:inset-x-auto lg:left-4 lg:top-4 lg:bottom-auto lg:max-h-[calc(100%-2rem)] lg:w-[390px] lg:rounded-3xl lg:border-b',
            'flex flex-col bg-white/95 backdrop-blur-md shadow-float border border-stone-200/70',
            LAYER.floating,
          )}
        >
          <SheetHandle snap={sheet.snap} handleProps={sheet.handleProps} label="Moje podróże" />
          <div className="px-5 pt-1 lg:pt-5 pb-3 shrink-0">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-zinc-900">Moje podróże</h1>
                <p className="text-xs text-stone-500 mt-0.5">
                  {tripCount} {plural(tripCount, 'zaplanowany wyjazd', 'zaplanowane wyjazdy', 'zaplanowanych wyjazdów')}
                </p>
              </div>
              <Button size="sm" onClick={() => setIsPlanModalOpen(true)} className="shrink-0">
                <Plus className="w-4 h-4" />
                Nowa podróż
              </Button>
            </div>

            <div role="tablist" aria-label="Filtr podróży" className="mt-4 grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-full">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  role="tab"
                  aria-selected={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={cx(
                    'py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40',
                    filter === f.id ? 'bg-white text-zinc-900 shadow-xs' : 'text-stone-500 hover:text-zinc-900',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-3">
            {(loadError || actionError) && (
              <div role="alert" className="mx-2 mb-3 p-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl">
                {loadError || actionError}
              </div>
            )}

            {trips === null ? (
              <div className="flex items-center gap-2 text-sm text-stone-500 py-8 justify-center" role="status">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" /> Wczytuję podróże…
              </div>
            ) : visibleTrips.length > 0 ? (
              <div className="space-y-1">
                {visibleTrips.map((trip, index) => (
                  <TripCard
                    key={trip.id}
                    trip={trip}
                    index={index}
                    isMenuOpen={activeMenuId === trip.id}
                    cover={covers[trip.id]}
                    onOpen={handleTripClick}
                    onToggleMenu={handleToggleMenu}
                    onDelete={handleDeleteTrip}
                  />
                ))}
              </div>
            ) : tripList.length > 0 ? (
              <p className="text-sm text-stone-500 text-center py-8">
                {filter === 'past' ? 'Nie masz jeszcze zakończonych podróży.' : 'Brak nadchodzących podróży.'}
              </p>
            ) : (
              <EmptyState
                className="mx-2 border-0 bg-transparent"
                icon={<MapPin />}
                title="Nie masz jeszcze żadnych zaplanowanych wyjazdów."
                action={<Button size="sm" onClick={() => setIsPlanModalOpen(true)}><Plus className="w-4 h-4" /> Rozpocznij planowanie</Button>}
              />
            )}
          </div>
        </aside>

        {/* PODPOWIEDŹ – jak korzystać z mapy odkrywcy */}
        <div className={cx('hidden lg:flex absolute bottom-4 left-1/2 -translate-x-1/2 items-center gap-2 px-4 py-2 rounded-full bg-white/95 backdrop-blur-md shadow-float border border-stone-200/70 text-xs text-stone-600', LAYER.floating)}>
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          Dodawaj miejsca, w których byłeś, wyszukiwarką w prawym rogu · kliknij pinezkę, żeby ją usunąć
        </div>

        {/* KARTA ODKRYWCY – licznik odwiedzonych miejsc i wyszukiwarka */}
        <div className={cx('absolute top-3 inset-x-3 lg:top-4 lg:left-auto lg:right-4 lg:w-[370px]', sheet.snap === 'full' && 'hidden lg:block', LAYER.floating)}>
          <div className="bg-white/95 backdrop-blur-md rounded-3xl shadow-float border border-stone-200/70 p-3">
            <div className="hidden sm:flex items-center gap-3 px-1 pb-3">
              <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-zinc-900 leading-tight truncate">{explorerRank(uniqueCountriesCount)}</div>
                <div className="text-xs text-stone-500">Miejsca, w których byłeś</div>
              </div>
              <div className="flex gap-3 text-center shrink-0">
                <div>
                  <div className="text-lg font-bold tabular-nums leading-none">{uniqueCountriesCount}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 mt-1">{plural(uniqueCountriesCount, 'kraj', 'kraje', 'krajów')}</div>
                </div>
                <div>
                  <div className="text-lg font-bold tabular-nums leading-none">{citiesCount}</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 mt-1">{plural(citiesCount, 'miasto', 'miasta', 'miast')}</div>
                </div>
              </div>
            </div>

            <div className="relative">
              <Input
                type="text"
                aria-label="Dodaj odwiedzone miejsce"
                icon={<Search />}
                placeholder="Byłeś gdzieś? Dodaj miasto…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="rounded-full bg-stone-50"
              />

              {explorerSearchResults.length > 0 && (
                <div className={`absolute top-full inset-x-0 mt-2 bg-white rounded-2xl shadow-float overflow-hidden ${LAYER.dropdown} border border-stone-200`}>
                  {explorerSearchResults.map((place) => (
                    <button
                      key={place.id}
                      onClick={() => handleAddPlaceFromSearch(place)}
                      className="w-full text-left px-4 py-2.5 hover:bg-emerald-50 text-sm text-zinc-800 transition-colors border-b border-stone-100 last:border-0 flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate">{place.displayName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <PlanTripModal isOpen={isPlanModalOpen} onClose={() => setIsPlanModalOpen(false)} />
    </div>
  );
}
