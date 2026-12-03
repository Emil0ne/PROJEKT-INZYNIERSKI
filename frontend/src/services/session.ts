/**
 * Sesja zalogowanego użytkownika (token JWT + dane użytkownika).
 *
 * Trzymana w localStorage, żeby przetrwała odświeżenie strony. Docelowo (po stronie backendu)
 * bezpieczniejsze jest ciasteczko HttpOnly – wtedy wystarczy przechowywać tu samego użytkownika.
 * Stan jest globalny (useSyncExternalStore), bez Reduxa i kontekstu.
 */
import { useSyncExternalStore } from 'react';

export interface SessionUser {
  id: string;
  email: string;
  displayName?: string;
}

export interface Session {
  token: string;
  user: SessionUser;
  /** true – sesja demo (bez backendu), token nie jest prawdziwym JWT. */
  demo: boolean;
}

const STORAGE_KEY = 'ta.session';

const readStored = (): Session | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    return parsed && typeof parsed.token === 'string' && parsed.user?.email
      ? { token: parsed.token, user: parsed.user, demo: !!parsed.demo }
      : null;
  } catch {
    return null;
  }
};

let current: Session | null = readStored();
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export const getSession = (): Session | null => current;

export function setSession(session: Session): void {
  current = session;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* tryb prywatny / zablokowany storage – sesja działa do odświeżenia */
  }
  emit();
}

export function clearSession(): void {
  if (!current) return;
  current = null;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* jw. */
  }
  emit();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useSession = (): Session | null => useSyncExternalStore(subscribe, getSession);

/** Nazwa do wyświetlenia: imię z rejestracji albo część adresu przed „@”. */
export const displayNameOf = (user: SessionUser): string => {
  const name = user.displayName?.trim() || user.email.split('@')[0];
  return name.charAt(0).toUpperCase() + name.slice(1);
};
