import { WEATHER_SOURCE_LABELS, type TripWeather } from '../../lib/weather';
import type { TripDay } from '../../types/trip';
import { cx } from '../ui';
import { WeatherIcon } from './WeatherIcon';

interface WeatherStripProps {
  days: TripDay[];
  weather: TripWeather | null;
  isLoading: boolean;
  /** Kliknięcie kafelka – przejście do planu danego dnia. */
  onSelectDay?: (dayId: string) => void;
}

const weekdayFormat = new Intl.DateTimeFormat('pl-PL', { weekday: 'short', timeZone: 'UTC' });
const dateFormat = new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const parseDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Wstęga pogody na cały wyjazd: dzień tygodnia, ikona, temperatura maks./min. */
export function WeatherStrip({ days, weather, isLoading, onSelectDay }: WeatherStripProps) {
  if (days.length === 0) return null;
  const today = new Date().toISOString().split('T')[0];
  const hasData = !!weather && days.some((d) => weather.byDate[d.date]);

  if (!isLoading && !hasData) {
    return <p className="text-sm text-stone-500">Brak danych o pogodzie dla tego celu i terminu.</p>;
  }

  return (
    <div>
      <div className="flex gap-1 overflow-x-auto pb-1 -mx-1 px-1">
        {days.map((day) => {
          const w = weather?.byDate[day.date];
          const date = parseDate(day.date);
          const isToday = day.date === today;
          return (
            <button
              key={day.id}
              type="button"
              onClick={() => onSelectDay?.(day.id)}
              title={w ? `${day.customTitle || `Dzień ${day.dayNumber}`}: ${w.label}, ${w.tempMin}…${w.tempMax}°C${w.precipitationMm > 0 ? `, opady ${w.precipitationMm} mm` : ''}` : undefined}
              className={cx(
                'shrink-0 w-[76px] flex flex-col items-center gap-1 rounded-xl px-2 py-2.5 transition-colors cursor-pointer',
                isToday ? 'bg-white border border-stone-200 shadow-xs' : 'border border-transparent hover:bg-white hover:border-stone-200',
              )}
            >
              <span className="text-sm font-medium text-zinc-900">{weekdayFormat.format(date)}</span>
              <span className="text-[11px] text-stone-400 tabular-nums -mt-1">{dateFormat.format(date)}</span>
              {w ? (
                <>
                  <WeatherIcon kind={w.kind} size={40} />
                  <span className="text-sm tabular-nums">
                    <span className="font-semibold text-zinc-900">{w.tempMax}°</span>{' '}
                    <span className="text-stone-400">{w.tempMin}°</span>
                  </span>
                </>
              ) : (
                <>
                  <span className={cx('w-10 h-10 rounded-full bg-stone-200/70', isLoading && 'animate-pulse')} />
                  <span className="text-sm text-stone-300">–</span>
                </>
              )}
            </button>
          );
        })}
      </div>
      {weather && (
        <p className="text-xs text-stone-400 mt-1.5">
          {WEATHER_SOURCE_LABELS[weather.source]} · Dane:{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline hover:text-stone-600">Open-Meteo.com</a>
        </p>
      )}
    </div>
  );
}
