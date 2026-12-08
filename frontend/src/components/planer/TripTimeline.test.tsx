import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ScheduleItem, TripDay } from '../../types/trip';
import { TripTimeline } from './TripTimeline';

const item = (id: string, time: string, title: string, extra: Partial<ScheduleItem> = {}): ScheduleItem => ({
  id,
  title,
  time,
  type: 'activity',
  lat: 41.4,
  lng: 2.17,
  cost: 0,
  ...extra,
});

const DAYS: TripDay[] = [
  {
    id: 'd1',
    date: '2026-12-10',
    dayNumber: 1,
    customTitle: 'Śladami Gaudíego',
    color: '#10b981',
    items: [item('a', '09:30', 'Sagrada Família', { cost: 160 }), item('b', '13:00', 'Park Güell', { cost: 80, lat: 41.4145, lng: 2.1527 })],
  },
  { id: 'd2', date: '2026-12-11', dayNumber: 2, customTitle: '', color: '#2563eb', items: [item('c', '12:00', 'Przejazd na lotnisko', { type: 'transport' })] },
  { id: 'd3', date: '2026-12-12', dayNumber: 3, customTitle: '', color: '#f59e0b', items: [] },
];

const setup = () => {
  const onSelectDay = vi.fn();
  const onOpenItem = vi.fn();
  render(<TripTimeline days={DAYS} currency="PLN" onSelectDay={onSelectDay} onOpenItem={onOpenItem} />);
  return { onSelectDay, onOpenItem, user: userEvent.setup() };
};

const axis = () => screen.getByRole('group', { name: 'Oś czasu podróży' });

describe('TripTimeline', () => {
  it('pokazuje wiersz dla każdego dnia z datą, liczbą punktów i kosztem', () => {
    setup();
    const rows = within(axis()).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('Śladami Gaudíego');
    expect(rows[0]).toHaveTextContent('10.12 · 2 punkty · 240 PLN');
    expect(rows[1]).toHaveTextContent('Dzień 2');
    expect(rows[1]).toHaveTextContent('11.12 · 1 punkt');
    expect(rows[2]).toHaveTextContent('12.12 · 0 punktów');
  });

  it('pokazuje każdy punkt planu jako przycisk z godzinami w opisie', () => {
    setup();
    expect(screen.getByRole('button', { name: /^Sagrada Família, Śladami Gaudíego, 09:30–/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Park Güell, Śladami Gaudíego, 13:00–14:30$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Przejazd na lotnisko, Dzień 2, 12:00–12:30$/ })).toBeInTheDocument();
  });

  it('rozmieszcza punkty na osi według godzin (później = dalej w prawo)', () => {
    setup();
    const left = (name: RegExp) => parseFloat(screen.getByRole('button', { name }).style.left);
    expect(left(/^Sagrada Família/)).toBeLessThan(left(/^Park Güell/));
    expect(left(/^Sagrada Família/)).toBeGreaterThanOrEqual(0);
    expect(left(/^Park Güell/)).toBeLessThan(100);
  });

  it('dzień bez punktów oznacza wprost', () => {
    setup();
    expect(within(within(axis()).getAllByRole('listitem')[2]).getByText('Brak zaplanowanych punktów')).toBeInTheDocument();
  });

  it('przed wyborem punktu pokazuje podpowiedź', () => {
    setup();
    expect(screen.getByText(/Kliknij punkt na osi/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pokaż w planie dnia/ })).not.toBeInTheDocument();
  });

  it('kliknięcie punktu pokazuje jego szczegóły: dzień, godziny, czas pobytu i koszt', async () => {
    const { user } = setup();
    const block = screen.getByRole('button', { name: /^Park Güell/ });
    await user.click(block);

    expect(block).toHaveAttribute('aria-pressed', 'true');
    const details = screen.getByRole('status');
    expect(details).toHaveTextContent('Park Güell');
    expect(details).toHaveTextContent('Śladami Gaudíego · 10.12');
    expect(details).toHaveTextContent('13:00–14:30 (1 h 30 min)');
    expect(details).toHaveTextContent('80 PLN');
    expect(screen.queryByText(/Kliknij punkt na osi/)).not.toBeInTheDocument();
  });

  it('punkt bez kosztu nie pokazuje kwoty', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: /^Przejazd na lotnisko/ }));
    expect(screen.getByRole('status')).not.toHaveTextContent('PLN');
  });

  it('„Pokaż w planie dnia” przekazuje dzień i punkt', async () => {
    const { user, onOpenItem, onSelectDay } = setup();
    await user.click(screen.getByRole('button', { name: /^Park Güell/ }));
    await user.click(screen.getByRole('button', { name: /Pokaż w planie dnia/ }));

    expect(onOpenItem).toHaveBeenCalledExactlyOnceWith('d1', DAYS[0].items[1]);
    expect(onSelectDay).not.toHaveBeenCalled();
  });

  it('wybór innego punktu podmienia szczegóły, a ponowne kliknięcie je zamyka', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: /^Park Güell/ }));
    await user.click(screen.getByRole('button', { name: /^Sagrada Família/ }));
    expect(screen.getByRole('status')).toHaveTextContent('Sagrada Família');
    expect(screen.getByRole('button', { name: /^Park Güell/ })).toHaveAttribute('aria-pressed', 'false');

    await user.click(screen.getByRole('button', { name: /^Sagrada Família/ }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('szczegóły da się zamknąć przyciskiem', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('button', { name: /^Park Güell/ }));
    await user.click(screen.getByRole('button', { name: 'Zamknij szczegóły punktu' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('kliknięcie nazwy dnia otwiera plan tego dnia', async () => {
    const { user, onSelectDay } = setup();
    // nazwa przycisku dnia zaczyna się od nazwy dnia (przyciski punktów – od tytułu punktu)
    await user.click(screen.getByRole('button', { name: /^Dzień 2/ }));
    expect(onSelectDay).toHaveBeenCalledWith('d2');
  });

  it('punkty da się obsłużyć z klawiatury', async () => {
    const { user } = setup();
    screen.getByRole('button', { name: /^Sagrada Família/ }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('status')).toHaveTextContent('Sagrada Família');
  });

  it('gdy wybrany punkt zniknie z planu, szczegóły się chowają', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<TripTimeline days={DAYS} currency="PLN" />);
    await user.click(screen.getByRole('button', { name: /^Park Güell/ }));
    expect(screen.getByRole('status')).toBeInTheDocument();

    rerender(<TripTimeline days={[{ ...DAYS[0], items: [DAYS[0].items[0]] }, DAYS[1], DAYS[2]]} currency="PLN" />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
