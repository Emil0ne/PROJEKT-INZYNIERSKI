import { createElement, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LAYER } from '../../lib/layers';
import { Wallet, MapPin, Clock, Trash2, Edit3, Save, X, GripVertical, Palette, ArrowRightLeft, Route, Loader2, Footprints, Car, AlertTriangle, Wand2 } from 'lucide-react';
import { formatKm, routeLengthKm } from '../../lib/geo';
import { formatDayDate } from '../../lib/dates';
import { PROFILE_LABEL, formatDuration, type RouteMode, type StreetRoute } from '../../lib/routing';
import { cascadeTimes, deriveStays, formatMinutes, hasTooTightLegs, legsFor, parseTime, type Leg } from '../../lib/schedule';
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button, EmptyState, IconButton, cx } from '../ui';
import { DEFAULT_DAY_CLASS } from '../../lib/constants';
import type { DayWeather, WeatherSource } from '../../lib/weather';
import { WeatherBadge } from './WeatherBadge';
import { iconForPlace } from '../../lib/placeIcons';
import type { ScheduleItem, TripDay } from '../../types/trip';

const FIELD = 'px-2.5 py-1.5 bg-white border border-stone-300 rounded-xl text-sm focus:outline-none focus:ring-4 focus:ring-emerald-600/15 focus:border-emerald-600';

export interface DayOption {
  id: string;
  /** Nazwa dnia, np. „Dzień 2” albo własny tytuł. */
  label: string;
  /** Data ISO 'YYYY-MM-DD'. */
  date?: string;
  /** Kolor dnia (HEX) – kropka przy nazwie. */
  color?: string;
}

const MENU_ITEM_H = 40;
const MENU_HEADER_H = 40;

/**
 * Menu „Przenieś do dnia” w stylu aplikacji (zamiast natywnego <select>). Renderowane w portalu
 * z pozycją fixed – lista punktów ma przewijanie i zwykłe absolute ucinałoby menu przy dolnych punktach.
 * Przy dolnej krawędzi ekranu otwiera się w górę. Zamyka: klik obok, Esc, przewinięcie, zmiana rozmiaru.
 */
function MoveToDayMenu({ days, onPick }: { days: DayOption[]; onPick: (dayId: string) => void }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onDown = (e: Event) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('touchstart', onDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('touchstart', onDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [pos]);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (pos) { setPos(null); return; }
    const r = buttonRef.current?.getBoundingClientRect();
    if (!r) return;
    const height = MENU_HEADER_H + days.length * MENU_ITEM_H + 12;
    const fitsBelow = r.bottom + 6 + height <= window.innerHeight - 8;
    setPos({ top: fitsBelow ? r.bottom + 6 : Math.max(8, r.top - 6 - height), right: Math.max(8, window.innerWidth - r.right) });
  };

  return (
    <>
      <IconButton ref={buttonRef} label="Przenieś do innego dnia" aria-haspopup="menu" aria-expanded={!!pos} onClick={toggle}>
        <ArrowRightLeft className="w-4 h-4" />
      </IconButton>
      {pos && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label="Przenieś do dnia"
          onClick={(e) => e.stopPropagation()}
          style={{ position: 'fixed', top: pos.top, right: pos.right }}
          className={cx('w-64 max-h-[60vh] overflow-y-auto p-1.5 bg-white rounded-2xl border border-stone-200 shadow-float', LAYER.dropdown)}
        >
          <p className="px-2.5 pt-1.5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-stone-500">Przenieś do dnia</p>
          {days.map((d) => (
            <button
              key={d.id}
              type="button"
              role="menuitem"
              onClick={() => { onPick(d.id); setPos(null); }}
              className="w-full h-10 flex items-center gap-2.5 px-2.5 rounded-xl text-left transition-colors cursor-pointer hover:bg-emerald-50 focus-visible:outline-none focus-visible:bg-emerald-50"
            >
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color?.startsWith('#') ? d.color : '#0e7f81' }} />
              <span className="flex-1 min-w-0 truncate text-sm font-semibold text-zinc-900">{d.label}</span>
              {d.date && <span className="text-xs text-stone-500 tabular-nums">{d.date.split('-').slice(1).reverse().join('.')}</span>}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}

interface SortableScheduleItemProps {
  item: ScheduleItem;
  index: number;
  color?: string;
  isLast: boolean;
  /** Czas pobytu wynikający z planu (do kolejnego punktu minus dojazd); null dla ostatniego punktu. */
  stayMinutes: number | null;
  /** Dojście/dojazd do kolejnego punktu (brak dla ostatniego). */
  leg?: Leg;
  editingItemId: string | null;
  editTitle: string;
  editTime: string;
  editCost: number;
  editStay: number;
  setEditTitle: (value: string) => void;
  setEditTime: (value: string) => void;
  setEditCost: (value: number) => void;
  setEditStay: (value: number) => void;
  startEditingItem: (item: ScheduleItem) => void;
  saveEditingItem: (itemId: string) => void;
  deleteScheduleItem: (dayId: string, itemId: string) => void;
  setEditingItemId: (id: string | null) => void;
  dayId: string;
  onFocusOnMap: (lat: number, lng: number) => void;
  currency: string;
  otherDays: DayOption[];
  onMoveItem: (fromDayId: string, itemId: string, toDayId: string) => void;
}

/** Pasek między atrakcjami: ile trwa dojście/dojazd do kolejnego punktu. */
function LegConnector({ leg, stayMinutes }: { leg: Leg; stayMinutes: number | null }) {
  const tooTight = stayMinutes !== null && stayMinutes < 0;
  return (
    <div
      className={cx('flex items-center gap-1.5 pl-3 pt-1.5 pb-0.5 text-[11px] tabular-nums', tooTight ? 'text-red-600' : 'text-stone-500')}
      title={leg.exact ? `Po drogach (${PROFILE_LABEL[leg.profile]})` : 'Przybliżenie z odległości – trasa po drogach jeszcze się wczytuje albo jest niedostępna'}
    >
      {leg.profile === 'foot' ? <Footprints className="w-3.5 h-3.5" /> : <Car className="w-3.5 h-3.5" />}
      <span className="font-semibold">{leg.exact ? '' : '~'}{formatMinutes(Math.max(1, Math.round(leg.minutes)))}</span>
      <span className="text-stone-400">· {formatKm(leg.km)} {PROFILE_LABEL[leg.profile]}</span>
      {tooTight && (
        <span className="flex items-center gap-1 font-semibold">
          <AlertTriangle className="w-3 h-3" /> za mało czasu na dojazd
        </span>
      )}
    </div>
  );
}

function SortableScheduleItem(props: SortableScheduleItemProps) {
  const { currency, item, index, color, isLast, stayMinutes, leg, editingItemId, editTitle, editTime, editCost, editStay, setEditTitle, setEditTime, setEditCost, setEditStay, startEditingItem, saveEditingItem, deleteScheduleItem, setEditingItemId, dayId, onFocusOnMap, otherDays, onMoveItem } = props;

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id, data: { type: 'item', dayId } });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 50 : 1 };

  const isHex = !!color && color.startsWith('#');
  const markerStyle = isHex ? { backgroundColor: color } : {};
  const markerClass = isHex ? '' : (color || DEFAULT_DAY_CLASS);
  const isEditing = editingItemId === item.id;

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={() => {
        if (!isEditing) {
          onFocusOnMap(item.lat, item.lng);
        }
      }}
      className="group relative flex items-start gap-3 py-1.5 select-none"
    >
      {/* Oś czasu: numerowany znacznik + przerywana linia do kolejnego punktu */}
      <div className="relative w-6 shrink-0 self-stretch flex justify-center">
        {!isLast && <span className="absolute left-1/2 -translate-x-1/2 top-[46px] -bottom-[28px] border-l-2 border-dashed border-stone-300" />}
        <span style={markerStyle} className={`relative z-10 mt-[22px] w-6 h-6 rounded-full text-white text-xs font-bold flex items-center justify-center ring-4 ring-white ${markerClass}`}>
          {index + 1}
        </span>
      </div>

      <div className="flex-1 min-w-0">
        <div className={`flex items-start gap-3 p-2.5 rounded-2xl bg-white border transition-all cursor-pointer ${isDragging ? 'shadow-float border-emerald-200 opacity-95' : 'border-stone-200/80 shadow-xs hover:border-emerald-200 hover:shadow-float'}`}>
          {!isEditing && <PlaceThumb title={item.title} />}
          <div className="flex-1 min-w-0 py-0.5">
            {isEditing ? (
              <div className="space-y-2.5" onClick={(e) => e.stopPropagation()}>
                <div className="flex gap-2">
                  <input type="time" aria-label="Godzina" value={editTime} onChange={(e) => setEditTime(e.target.value)} className={FIELD} />
                  <input type="text" aria-label="Nazwa miejsca" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Nazwa miejsca" className={cx(FIELD, 'flex-1 min-w-0 px-3')} />
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Pobyt (min)</span>
                    <input type="number" min={5} step={5} value={editStay} onChange={(e) => setEditStay(Number(e.target.value))} className={cx(FIELD, 'w-24')} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Koszt ({currency})</span>
                    <input type="number" value={editCost} onChange={(e) => setEditCost(Number(e.target.value))} className={cx(FIELD, 'w-24')} />
                  </label>
                  <div className="flex items-center gap-1 ml-auto">
                    <Button size="sm" onClick={() => saveEditingItem(item.id)}><Save className="w-3.5 h-3.5" /> Zapisz</Button>
                    <IconButton label="Anuluj edycję" onClick={() => setEditingItemId(null)}><X className="w-4 h-4" /></IconButton>
                  </div>
                </div>
                <p className="text-[11px] text-stone-500">Zmiana godziny lub pobytu przesuwa godziny kolejnych punktów (z uwzględnieniem dojazdów).</p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 lg:flex-row lg:items-start lg:justify-between lg:gap-2">
                <div className="min-w-0">
                  <h3 className="font-semibold text-zinc-900 text-sm leading-snug">{item.title}</h3>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-stone-500 tabular-nums">
                    <span className="font-semibold text-stone-700">{item.time}</span>
                    {stayMinutes !== null && stayMinutes > 0 && (
                      <span className="flex items-center gap-1" title="Czas pobytu: do wyjścia na kolejny punkt (godzina kolejnego punktu minus dojazd)">
                        <Clock className="w-3 h-3" /> pobyt {formatMinutes(Math.max(5, Math.round(stayMinutes / 5) * 5))}
                      </span>
                    )}
                    {item.cost > 0 && <span className="flex items-center gap-1"><Wallet className="w-3 h-3" /> {item.cost} {currency}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0 -ml-1.5 lg:ml-0 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                  {otherDays.length > 0 && (
                    <MoveToDayMenu days={otherDays} onPick={(toDayId) => onMoveItem(dayId, item.id, toDayId)} />
                  )}
                  <IconButton label="Edytuj" onClick={(e) => { e.stopPropagation(); startEditingItem(item); }}><Edit3 className="w-4 h-4" /></IconButton>
                  <IconButton label="Usuń" variant="danger" onClick={(e) => { e.stopPropagation(); deleteScheduleItem(dayId, item.id); }}><Trash2 className="w-4 h-4" /></IconButton>
                  {/* Uchwyt do przeciągania */}
                  <div {...attributes} {...listeners} onClick={(e) => e.stopPropagation()} className="cursor-grab active:cursor-grabbing p-1.5 text-stone-400 hover:text-zinc-900 rounded-lg outline-none" title="Przeciągnij" aria-label="Przeciągnij pozycję">
                    <GripVertical className="w-4 h-4" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {leg && !isDragging && <LegConnector leg={leg} stayMinutes={stayMinutes} />}
      </div>
    </div>
  );
}

/** Miniatura punktu planu: ikona zgadnięta z nazwy (lot, nocleg, jedzenie, zabytek…). */
function PlaceThumb({ title }: { title: string }) {
  return (
    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
      {/* createElement zamiast <Icon />: ikona jest wybierana z gotowego zestawu, nie tworzona w renderze */}
      {createElement(iconForPlace(title), { className: 'w-5 h-5' })}
    </div>
  );
}

export interface ScheduleItemChanges {
  title: string;
  time: string;
  cost: number;
}

interface DayScheduleViewProps {
  day: TripDay;
  currency: string;
  otherDays: DayOption[];
  onMoveItem: (fromDayId: string, itemId: string, toDayId: string) => void;
  onFocusOnMap: (lat: number, lng: number) => void;
  onDeleteItem: (dayId: string, itemId: string) => void;
  /** Podmienia punkty dnia (po edycji z przeliczeniem godzin albo „Ułóż godziny”). */
  onApplyItems: (dayId: string, items: ScheduleItem[]) => void;
  onRenameDay: (dayId: string, title: string) => void;
  onChangeColor: (dayId: string, color: string) => void;
  /** Pogoda tego dnia (Open-Meteo), gdy dostępna. */
  weather?: DayWeather;
  weatherSource?: WeatherSource;
  /** Trasa dnia po drogach (null – brak, wtedy pokazujemy dystans w linii prostej). */
  streetRoute?: StreetRoute | null;
  isRouteLoading?: boolean;
  /** Sposób przemieszczania w tym dniu (automatycznie / pieszo / autem). */
  routeMode?: RouteMode;
  onChangeRouteMode?: (mode: RouteMode) => void;
}

const ROUTE_MODES: { id: RouteMode; label: string; icon: typeof Car; hint: string }[] = [
  { id: 'auto', label: 'Auto', icon: Wand2, hint: 'Automatycznie: pieszo po mieście, autem gdy odcinek jest dłuższy niż 2,5 km' },
  { id: 'foot', label: 'Pieszo', icon: Footprints, hint: 'Cały dzień pieszo – trasa i czasy dojścia dla pieszego' },
  { id: 'car', label: 'Autem', icon: Car, hint: 'Cały dzień autem – trasa i czasy przejazdu samochodem' },
];

/** Widok wybranego dnia: nagłówek (nazwa, kolor pinezek) + oś czasu z dojazdami między punktami. */
export function DayScheduleView({ day, currency, otherDays, onMoveItem, onFocusOnMap, onDeleteItem, onApplyItems, onRenameDay, onChangeColor, weather, weatherSource, streetRoute = null, isRouteLoading = false, routeMode = 'auto', onChangeRouteMode }: DayScheduleViewProps) {
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editCost, setEditCost] = useState(0);
  const [editStay, setEditStay] = useState(60);

  const [isEditingDayTitle, setIsEditingDayTitle] = useState(false);
  const [dayCustomTitleInput, setDayCustomTitleInput] = useState('');

  // Dojazdy między punktami (po drogach, gdy trasa jest gotowa) i pobyty wynikające z godzin w planie
  const legs = legsFor(day.items, streetRoute, routeMode);
  const rawStays = day.items.map((item, i) => {
    const next = day.items[i + 1];
    return next ? parseTime(next.time) - parseTime(item.time) - Math.round(legs[i]?.minutes ?? 0) : null;
  });
  const stays = deriveStays(day.items, legs);
  const isTight = hasTooTightLegs(day.items, legs);

  const startEditingItem = (item: ScheduleItem) => {
    const i = day.items.findIndex((it) => it.id === item.id);
    setEditingItemId(item.id);
    setEditTitle(item.title);
    setEditTime(item.time);
    setEditCost(item.cost || 0);
    setEditStay(Math.max(5, Math.round((stays[i] ?? 60) / 5) * 5));
  };

  /** Zapis edycji: od edytowanego punktu w dół godziny wynikają z pobytów i dojazdów. */
  const saveEditingItem = (itemId: string) => {
    const k = day.items.findIndex((it) => it.id === itemId);
    if (k < 0) return;
    const edited = day.items.map((it, i) => (i === k ? { ...it, title: editTitle, time: editTime || it.time, cost: Number(editCost) } : it));
    const newStays = stays.map((s, i) => (i === k ? Math.max(5, Number(editStay) || s) : s));
    const tail = cascadeTimes(edited.slice(k), newStays.slice(k), legs.slice(k), parseTime(edited[k].time));
    onApplyItems(day.id, [...edited.slice(0, k), ...tail]);
    setEditingItemId(null);
  };

  /** „Ułóż godziny”: od pierwszej godziny dnia, z obecnymi pobytami i dojazdami po drogach. */
  const retimeDay = () => {
    if (day.items.length < 2) return;
    onApplyItems(day.id, cascadeTimes(day.items, stays, legs, parseTime(day.items[0].time)));
  };

  const saveDayCustomTitle = () => {
    onRenameDay(day.id, dayCustomTitleInput.trim());
    setIsEditingDayTitle(false);
  };

  // Style inline dla nagłówka dnia, jeśli kolor jest w formacie HEX
  const isDayColorHex = !!day.color && day.color.startsWith('#');

  return (
      <div>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {isEditingDayTitle ? (
              <div className="flex items-center gap-2 mb-1">
                <input type="text" value={dayCustomTitleInput} onChange={(e) => setDayCustomTitleInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') saveDayCustomTitle(); if (e.key === 'Escape') setIsEditingDayTitle(false); }} placeholder={`np. Dzień ${day.dayNumber}: Przylot`} className="min-w-0 flex-1 px-3 py-1.5 bg-white border border-stone-300 rounded-xl text-lg font-bold tracking-tight text-zinc-900 focus:outline-none focus:ring-4 focus:ring-emerald-600/15 focus:border-emerald-600" autoFocus />
                <Button aria-label="Zapisz nazwę dnia" title="Zapisz nazwę dnia" onClick={() => saveDayCustomTitle()} className="!p-2"><Save className="w-4 h-4" /></Button>
                <Button variant="secondary" aria-label="Anuluj edycję nazwy dnia" title="Anuluj" onClick={() => setIsEditingDayTitle(false)} className="!p-2"><X className="w-4 h-4" /></Button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 group/title min-w-0">
                <h2 className="text-xl font-bold tracking-tight text-zinc-900 truncate">
                  {day.customTitle ? day.customTitle : `Dzień ${day.dayNumber}`}
                </h2>
                <IconButton label="Edytuj nazwę dnia" round onClick={() => { setDayCustomTitleInput(day.customTitle || `Dzień ${day.dayNumber}`); setIsEditingDayTitle(true); }} className="lg:opacity-0 lg:group-hover/title:opacity-100 focus-visible:opacity-100"><Edit3 className="w-4 h-4" /></IconButton>
              </div>
            )}
            <p className="text-stone-500 text-sm first-letter:uppercase">{formatDayDate(day.date)}</p>
            <div className="flex flex-wrap items-center gap-1.5 mt-2">
              {weather && weatherSource && <WeatherBadge weather={weather} source={weatherSource} />}
              {day.items.length > 1 && (
                <span
                  title={streetRoute
                    ? `Trasa po drogach (${PROFILE_LABEL[streetRoute.profile]}) przez wszystkie punkty dnia w kolejności z planu`
                    : 'Łączna długość w linii prostej między kolejnymi punktami (trasa po drogach niedostępna)'}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-stone-200 text-xs font-medium text-stone-600 tabular-nums"
                >
                  {isRouteLoading ? <Loader2 className="w-3 h-3 text-emerald-600 animate-spin" /> : <Route className="w-3 h-3 text-stone-400" />}
                  {streetRoute
                    ? <>Trasa: {formatKm(streetRoute.distanceM / 1000)} · {formatDuration(streetRoute.durationS)} {PROFILE_LABEL[streetRoute.profile]}</>
                    : <>Trasa: {formatKm(routeLengthKm(day.items))}{!isRouteLoading && <span className="text-stone-400"> (w linii prostej)</span>}</>}
                </span>
              )}
              {day.items.length > 1 && (
                <button
                  type="button"
                  onClick={retimeDay}
                  title="Przelicz godziny: kolejny punkt = godzina + pobyt + dojazd po drogach"
                  className={cx(
                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer',
                    isTight
                      ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                      : 'bg-white border-stone-200 text-emerald-700 hover:bg-emerald-50 hover:border-emerald-200',
                  )}
                >
                  <Wand2 className="w-3 h-3" /> Ułóż godziny wg dojazdów
                </button>
              )}
            </div>
            {day.items.length > 1 && onChangeRouteMode && (
              <div className="flex items-center gap-2 mt-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Przemieszczanie</span>
                <div role="radiogroup" aria-label="Sposób przemieszczania w tym dniu" className="inline-flex items-center p-0.5 rounded-full bg-stone-100 border border-stone-200">
                  {ROUTE_MODES.map(({ id, label, icon: Icon, hint }) => {
                    const isOn = routeMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={isOn}
                        title={hint}
                        onClick={() => onChangeRouteMode(id)}
                        className={cx(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/40',
                          isOn ? 'bg-white text-emerald-700 shadow-xs' : 'text-stone-500 hover:text-zinc-900',
                        )}
                      >
                        <Icon className="w-3.5 h-3.5" /> {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* WYBÓR KOLORU PINEZEK DNIA – okrągła próbka z natywnym wyborem koloru */}
          <label
            title="Kolor pinezek i trasy tego dnia"
            className="relative shrink-0 w-9 h-9 rounded-full border-[3px] border-white shadow-float cursor-pointer flex items-center justify-center text-white focus-within:ring-2 focus-within:ring-emerald-600/40"
            style={{ backgroundColor: isDayColorHex ? day.color : '#10b981' }}
          >
            <Palette className="w-4 h-4 drop-shadow" />
            <span className="sr-only">Kolor pinezek tego dnia</span>
            <input
              type="color"
              value={isDayColorHex ? day.color : '#10b981'}
              onChange={(e) => onChangeColor(day.id, e.target.value)}
              className="absolute inset-0 opacity-0 cursor-pointer"
            />
          </label>
        </div>

        {/* LISTA PUNKTÓW DNIA – z dojazdami między nimi */}
        <SortableContext items={day.items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-0">
            {day.items.length > 0 ? day.items.map((item, index) => (
              <SortableScheduleItem
                key={item.id}
                item={item}
                index={index}
                color={day.color}
                isLast={index === day.items.length - 1}
                stayMinutes={rawStays[index]}
                leg={legs[index]}
                editingItemId={editingItemId}
                editTitle={editTitle}
                editTime={editTime}
                editCost={editCost}
                editStay={editStay}
                setEditTitle={setEditTitle}
                setEditTime={setEditTime}
                setEditCost={setEditCost}
                setEditStay={setEditStay}
                startEditingItem={startEditingItem}
                saveEditingItem={saveEditingItem}
                deleteScheduleItem={onDeleteItem}
                setEditingItemId={setEditingItemId}
                dayId={day.id}
                onFocusOnMap={onFocusOnMap}
                currency={currency}
                otherDays={otherDays}
                onMoveItem={onMoveItem}
              />
            )) : (
              <EmptyState
                icon={<MapPin />}
                title="Twój dzień jest pusty"
                description="Użyj wyszukiwarki lub kliknij w dowolne miejsce na mapie."
              />
            )}
          </div>
        </SortableContext>
      </div>
  );
}
