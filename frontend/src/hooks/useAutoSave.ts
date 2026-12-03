import { useEffect, useRef, useState } from 'react';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Automatyczny zapis wartości po zmianie (z opóźnieniem – debounce).
 * - wartość startowa nie jest zapisywana (porównanie referencji),
 * - zapisy idą po kolei (kolejka), więc starsza odpowiedź nie nadpisze nowszej,
 * - niezapisana zmiana jest wysyłana przy odmontowaniu (np. przejście do innej strony).
 */
export function useAutoSave<T>(value: T, save: (value: T) => Promise<void>, delayMs = 800): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const saveRef = useRef(save);
  const lastValue = useRef(value);
  const pending = useRef<{ value: T } | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  useEffect(() => {
    if (Object.is(value, lastValue.current)) return;
    lastValue.current = value;
    pending.current = { value };

    const timer = setTimeout(() => {
      const job = pending.current;
      if (!job) return;
      pending.current = null;
      setStatus('saving');
      queue.current = queue.current
        .then(() => saveRef.current(job.value))
        .then(() => setStatus((s) => (pending.current ? s : 'saved')))
        .catch(() => setStatus('error'));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  // Przy wyjściu ze strony dopychamy ostatnią niezapisaną zmianę
  useEffect(
    () => () => {
      const job = pending.current;
      if (job) {
        pending.current = null;
        void saveRef.current(job.value).catch(() => undefined);
      }
    },
    [],
  );

  return status;
}

/** Łączny status kilku zapisów: błąd > zapisywanie > zapisano > brak zmian. */
export const combineSaveStatus = (...statuses: SaveStatus[]): SaveStatus =>
  statuses.includes('error') ? 'error' : statuses.includes('saving') ? 'saving' : statuses.includes('saved') ? 'saved' : 'idle';
