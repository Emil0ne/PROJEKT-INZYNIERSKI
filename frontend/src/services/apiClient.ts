/**
 * Cienki klient HTTP + globalny stan „trybu AI”.
 *
 * Adres backendu pochodzi ze zmiennej `VITE_API_URL` (np. http://localhost:5022).
 * Gdy zmiennej brak, aplikacja działa wyłącznie na mockach (tryb demo).
 * Do każdego zapytania dołączany jest token zalogowanego użytkownika (`Authorization: Bearer …`);
 * odpowiedź 401 kończy sesję.
 */
import { useSyncExternalStore } from 'react';
import { clearSession, getSession } from './session';

const rawBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim() ?? '';

/** Adres bazowy API bez końcowego ukośnika; pusty string = backend wyłączony. */
export const API_BASE_URL = rawBase.replace(/\/+$/, '');

export const isApiEnabled = API_BASE_URL.length > 0;

export class ApiError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Backend nieosiągalny albo endpoint jeszcze nie istnieje – wtedy serwisy mogą przejść na tryb demo. */
export const isBackendUnavailable = (err: unknown): boolean =>
  err instanceof ApiError && (err.status === undefined || err.status === 404 || err.status === 405 || err.status === 501);

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** Zapytanie z JSON-em, tokenem, timeoutem i czytelnym błędem. 204 → undefined. */
export async function request<TResponse>(method: Method, path: string, body?: unknown, timeoutMs = 20_000): Promise<TResponse> {
  if (!isApiEnabled) throw new ApiError('Backend wyłączony (brak VITE_API_URL).');

  const session = getSession();
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (session && !session.demo) headers.Authorization = `Bearer ${session.token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!res.ok) {
      let detail = '';
      try {
        const data = (await res.json()) as { message?: string };
        detail = data.message ?? '';
      } catch {
        /* odpowiedź bez JSON-a */
      }
      if (res.status === 401 && session && !session.demo && !path.startsWith('/api/auth/')) {
        clearSession();
        throw new ApiError('Sesja wygasła – zaloguj się ponownie.', 401);
      }
      throw new ApiError(detail || `Błąd serwera (${res.status}).`, res.status);
    }
    if (res.status === 204) return undefined as TResponse;
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as TResponse;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') throw new ApiError('Backend nie odpowiedział w czasie.');
    throw new ApiError('Nie można połączyć się z backendem.');
  } finally {
    clearTimeout(timer);
  }
}

export const getJson = <T>(path: string, timeoutMs?: number) => request<T>('GET', path, undefined, timeoutMs);
export const postJson = <T>(path: string, body: unknown, timeoutMs?: number) => request<T>('POST', path, body, timeoutMs);
export const putJson = <T>(path: string, body: unknown, timeoutMs?: number) => request<T>('PUT', path, body, timeoutMs);
export const deleteRequest = (path: string, timeoutMs?: number) => request<void>('DELETE', path, undefined, timeoutMs);

/**
 * Skąd pochodzi ostatnia odpowiedź AI:
 * - `demo`     – backend wyłączony, działają mocki,
 * - `pending`  – backend włączony, jeszcze nie było zapytania,
 * - `backend`  – ostatnia odpowiedź przyszła z backendu,
 * - `fallback` – backend zawiódł, użyto mocka.
 */
export type AiMode = 'demo' | 'pending' | 'backend' | 'fallback';

let currentMode: AiMode = isApiEnabled ? 'pending' : 'demo';
const listeners = new Set<() => void>();

export function setAiMode(mode: AiMode): void {
  if (mode === currentMode) return;
  currentMode = mode;
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useAiMode = (): AiMode => useSyncExternalStore(subscribe, () => currentMode);
