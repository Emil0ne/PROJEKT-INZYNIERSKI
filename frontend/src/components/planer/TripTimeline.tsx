import { useMemo, useState } from 'react';
import { ArrowRight, Bus, Clock, MapPin, Wallet, X } from 'lucide-react';
import { Button, IconButton, cx } from '../ui';
import { DEFAULT_PIN_COLOR } from '../../lib/constants';
import { formatMinutes } from '../../lib/schedule';
import { buildTimeline, formatBlockRange, tickPosition, type TimelineBlock } from '../../lib/timeline';
import type { ScheduleItem, TripDay } from '../../types/trip';

interface TripTimelineProps {
  days: TripDay[];
  currency: string;
  /** Przejście do planu wybranego dnia. */
  onSelectDay?: (dayId: string) => void;
  /** Przejście do planu dnia z pokazaniem punktu na mapie. */
  onOpenItem?: (dayId: string, item: ScheduleItem) => void;
}

const dayName = (day: TripDay) => day.customTitle || `Dzień ${day.dayNumber}`;
const shortDate = (iso: string) => iso.split('-').slice(1).reverse().join('.');
const hourLabel = (minutes: number) => `${Math.floor(minutes / 60)}:00`;
const dayColor = (day: TripDay) => (/^#[0-9a-f]{6}$/i.test(day.color) ? day.color : DEFAULT_PIN_COLOR);
const pointsWord = (n: number) => (n === 1 ? 'punkt' : n >= 2 && n <= 4 ? 'punkty' : 'punktów');

/** Szerokość kolumny z nazwą dnia; oś godzin zaczyna się za nią. */
const LABEL_COLUMN = 'w-[104px] sm:w-[132px]';

/**
 * Interaktywna oś czasu całej podróży: dni w wierszach, punkty planu jako bloki na wspólnej skali godzin.
 * Kliknięcie bloku pokazuje szczegóły punktu, a z nich (albo z nazwy dnia) przechodzi się do planu dnia.
 */
export function TripTimeline({ days, currency, onSelectDay, onOpenItem }: TripTimelineProps) {
  const timeline = useMemo(() => buildTimeline(days), [days]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Wybrany punkt szukamy w aktualnych danych – gdy zniknie z planu, szczegóły same się chowają
  const selectedRow = timeline.rows.find((row) => row.blocks.some((b) => b.item.id === selectedId));
  const selectedBlock = selectedRow?.blocks.find((b) => b.item.id === selectedId);
  const selected = selectedRow && selectedBlock ? { day: selectedRow.day, block: selectedBlock } : null;

  const blockLabel = (day: TripDay, block: TimelineBlock) =>
    `${block.item.title}, ${dayName(day)}, ${formatBlockRange(block)}`;

  return (
    <div>
      {/* Na wąskim ekranie oś przewija się w poziomie wewnątrz ramki; kolumna z dniami zostaje na miejscu */}
      <div className="overflow-x-auto border-y border-stone-200" role="group" aria-label="Oś czasu podróży">
        <div className="min-w-[560px]">
          {/* Skala godzin */}
          <div className="flex border-b border-stone-200" aria-hidden>
            <div className={cx(LABEL_COLUMN, 'shrink-0 sticky left-0 z-10 bg-white')} />
            <div className="relative flex-1 h-6 mx-3">
              {timeline.ticks.map((tick) => (
                <span
                  key={tick}
                  className="absolute top-1 -translate-x-1/2 text-[10px] font-medium text-stone-400 tabular-nums"
                  style={{ left: `${tickPosition(timeline, tick)}%` }}
                >
                  {hourLabel(tick)}
                </span>
              ))}
            </div>
          </div>

          <ul>
            {timeline.rows.map(({ day, blocks, cost }) => {
              const color = dayColor(day);
              return (
                <li key={day.id} className="flex items-stretch border-b border-stone-100 last:border-0">
                  <button
                    type="button"
                    onClick={() => onSelectDay?.(day.id)}
                    title={`Otwórz plan: ${dayName(day)}`}
                    className={cx(
                      LABEL_COLUMN,
                      'shrink-0 sticky left-0 z-10 bg-white px-1 py-2 text-left cursor-pointer hover:bg-stone-50 transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600/40',
                    )}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                      <span className="text-xs font-semibold text-zinc-900 truncate">{dayName(day)}</span>
                    </span>
                    <span className="block pl-3.5 text-[10px] text-stone-500 tabular-nums truncate">
                      {shortDate(day.date)} · {blocks.length} {pointsWord(blocks.length)}
                      {cost > 0 && ` · ${cost} ${currency}`}
                    </span>
                  </button>

                  <div className="relative flex-1 h-12 mx-3">
                    {/* Linie pełnych godzin */}
                    {timeline.ticks.map((tick) => (
                      <span key={tick} aria-hidden className="absolute inset-y-0 w-px bg-stone-100" style={{ left: `${tickPosition(timeline, tick)}%` }} />
                    ))}

                    {blocks.length === 0 && (
                      <span className="absolute inset-y-3 inset-x-0 flex items-center justify-center rounded-lg border border-dashed border-stone-200 text-[11px] text-stone-400">
                        Brak zaplanowanych punktów
                      </span>
                    )}

                    {blocks.map((block) => {
                      const isSelected = block.item.id === selectedId;
                      return (
                        <button
                          key={block.item.id}
                          type="button"
                          onClick={() => setSelectedId(isSelected ? null : block.item.id)}
                          aria-pressed={isSelected}
                          aria-label={blockLabel(day, block)}
                          title={`${block.item.title} · ${formatBlockRange(block)}`}
                          className={cx(
                            'absolute top-2 bottom-2 min-w-[10px] px-1.5 rounded-lg border text-left overflow-hidden cursor-pointer transition-shadow',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/60',
                            isSelected ? 'ring-2 ring-zinc-900 shadow-md z-[5]' : 'hover:shadow-md hover:z-[4]',
                            block.item.type === 'transport' && 'border-dashed',
                          )}
                          style={{ left: `${block.leftPct}%`, width: `${block.widthPct}%`, backgroundColor: `${color}26`, borderColor: color }}
                        >
                          <span className="block text-[11px] font-semibold text-zinc-900 leading-8 truncate">{block.item.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Szczegóły wybranego punktu */}
      {selected ? (
        <div role="status" className="mt-3 flex items-start gap-3 p-3 bg-white border border-stone-200 rounded-xl">
          <span className="mt-0.5 w-7 h-7 rounded-xl flex items-center justify-center shrink-0 text-zinc-900" style={{ backgroundColor: `${dayColor(selected.day)}26` }}>
            {selected.block.item.type === 'transport' ? <Bus className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-zinc-900">{selected.block.item.title}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-600 tabular-nums">
              <span>{dayName(selected.day)} · {shortDate(selected.day.date)}</span>
              <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> {formatBlockRange(selected.block)} ({formatMinutes(selected.block.end - selected.block.start)})</span>
              {selected.block.item.cost > 0 && (
                <span className="inline-flex items-center gap-1"><Wallet className="w-3 h-3" /> {selected.block.item.cost} {currency}</span>
              )}
            </div>
            <Button
              variant="secondary"
              size="sm"
              className="mt-2.5"
              onClick={() => (onOpenItem ? onOpenItem(selected.day.id, selected.block.item) : onSelectDay?.(selected.day.id))}
            >
              Pokaż w planie dnia <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
          <IconButton label="Zamknij szczegóły punktu" onClick={() => setSelectedId(null)} className="-m-1"><X className="w-4 h-4" /></IconButton>
        </div>
      ) : (
        <p className="mt-2 text-xs text-stone-500">Kliknij punkt na osi, żeby zobaczyć szczegóły, albo nazwę dnia, żeby otworzyć jego plan.</p>
      )}
    </div>
  );
}
