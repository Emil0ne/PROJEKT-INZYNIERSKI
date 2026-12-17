import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { BudgetItem } from '../types/budget';
import type { ScheduleItem } from '../types/trip';
import { BudgetView } from './BudgetView';

const FLIGHT: BudgetItem = { id: 'b1', title: 'Lot do Barcelony', category: 'Loty', cost: 800, currency: 'PLN' };
const SAGRADA: ScheduleItem = { id: 's1', title: 'Sagrada Família', time: '10:00', type: 'activity', lat: 41.4, lng: 2.17, cost: 120 };
const WALK: ScheduleItem = { id: 's2', title: 'Spacer po La Rambla', time: '13:00', type: 'activity', lat: 41.38, lng: 2.17, cost: 0 };

interface HarnessProps {
  budget?: number;
  items?: BudgetItem[];
  scheduleItems?: ScheduleItem[];
  onBudgetChange?: (value: number) => void;
}

/** BudgetView dostaje stan z Planera – w teście trzyma go ten komponent. */
function Harness({ budget: initialBudget = 2000, items = [FLIGHT], scheduleItems = [SAGRADA, WALK], onBudgetChange }: HarnessProps) {
  const [budget, setBudget] = useState(initialBudget);
  const [customItems, setCustomItems] = useState<BudgetItem[]>(items);
  return (
    <BudgetView
      budget={budget}
      setBudget={(value) => { setBudget(value); onBudgetChange?.(value); }}
      currency="PLN"
      scheduleItems={scheduleItems}
      customItems={customItems}
      setCustomItems={setCustomItems}
    />
  );
}

/** Kafelek paska finansowego („Wydano”, „Pozostało”…) razem z kwotą. */
const tile = (label: string) => screen.getByText(label).parentElement as HTMLElement;

describe('BudgetView', () => {
  it('pokazuje budżet, sumę wydatków, kwotę pozostałą i procent wykorzystania', () => {
    render(<Harness />);
    expect(tile('Budżet całkowity')).toHaveTextContent('2000 PLN');
    expect(tile('Wydano')).toHaveTextContent('920 PLN');
    expect(tile('Pozostało')).toHaveTextContent('1080 PLN');
    expect(screen.getByText('46% wykorzystano')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '46');
  });

  it('po przekroczeniu budżetu pokazuje ujemną kwotę na czerwono', () => {
    render(<Harness budget={500} />);
    const remaining = within(tile('Pozostało')).getByText('-420 PLN');
    expect(remaining).toHaveClass('text-red-600');
    expect(screen.getByText('100% wykorzystano')).toBeInTheDocument();
  });

  it('wymienia koszty stałe i płatne atrakcje z planu, a darmowe pomija', () => {
    render(<Harness />);
    expect(screen.getByText('Lot do Barcelony')).toBeInTheDocument();
    expect(screen.getByText('Sagrada Família')).toBeInTheDocument();
    expect(screen.queryByText('Spacer po La Rambla')).not.toBeInTheDocument();
  });

  it('filtruje listę: koszty stałe / atrakcje z planu', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('tab', { name: /Koszty stałe/ }));
    expect(screen.getByRole('tab', { name: /Koszty stałe/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Lot do Barcelony')).toBeInTheDocument();
    expect(screen.queryByText('Sagrada Família')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Atrakcje z planu/ }));
    expect(screen.queryByText('Lot do Barcelony')).not.toBeInTheDocument();
    expect(screen.getByText('Sagrada Família')).toBeInTheDocument();
  });

  it('przy filtrze bez wyników pokazuje podpowiedź', async () => {
    const user = userEvent.setup();
    render(<Harness scheduleItems={[WALK]} />);
    await user.click(screen.getByRole('tab', { name: /Atrakcje z planu/ }));
    expect(screen.getByText('Brak kosztów w atrakcjach harmonogramu.')).toBeInTheDocument();
  });

  it('dodaje wydatek z formularza, przelicza sumy i czyści pola', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(screen.getByLabelText('Tytuł wydatku'), 'Hotel Gòtic');
    await user.type(screen.getByLabelText('Kwota (PLN)'), '600');
    await user.selectOptions(screen.getByLabelText('Kategoria'), 'Hotel');
    await user.click(screen.getByRole('button', { name: /Dodaj do budżetu/ }));

    expect(screen.getByText('Hotel Gòtic')).toBeInTheDocument();
    expect(tile('Wydano')).toHaveTextContent('1520 PLN');
    expect(tile('Pozostało')).toHaveTextContent('480 PLN');
    expect(screen.getByLabelText('Tytuł wydatku')).toHaveValue('');
    expect(screen.getByLabelText('Kwota (PLN)')).toHaveValue(null);
  });

  it('nie dodaje wydatku bez tytułu albo bez kwoty', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(screen.getByLabelText('Kwota (PLN)'), '50');
    await user.click(screen.getByRole('button', { name: /Dodaj do budżetu/ }));
    await user.clear(screen.getByLabelText('Kwota (PLN)'));
    await user.type(screen.getByLabelText('Tytuł wydatku'), '   ');
    await user.click(screen.getByRole('button', { name: /Dodaj do budżetu/ }));

    expect(tile('Wydano')).toHaveTextContent('920 PLN');
    expect(screen.getAllByRole('button', { name: 'Usuń wydatek' })).toHaveLength(1);
  });

  it('usuwa koszt stały; atrakcji z planu nie da się usunąć z tego widoku', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.getAllByRole('button', { name: 'Usuń wydatek' })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Usuń wydatek' }));

    expect(screen.queryByText('Lot do Barcelony')).not.toBeInTheDocument();
    expect(screen.getByText('Sagrada Família')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Usuń wydatek' })).not.toBeInTheDocument();
    expect(tile('Wydano')).toHaveTextContent('120 PLN');
  });

  it('pokazuje sumy kategorii – atrakcje z planu liczą się do „Atrakcje”', () => {
    render(<Harness />);
    const chip = (category: string) => screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === `${category} ${category === 'Loty' ? 800 : 120} PLN`);
    expect(chip('Loty')).toBeInTheDocument();
    expect(chip('Atrakcje')).toBeInTheDocument();
  });

  it('zmienia całkowity budżet po zatwierdzeniu klawiszem Enter', async () => {
    const user = userEvent.setup();
    const onBudgetChange = vi.fn();
    render(<Harness onBudgetChange={onBudgetChange} />);

    await user.click(screen.getByRole('button', { name: 'Edytuj budżet' }));
    const input = screen.getByLabelText('Całkowity budżet');
    await user.clear(input);
    await user.type(input, '3500{Enter}');

    expect(onBudgetChange).toHaveBeenCalledWith(3500);
    expect(tile('Budżet całkowity')).toHaveTextContent('3500 PLN');
    expect(tile('Pozostało')).toHaveTextContent('2580 PLN');
  });

  it('nie przyjmuje ujemnego budżetu', async () => {
    const user = userEvent.setup();
    const onBudgetChange = vi.fn();
    render(<Harness onBudgetChange={onBudgetChange} />);

    await user.click(screen.getByRole('button', { name: 'Edytuj budżet' }));
    const input = screen.getByLabelText('Całkowity budżet');
    await user.clear(input);
    await user.type(input, '-100');
    await user.click(screen.getByRole('button', { name: 'Zapisz budżet' }));

    expect(onBudgetChange).not.toHaveBeenCalled();
    expect(tile('Budżet całkowity')).toHaveTextContent('2000 PLN');
  });

  it('bez żadnych wydatków pokazuje pusty stan', () => {
    render(<Harness items={[]} scheduleItems={[]} />);
    expect(screen.getByText('Brak wydatków.')).toBeInTheDocument();
    expect(tile('Wydano')).toHaveTextContent('0 PLN');
  });
});
