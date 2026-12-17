import type { BudgetItem } from '../types/budget';
import type { ScheduleItem } from '../types/trip';

export interface BudgetSummary {
  /** Suma kosztów z harmonogramu dni. */
  scheduleTotal: number;
  /** Suma kosztów stałych (loty, hotel itd.). */
  customTotal: number;
  totalSpent: number;
  /** Może być ujemne, gdy budżet został przekroczony. */
  remaining: number;
  /** Procent wykorzystania budżetu, 0–100. */
  percentage: number;
}

export const sumCosts = (items: ReadonlyArray<{ cost?: number }>): number =>
  items.reduce((acc, item) => acc + (item.cost || 0), 0);

export interface BudgetOverrun {
  /** Szacowany koszt planu: suma kosztów punktów albo wyższy szacunek podany przez AI. */
  planned: number;
  /** O ile plan przekracza budżet. */
  over: number;
}

/**
 * Czy plan wygenerowany przez AI przekracza budżet. Bierzemy wyższą z dwóch wartości: sumę kosztów
 * punktów planu i łączny szacunek modelu (ten może obejmować też dojazd czy noclegi).
 * Null, gdy plan mieści się w budżecie albo budżet nie jest ustawiony.
 */
export const planBudgetOverrun = (
  budget: number,
  scheduleItems: ReadonlyArray<{ cost?: number }>,
  estimatedCost?: number | null,
): BudgetOverrun | null => {
  if (!(budget > 0)) return null;
  const estimate = estimatedCost != null && Number.isFinite(estimatedCost) ? estimatedCost : 0;
  const planned = Math.round(Math.max(sumCosts(scheduleItems), estimate));
  return planned > budget ? { planned, over: Math.round(planned - budget) } : null;
};

export const calculateBudgetSummary = (
  totalBudget: number,
  customItems: BudgetItem[],
  scheduleItems: ScheduleItem[],
): BudgetSummary => {
  const scheduleTotal = sumCosts(scheduleItems);
  const customTotal = sumCosts(customItems);
  const totalSpent = scheduleTotal + customTotal;
  const percentage = totalBudget > 0 ? Math.min(100, Math.round((totalSpent / totalBudget) * 100)) : 0;
  return { scheduleTotal, customTotal, totalSpent, remaining: totalBudget - totalSpent, percentage };
};
