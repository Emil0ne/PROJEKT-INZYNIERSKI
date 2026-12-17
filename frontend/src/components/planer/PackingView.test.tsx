import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PackingSuggestion } from '../../types/localInfo';
import type { PackingItem } from '../../types/trip';
import { PackingView } from './PackingView';

const ITEMS: PackingItem[] = [
  { id: 'p1', text: 'Paszport', packed: true },
  { id: 'p2', text: 'Ładowarka', packed: false },
  { id: 'p3', text: 'Krem z filtrem', packed: false },
];

const SUGGESTIONS: PackingSuggestion[] = [
  { text: 'Okulary przeciwsłoneczne', reason: 'prognoza: do 28°C' },
  { text: 'krem z filtrem', reason: 'prognoza: do 28°C' }, // już na liście (inna wielkość liter)
  { text: 'Wygodne buty do chodzenia', reason: 'dużo zwiedzania na piechotę' },
];

const noSuggestions = async (): Promise<PackingSuggestion[]> => [];

/** PackingView dostaje listę z Planera – w teście trzyma ją ten komponent (tak jak Planer). */
function Harness({ initial = ITEMS, loadSuggestions = noSuggestions }: { initial?: PackingItem[]; loadSuggestions?: () => Promise<PackingSuggestion[]> }) {
  const [items, setItems] = useState(initial);
  return (
    <PackingView
      items={items}
      onToggle={(id) => setItems((list) => list.map((i) => (i.id === id ? { ...i, packed: !i.packed } : i)))}
      onDelete={(id) => setItems((list) => list.filter((i) => i.id !== id))}
      onAdd={(text) => setItems((list) => [...list, { id: `new-${list.length}`, text, packed: false }])}
      loadSuggestions={loadSuggestions}
    />
  );
}

/** Wiersz gotowego zestawu (np. „Dokumenty”) z licznikiem i przyciskiem. */
const presetRow = (label: string) => screen.getByText(label).parentElement?.parentElement as HTMLElement;

describe('PackingView', () => {
  it('pokazuje postęp pakowania', () => {
    render(<Harness />);
    expect(screen.getByText('Spakowano 1 z 3 • 33%')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
  });

  it('oznacza spakowane pozycje (aria-pressed i przekreślenie)', () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Odznacz: Paszport' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Zaznacz jako spakowane: Ładowarka' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Paszport')).toHaveClass('line-through');
    expect(screen.getByText('Ładowarka')).not.toHaveClass('line-through');
  });

  it('odhacza pozycję po kliknięciu pola wyboru albo całego wiersza', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Zaznacz jako spakowane: Ładowarka' }));
    expect(screen.getByText('Spakowano 2 z 3 • 67%')).toBeInTheDocument();

    await user.click(screen.getByText('Krem z filtrem'));
    expect(screen.getByText('Spakowano 3 z 3 • 100%')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Odznacz: Paszport' }));
    expect(screen.getByText('Spakowano 2 z 3 • 67%')).toBeInTheDocument();
  });

  it('usuwa pozycję i nie zmienia przy tym jej zaznaczenia', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const onDelete = vi.fn();
    render(<PackingView items={ITEMS} onToggle={onToggle} onDelete={onDelete} onAdd={vi.fn()} loadSuggestions={noSuggestions} />);

    await user.click(screen.getAllByRole('button', { name: 'Usuń pozycję' })[1]);
    expect(onDelete).toHaveBeenCalledExactlyOnceWith('p2');
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('dodaje nową pozycję klawiszem Enter i przyciskiem, a pole czyści', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByLabelText('Nowa rzecz do spakowania');

    await user.type(input, 'Powerbank{Enter}');
    expect(screen.getByText('Powerbank')).toBeInTheDocument();
    expect(input).toHaveValue('');

    await user.type(input, 'Słuchawki');
    // „Dodaj” mają też gotowe zestawy – bierzemy przycisk z formularza nowej pozycji
    await user.click(within(input.closest('form') as HTMLElement).getByRole('button', { name: 'Dodaj' }));
    expect(screen.getByText('Słuchawki')).toBeInTheDocument();
    expect(screen.getByText('Spakowano 1 z 5 • 20%')).toBeInTheDocument();
  });

  it('nie dodaje pustej pozycji', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    render(<PackingView items={ITEMS} onToggle={vi.fn()} onDelete={vi.fn()} onAdd={onAdd} loadSuggestions={noSuggestions} />);

    await user.type(screen.getByLabelText('Nowa rzecz do spakowania'), '   {Enter}');
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('pusta lista pokazuje podpowiedź i 0%', () => {
    render(<Harness initial={[]} />);
    expect(screen.getByText('Lista jest pusta.')).toBeInTheDocument();
    expect(screen.getByText('Spakowano 0 z 0 • 0%')).toBeInTheDocument();
  });

  describe('gotowe zestawy', () => {
    it('dodaje cały zestaw jednym kliknięciem i blokuje ponowne dodanie', async () => {
      const user = userEvent.setup();
      render(<Harness initial={[]} />);
      const row = presetRow('Apteczka');
      expect(within(row).getByText('3 z 3 pozycji')).toBeInTheDocument();

      await user.click(within(row).getByRole('button', { name: /Dodaj/ }));

      expect(screen.getByText('Leki na receptę')).toBeInTheDocument();
      expect(screen.getByText('Plastry')).toBeInTheDocument();
      expect(screen.getByText('Środki przeciwbólowe')).toBeInTheDocument();
      expect(within(presetRow('Apteczka')).getByText('Wszystko dodane')).toBeInTheDocument();
      expect(within(presetRow('Apteczka')).getByRole('button', { name: /Dodaj/ })).toBeDisabled();
    });

    it('pomija pozycje, które już są na liście', async () => {
      const user = userEvent.setup();
      const onAdd = vi.fn();
      const items: PackingItem[] = [{ id: 'p1', text: 'krem z filtrem', packed: false }];
      render(<PackingView items={items} onToggle={vi.fn()} onDelete={vi.fn()} onAdd={onAdd} loadSuggestions={noSuggestions} />);
      const row = presetRow('Kosmetyki');
      expect(within(row).getByText('3 z 4 pozycji')).toBeInTheDocument();

      await user.click(within(row).getByRole('button', { name: /Dodaj/ }));

      expect(onAdd).toHaveBeenCalledTimes(3);
      expect(onAdd.mock.calls.map(([text]) => text)).not.toContain('Krem z filtrem');
    });
  });

  describe('propozycje dla wyjazdu', () => {
    it('wczytuje propozycje dopiero po kliknięciu i pomija rzeczy już obecne na liście', async () => {
      const user = userEvent.setup();
      const loadSuggestions = vi.fn(async () => SUGGESTIONS);
      render(<Harness loadSuggestions={loadSuggestions} />);
      expect(loadSuggestions).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: /Zaproponuj rzeczy/ }));

      expect(await screen.findByText('Okulary przeciwsłoneczne')).toBeInTheDocument();
      expect(screen.getByText('dużo zwiedzania na piechotę')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Dodaj: krem z filtrem' })).not.toBeInTheDocument();
      expect(loadSuggestions).toHaveBeenCalledTimes(1);
    });

    it('dodaje pojedynczą propozycję – znika ona z propozycji i trafia na listę', async () => {
      const user = userEvent.setup();
      render(<Harness loadSuggestions={async () => SUGGESTIONS} />);
      await user.click(screen.getByRole('button', { name: /Zaproponuj rzeczy/ }));

      await user.click(await screen.findByRole('button', { name: 'Dodaj: Okulary przeciwsłoneczne' }));

      expect(screen.queryByRole('button', { name: 'Dodaj: Okulary przeciwsłoneczne' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Zaznacz jako spakowane: Okulary przeciwsłoneczne' })).toBeInTheDocument();
      expect(screen.getByText('Spakowano 1 z 4 • 25%')).toBeInTheDocument();
    });

    it('„Dodaj wszystkie” przenosi wszystkie otwarte propozycje na listę', async () => {
      const user = userEvent.setup();
      render(<Harness loadSuggestions={async () => SUGGESTIONS} />);
      await user.click(screen.getByRole('button', { name: /Zaproponuj rzeczy/ }));

      await user.click(await screen.findByRole('button', { name: 'Dodaj wszystkie' }));

      expect(screen.getByText('Spakowano 1 z 5 • 20%')).toBeInTheDocument();
      expect(screen.getByText('Wszystkie propozycje są już na liście.')).toBeInTheDocument();
    });

    it('błąd wczytywania pokazuje komunikat (a nie „wszystko już na liście”) i pozwala spróbować ponownie', async () => {
      const user = userEvent.setup();
      const loadSuggestions = vi.fn().mockRejectedValueOnce(new Error('brak sieci')).mockResolvedValueOnce(SUGGESTIONS);
      render(<Harness loadSuggestions={loadSuggestions} />);

      await user.click(screen.getByRole('button', { name: /Zaproponuj rzeczy/ }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Nie udało się wczytać propozycji');
      expect(screen.queryByText('Wszystkie propozycje są już na liście.')).not.toBeInTheDocument();
      expect(screen.getByText('Paszport')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Spróbuj ponownie/ }));

      expect(await screen.findByText('Okulary przeciwsłoneczne')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(loadSuggestions).toHaveBeenCalledTimes(2);
    });
  });
});
