import { describe, expect, it } from 'vitest';
import type { BudgetItem } from '../types/budget';
import type { ScheduleItem } from '../types/trip';
import { calculateBudgetSummary, planBudgetOverrun, sumCosts } from './budget';

const fixed = (cost: number): BudgetItem => ({ id: `b${cost}`, title: 'Koszt', category: 'Inne', cost, currency: 'PLN' });
const activity = (cost: number): ScheduleItem => ({ id: `s${cost}`, title: 'Atrakcja', time: '10:00', type: 'activity', lat: 50, lng: 20, cost });

describe('sumCosts', () => {
  it('sumuje koszty i pomija brakujące', () => {
    expect(sumCosts([{ cost: 10 }, {}, { cost: 5.5 }])).toBe(15.5);
    expect(sumCosts([])).toBe(0);
  });
});

describe('planBudgetOverrun', () => {
  it('zwraca null, gdy plan mieści się w budżecie (także równo co do złotówki)', () => {
    expect(planBudgetOverrun(1000, [activity(400), activity(300)])).toBeNull();
    expect(planBudgetOverrun(700, [activity(400), activity(300)])).toBeNull();
  });

  it('podaje koszt planu i kwotę przekroczenia', () => {
    expect(planBudgetOverrun(1000, [activity(800), activity(450)])).toEqual({ planned: 1250, over: 250 });
  });

  it('bierze wyższą wartość: sumę punktów albo szacunek AI', () => {
    expect(planBudgetOverrun(1000, [activity(300)], 1800)).toEqual({ planned: 1800, over: 800 });
    expect(planBudgetOverrun(1000, [activity(1200)], 900)).toEqual({ planned: 1200, over: 200 });
  });

  it('ignoruje brakujący lub błędny szacunek AI', () => {
    expect(planBudgetOverrun(1000, [activity(300)], null)).toBeNull();
    expect(planBudgetOverrun(1000, [activity(300)], NaN)).toBeNull();
  });

  it('bez ustawionego budżetu niczego nie zgłasza', () => {
    expect(planBudgetOverrun(0, [activity(500)])).toBeNull();
  });

  it('zaokrągla kwoty do pełnych jednostek', () => {
    expect(planBudgetOverrun(1000, [], 1250.6)).toEqual({ planned: 1251, over: 251 });
  });
});

describe('calculateBudgetSummary', () => {
  it('rozdziela koszty stałe i koszty z planu', () => {
    const summary = calculateBudgetSummary(2000, [fixed(800), fixed(200)], [activity(150), activity(50)]);
    expect(summary).toEqual({ scheduleTotal: 200, customTotal: 1000, totalSpent: 1200, remaining: 800, percentage: 60 });
  });

  it('po przekroczeniu budżetu „pozostało” jest ujemne, a procent nie przekracza 100', () => {
    const summary = calculateBudgetSummary(1000, [fixed(900)], [activity(400)]);
    expect(summary.remaining).toBe(-300);
    expect(summary.percentage).toBe(100);
  });

  it('przy zerowym budżecie nie dzieli przez zero', () => {
    const summary = calculateBudgetSummary(0, [fixed(100)], []);
    expect(summary.percentage).toBe(0);
    expect(summary.remaining).toBe(-100);
  });
});
