import { CalendarDays, Wallet, MapPin, Luggage, Plane, Hotel, Car, Shield, Bus, Tag, Sparkles } from 'lucide-react';
import type { BudgetCategory, BudgetItem } from '../types/budget';
import type { ScheduleItem, TripDay } from '../types/trip';
import { calculateBudgetSummary } from '../lib/budget';
import { formatDateRange } from '../lib/dates';
import { DEFAULT_CURRENCY } from '../lib/constants';
import { EmptyState, ProgressBar } from '../components/ui';
import { TripTimeline } from '../components/planer/TripTimeline';
import { WeatherStrip } from '../components/planer/WeatherStrip';
import type { TripWeather } from '../lib/weather';

interface OverviewViewProps {
  tripTitle: string;
  destination: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  totalBudget: number;
  currency?: string;
  customItems: BudgetItem[];
  scheduleItems: ScheduleItem[];
  packingItemsCount?: number;
  packedItemsCount?: number;
  /** Dni wyjazdu – oś czasu całej podróży. */
  days?: TripDay[];
  /** Przejście do widoku wybranego dnia (id dnia, np. 'd1'). */
  onSelectDay?: (dayId: string) => void;
  /** Przejście do planu dnia z pokazaniem wybranego punktu na mapie. */
  onOpenItem?: (dayId: string, item: ScheduleItem) => void;
  /** Pogoda dni podróży (Open-Meteo), gdy dostępna. */
  weather?: TripWeather | null;
  isWeatherLoading?: boolean;
  /** Krótki opis celu od asystenta AI (gdy plan był generowany). */
  aiSummary?: string;
}

const CATEGORY_ICONS: Partial<Record<BudgetCategory, React.ReactNode>> = {
  Loty: <Plane className="w-3.5 h-3.5" />,
  Hotel: <Hotel className="w-3.5 h-3.5" />,
  'Wynajem auta': <Car className="w-3.5 h-3.5" />,
  Ubezpieczenie: <Shield className="w-3.5 h-3.5" />,
  Transport: <Bus className="w-3.5 h-3.5" />,
};

const SectionLabel = ({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) => (
  <div className="flex items-center justify-between mb-2">
    <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">{children}</h3>
    {aside && <span className="text-xs text-stone-400 tabular-nums">{aside}</span>}
  </div>
);

const Kpi = ({ icon, label, children, footer }: { icon: React.ReactNode; label: string; children: React.ReactNode; footer?: React.ReactNode }) => (
  <div className="px-4 py-3 min-w-0">
    <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 [&>svg]:w-3.5 [&>svg]:h-3.5">
      {icon} {label}
    </div>
    <div className="mt-1 text-lg font-semibold tracking-tight text-zinc-900 tabular-nums truncate">{children}</div>
    {footer && <div className="mt-1.5">{footer}</div>}
  </div>
);

export function OverviewView({
  destination,
  startDate,
  endDate,
  totalDays,
  totalBudget,
  currency = DEFAULT_CURRENCY,
  customItems = [],
  scheduleItems = [],
  packingItemsCount = 2,
  packedItemsCount = 1,
  days = [],
  onSelectDay,
  onOpenItem,
  weather = null,
  isWeatherLoading = false,
  aiSummary,
}: OverviewViewProps) {
  const { totalSpent, remaining: remainingBudget, percentage } = calculateBudgetSummary(totalBudget, customItems, scheduleItems);
  const packedPercent = packingItemsCount > 0 ? Math.round((packedItemsCount / packingItemsCount) * 100) : 0;
  const dayWord = totalDays === 1 ? 'dzień' : 'dni';

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-zinc-900">Przegląd wyjazdu</h2>
        <p className="text-sm text-stone-500 flex items-center gap-1.5 mt-0.5"><MapPin className="w-3.5 h-3.5" /> {destination}</p>
      </div>

      {aiSummary && (
        <section aria-label="Opis od asystenta AI" className="flex gap-3 p-3.5 bg-emerald-50/70 border border-emerald-100 rounded-xl">
          <Sparkles className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-800 mb-1">Opis od asystenta AI</h3>
            <p className="text-sm text-stone-700 leading-relaxed">{aiSummary}</p>
          </div>
        </section>
      )}

      {/* KPI bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-stone-200 border-y border-stone-200 [&>*:nth-child(n+3)]:max-lg:border-t [&>*:nth-child(n+3)]:max-lg:border-stone-200">
        <Kpi icon={<CalendarDays />} label="Termin" footer={<span className="text-xs text-stone-500">{totalDays} {dayWord}</span>}>
          <span className="text-base">{startDate && endDate ? formatDateRange(startDate, endDate) : `${startDate || 'Brak'} – ${endDate || 'Brak'}`}</span>
        </Kpi>
        <Kpi
          icon={<Wallet />}
          label="Budżet pozostały"
          footer={<ProgressBar value={percentage} />}
        >
          <span className={remainingBudget < 0 ? 'text-red-600' : ''}>{remainingBudget} {currency}</span>
        </Kpi>
        <Kpi icon={<MapPin />} label="Zaplanowane punkty" footer={<span className="text-xs text-stone-500">w {days.filter(d => d.items.length > 0).length || 0} z {totalDays} dni</span>}>
          {scheduleItems.length}
        </Kpi>
        <Kpi icon={<Luggage />} label="Spakowane rzeczy" footer={<ProgressBar value={packedPercent} variant="progress" />}>
          {packedItemsCount} / {packingItemsCount}
        </Kpi>
      </div>

      {days.length > 0 && (startDate || endDate) && (
        <section>
          <SectionLabel>Pogoda</SectionLabel>
          <WeatherStrip days={days} weather={weather} isLoading={isWeatherLoading} onSelectDay={onSelectDay} />
        </section>
      )}

      {/* Oś czasu całej podróży */}
      <section>
        <SectionLabel aside={`${days.length} ${days.length === 1 ? 'dzień' : 'dni'}`}>Oś czasu podróży</SectionLabel>
        {days.length > 0 ? (
          <TripTimeline days={days} currency={currency} onSelectDay={onSelectDay} onOpenItem={onOpenItem} />
        ) : (
          <EmptyState compact title="Brak dni w harmonogramie." description="Ustaw daty wyjazdu, aby zaplanować dni." />
        )}
      </section>

      {/* Rezerwacje + przygotowania */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6">
        <section>
          <SectionLabel aside={`${customItems.length}`}>Rezerwacje i koszty stałe</SectionLabel>
          {customItems.length > 0 ? (
            <ul className="divide-y divide-stone-200 border-y border-stone-200 max-h-64 overflow-y-auto">
              {customItems.map(item => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-1 py-2.5 text-sm">
                  <span className="flex items-center gap-2 min-w-0 text-stone-700">
                    <span className="text-stone-400 shrink-0">{CATEGORY_ICONS[item.category] ?? <Tag className="w-3.5 h-3.5" />}</span>
                    <span className="truncate">{item.title}</span>
                  </span>
                  <span className="font-medium text-zinc-900 tabular-nums shrink-0">{item.cost} {currency}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState compact title="Brak rezerwacji." description="Dodaj je w zakładce Loty i nocleg." />
          )}
        </section>

        <section>
          <SectionLabel>Status przygotowań</SectionLabel>
          <dl className="divide-y divide-stone-200 border-y border-stone-200 text-sm">
            <div className="flex items-center justify-between px-1 py-2.5">
              <dt className="text-stone-600">Spakowane rzeczy</dt>
              <dd className="font-medium text-zinc-900 tabular-nums">{packedItemsCount} / {packingItemsCount} ({packedPercent}%)</dd>
            </div>
            <div className="flex items-center justify-between px-1 py-2.5">
              <dt className="text-stone-600">Wydano z budżetu</dt>
              <dd className="font-medium text-zinc-900 tabular-nums">{totalSpent} / {totalBudget} {currency}</dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
