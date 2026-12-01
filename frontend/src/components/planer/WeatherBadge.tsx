import { WEATHER_SOURCE_LABELS, type DayWeather, type WeatherSource } from '../../lib/weather';
import { cx } from '../ui';
import { WeatherIcon } from './WeatherIcon';

interface WeatherBadgeProps {
  weather: DayWeather;
  source: WeatherSource;
  className?: string;
}

/** Plakietka z pogodą dnia (nagłówek dnia w Planerze); w podpowiedzi źródło danych. */
export function WeatherBadge({ weather, source, className }: WeatherBadgeProps) {
  const rain = weather.precipitationMm > 0 ? `, opady ${weather.precipitationMm} mm` : '';
  const title = `${WEATHER_SOURCE_LABELS[source]}: ${weather.label}, ${weather.tempMin}…${weather.tempMax}°C${rain}. Dane: Open-Meteo.com`;

  return (
    <span
      title={title}
      className={cx('inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full bg-white border border-stone-200 text-xs font-medium text-stone-600 tabular-nums', className)}
    >
      <WeatherIcon kind={weather.kind} size={18} />
      {weather.label} · <span className="text-zinc-900">{weather.tempMax}°</span> <span className="text-stone-400">{weather.tempMin}°</span>
      {source !== 'forecast' && <span className="text-stone-400 font-normal">{source === 'typical' ? '(typowo)' : '(archiwum)'}</span>}
    </span>
  );
}
