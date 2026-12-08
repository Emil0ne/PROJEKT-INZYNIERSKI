import { useEffect, useRef } from 'react';
import { CalendarDays, Info, ListTodo, Map as MapIcon, Plane, Wallet, type LucideIcon } from 'lucide-react';
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cx } from '../ui';
import { DEFAULT_PIN_COLOR } from '../../lib/constants';
import type { TripDay } from '../../types/trip';

// ---------------------------------------------------------------------------
// Zakładki sekcji planera (górny pasek pływającego panelu)
// ---------------------------------------------------------------------------

export type PlanerSection = 'plan' | 'overview' | 'flights-hotel' | 'budget' | 'packing' | 'local-info';

const SECTIONS: { id: PlanerSection; label: string; icon: LucideIcon }[] = [
  { id: 'plan', label: 'Plan', icon: CalendarDays },
  { id: 'overview', label: 'Przegląd', icon: MapIcon },
  { id: 'flights-hotel', label: 'Loty', icon: Plane },
  { id: 'budget', label: 'Budżet', icon: Wallet },
  { id: 'packing', label: 'Rzeczy', icon: ListTodo },
  { id: 'local-info', label: 'Info', icon: Info },
];

const SECTION_TITLES: Record<Exclude<PlanerSection, 'plan'>, string> = {
  overview: 'Przegląd wyjazdu',
  'flights-hotel': 'Loty i nocleg',
  budget: 'Budżet',
  packing: 'Lista rzeczy',
  'local-info': 'Informacje lokalne',
};

interface SectionTabsProps {
  active: PlanerSection;
  onSelect: (section: PlanerSection) => void;
}

/** Sześć zakładek z ikonami: plan dnia i widoki ogólne wyjazdu. */
export function SectionTabs({ active, onSelect }: SectionTabsProps) {
  return (
    <div role="tablist" aria-label="Sekcje planera" className="grid grid-cols-6 gap-1 p-1 bg-stone-100 rounded-2xl">
      {SECTIONS.map(({ id, label, icon: Icon }) => {
        const isActive = active === id;
        return (
          <button
            key={id}
            role="tab"
            aria-selected={isActive}
            title={id === 'plan' ? 'Plan dnia' : SECTION_TITLES[id]}
            onClick={() => onSelect(id)}
            className={cx(
              'flex flex-col items-center gap-0.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer select-none',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40',
              isActive ? 'bg-white text-emerald-700 shadow-xs' : 'text-stone-500 hover:text-zinc-900',
            )}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        );
      })}
    </div>
  );
}


// ---------------------------------------------------------------------------
// Poziomy pasek dni (sortowalny; dzień jest też celem upuszczenia atrakcji)
// ---------------------------------------------------------------------------

const shortDate = (iso: string) => iso.split('-').slice(1).reverse().join('.');

interface DayChipProps {
  day: TripDay;
  isActive: boolean;
  isDropTarget: boolean;
  isDraggingItem: boolean;
  onSelect: (dayId: string) => void;
}

function DayChip({ day, isActive, isDropTarget, isDraggingItem, onSelect }: DayChipProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: day.id, data: { type: 'day' } });
  const color = day.color?.startsWith('#') ? day.color : DEFAULT_PIN_COLOR;
  const name = day.customTitle || `Dzień ${day.dayNumber}`;
  const ref = useRef<HTMLButtonElement | null>(null);

  // Aktywny dzień zawsze widoczny w przewijanym pasku
  useEffect(() => {
    if (isActive) ref.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [isActive]);

  return (
    <button
      ref={(node) => { setNodeRef(node); ref.current = node; }}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 50 : undefined,
        borderColor: isActive ? color : undefined,
      }}
      {...attributes}
      {...listeners}
      onClick={() => onSelect(day.id)}
      aria-pressed={isActive}
      aria-label={`${name}, ${day.date}. Przeciągnij, aby zmienić kolejność dni.`}
      title={`${name} · ${day.date} · przeciągnij, aby zmienić kolejność`}
      className={cx(
        'shrink-0 flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-full border-2 text-left transition-colors select-none cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40',
        isActive ? 'bg-white shadow-xs' : 'bg-stone-100 border-transparent hover:bg-stone-200/70',
        isDragging && 'opacity-60 shadow-float',
        isDropTarget && '!border-emerald-500 !bg-emerald-50 ring-4 ring-emerald-500/20',
        isDraggingItem && !isDropTarget && 'border-dashed !border-stone-300',
      )}
    >
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
      <span className="flex flex-col leading-tight min-w-0">
        <span className={cx('text-xs font-bold truncate max-w-[130px]', isActive ? 'text-zinc-900' : 'text-stone-600')}>{name}</span>
        <span className="text-[10px] text-stone-500 tabular-nums">
          {shortDate(day.date)} · {day.items.length} {day.items.length === 1 ? 'punkt' : day.items.length >= 2 && day.items.length <= 4 ? 'punkty' : 'punktów'}
        </span>
      </span>
    </button>
  );
}

interface DayTabsProps {
  days: TripDay[];
  activeDayId: string | null;
  onSelect: (dayId: string) => void;
  /** Dzień podświetlany jako cel upuszczenia przeciąganej atrakcji. */
  dropTargetDayId: string | null;
  isDraggingItem: boolean;
}

export function DayTabs({ days, activeDayId, onSelect, dropTargetDayId, isDraggingItem }: DayTabsProps) {
  return (
    <SortableContext items={days.map((d) => d.id)} strategy={horizontalListSortingStrategy}>
      <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:thin]">
        {days.map((day) => (
          <DayChip
            key={day.id}
            day={day}
            isActive={day.id === activeDayId}
            isDropTarget={dropTargetDayId === day.id}
            isDraggingItem={isDraggingItem}
            onSelect={onSelect}
          />
        ))}
      </div>
    </SortableContext>
  );
}
