import type { MouseEvent, SyntheticEvent } from 'react';
import { motion } from 'framer-motion';
import { CalendarDays, Info, MapPin, MoreHorizontal, Trash2 } from 'lucide-react';
import type { CoverImage } from '../../hooks/useCoverImages';
import { IconButton, cx } from '../ui';
import { LAYER } from '../../lib/layers';
import { formatDateRange, getDaysUntil, getTripStatus } from '../../lib/dates';
import type { TripSummary } from '../../types/trip';

/** Neutralny placeholder (SVG), gdy zdjęcie podróży się nie wczyta – bez ikony zepsutego obrazka. */
const FALLBACK_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#E2F3F3"/><g fill="none" stroke="#8FD3D3" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"><path d="M200 205c-27-32-45-55-45-78a45 45 0 0 1 90 0c0 23-18 46-45 78z"/><circle cx="200" cy="127" r="14"/></g></svg>',
  );

const handleImageError = (e: SyntheticEvent<HTMLImageElement>) => {
  const img = e.currentTarget;
  if (img.src !== FALLBACK_IMAGE) img.src = FALLBACK_IMAGE;
};

/** Etykieta i kolor statusu: nadchodząca (turkus), w trakcie (bursztyn), zakończona (szarość). */
const statusBadge = (trip: TripSummary) => {
  const status = getTripStatus(trip.startDate, trip.endDate);
  if (status === 'ongoing') return { label: 'W trakcie', className: 'bg-amber-50 text-amber-800 border-amber-200' };
  if (status === 'past') return { label: 'Zakończona', className: 'bg-stone-100 text-stone-600 border-stone-200' };
  return { label: getDaysUntil(trip.startDate), className: 'bg-emerald-50 text-emerald-800 border-emerald-200' };
};

interface TripCardProps {
  trip: TripSummary;
  /** Kolejność na liście – steruje opóźnieniem animacji wejścia. */
  index: number;
  isMenuOpen: boolean;
  /** Podświetlenie (np. gdy kursor jest nad pinezką tej podróży na mapie). */
  isActive?: boolean;
  /** Okładka do pokazania: własne zdjęcie albo zastępcze z Wikimedia Commons (z autorem i licencją). */
  cover?: CoverImage | null;
  onOpen: (tripId: string) => void;
  onToggleMenu: (e: MouseEvent, tripId: string) => void;
  onDelete: (e: MouseEvent, tripId: string) => void;
  onHover?: (tripId: string | null) => void;
}

/** Karta podróży w pływającym panelu Dashboardu (miniatura, tytuł, lokalizacja, daty, status, menu). */
export function TripCard({ trip, index, isMenuOpen, isActive = false, cover, onOpen, onToggleMenu, onDelete, onHover }: TripCardProps) {
  const badge = statusBadge(trip);
  const dates = formatDateRange(trip.startDate, trip.endDate);

  return (
    <motion.div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(trip.id)}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(trip.id); }}
      onMouseEnter={() => onHover?.(trip.id)}
      onMouseLeave={() => onHover?.(null)}
      onFocus={() => onHover?.(trip.id)}
      onBlur={() => onHover?.(null)}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.25 }}
      className={cx(
        'group relative flex gap-3 p-2 rounded-2xl cursor-pointer transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40',
        isActive ? 'bg-emerald-50' : 'hover:bg-stone-50',
      )}
    >
      <div className="w-20 h-20 shrink-0 relative overflow-hidden rounded-xl bg-emerald-50">
        <img
          src={cover?.url || trip.imageUrl || FALLBACK_IMAGE}
          alt=""
          onError={handleImageError}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        {/* Uznanie autorstwa (wymóg licencji CC BY / CC BY-SA) – ikonka ⓘ z autorem i licencją, klik otwiera stronę pliku */}
        {cover?.license && (
          <a
            href={cover.sourceUrl}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={`Fot.: ${cover.author} · ${cover.license} · Wikimedia Commons`}
            aria-label={`Źródło zdjęcia: ${cover.author}, licencja ${cover.license}, Wikimedia Commons`}
            className="absolute bottom-1 left-1 w-5 h-5 rounded-full bg-black/45 text-white flex items-center justify-center backdrop-blur-sm transition-colors hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Info className="w-3 h-3" />
          </a>
        )}
      </div>

      <div className="flex-1 min-w-0 py-0.5 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold tracking-tight text-zinc-900 truncate">{trip.title}</h3>
          <div className="relative shrink-0 -mt-1 -mr-1">
            <IconButton
              label="Opcje podróży"
              round
              onClick={(e) => onToggleMenu(e, trip.id)}
              className={cx('lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100', isMenuOpen && 'opacity-100')}
            >
              <MoreHorizontal className="w-4 h-4" />
            </IconButton>

            {isMenuOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                // Kliknięcie w menu nie może go zamknąć (Dashboard zamyka menu na mousedown poza nim)
                onMouseDown={(e) => e.stopPropagation()}
                className={`absolute right-0 mt-1 w-48 bg-white rounded-xl shadow-float py-1 ${LAYER.dropdown} border border-stone-200`}
              >
                <button
                  onClick={(e) => onDelete(e, trip.id)}
                  className="w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Usuń podróż
                </button>
              </motion.div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-stone-500 text-xs">
          <MapPin className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{trip.location}</span>
        </div>
        {dates && (
          <div className="flex items-center gap-1.5 text-stone-500 text-xs mt-0.5">
            <CalendarDays className="w-3.5 h-3.5 shrink-0" /> <span>{dates}</span>
          </div>
        )}

        <span className={cx('mt-auto self-start px-2 py-0.5 rounded-full text-[11px] font-semibold border', badge.className)}>
          {badge.label}
        </span>
      </div>
    </motion.div>
  );
}
