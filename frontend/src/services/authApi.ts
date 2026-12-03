/**
 * Logowanie, rejestracja i reset hasła – kontrakt z backendem (JWT):
 *   POST /api/auth/register        {email, password, displayName?} → 201 {token, user:{id,email,displayName?}}
 *   POST /api/auth/login           {email, password}               → 200 {token, user} | 401
 *   POST /api/auth/reset-password  {email}                         → 204
 *
 * Bez backendu (lub gdy endpoint jeszcze nie istnieje – 404) działa tryb demo: każde dane
 * logowania są przyjmowane, oprócz testowego hasła „zledane” (do sprawdzania komunikatu błędu).
 */
import { ApiError, isApiEnabled, isBackendUnavailable, postJson } from './apiClient';
import { clearSession, setSession, type Session, type SessionUser } from './session';

interface AuthResponse {
  token?: string;
  user?: Partial<SessionUser>;
}

const DEMO_DISPLAY_NAMES_KEY = 'ta.demo.displayNames';
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const toSession = (res: AuthResponse, fallbackEmail: string): Session => {
  if (!res?.token) throw new ApiError('Serwer nie zwrócił tokenu logowania.');
  return {
    token: res.token,
    demo: false,
    user: {
      id: String(res.user?.id ?? ''),
      email: res.user?.email ?? fallbackEmail,
      displayName: res.user?.displayName || undefined,
    },
  };
};

const readDemoNames = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(DEMO_DISPLAY_NAMES_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};

const demoSession = (email: string, displayName?: string): Session => {
  const normalized = email.trim().toLowerCase();
  const names = readDemoNames();
  if (displayName?.trim()) {
    names[normalized] = displayName.trim();
    try {
      localStorage.setItem(DEMO_DISPLAY_NAMES_KEY, JSON.stringify(names));
    } catch {
      /* brak storage – imię tylko na czas sesji */
    }
  }
  return { token: 'demo', demo: true, user: { id: 'demo-user', email: normalized, displayName: names[normalized] } };
};

/** Komunikat dla użytkownika na podstawie błędu API. */
const friendlyError = (err: unknown, fallback: string): Error => {
  if (err instanceof ApiError) {
    if (err.status === 401) return new Error('Nieprawidłowy adres e-mail lub hasło.');
    if (err.status === 409) return new Error('Konto z tym adresem e-mail już istnieje.');
    if (err.status === 400) return new Error(err.message || 'Sprawdź poprawność danych.');
    if (err.status === undefined) return new Error('Nie można połączyć się z serwerem. Spróbuj ponownie za chwilę.');
  }
  return new Error(fallback);
};

export async function login(email: string, password: string): Promise<Session> {
  if (isApiEnabled) {
    try {
      const session = toSession(await postJson<AuthResponse>('/api/auth/login', { email, password }), email);
      setSession(session);
      return session;
    } catch (err) {
      if (!isBackendUnavailable(err) || (err instanceof ApiError && err.status === undefined)) {
        throw friendlyError(err, 'Nie udało się zalogować.');
      }
      console.warn('[authApi] Brak endpointu logowania w backendzie – logowanie demo.');
    }
  }
  await wait(700);
  if (password === 'zledane') throw new Error('Nieprawidłowy adres e-mail lub hasło.');
  const session = demoSession(email);
  setSession(session);
  return session;
}

export async function register(email: string, password: string, displayName?: string): Promise<Session> {
  if (isApiEnabled) {
    try {
      const session = toSession(
        await postJson<AuthResponse>('/api/auth/register', { email, password, displayName: displayName?.trim() || undefined }),
        email,
      );
      setSession(session);
      return session;
    } catch (err) {
      if (!isBackendUnavailable(err) || (err instanceof ApiError && err.status === undefined)) {
        throw friendlyError(err, 'Nie udało się utworzyć konta.');
      }
      console.warn('[authApi] Brak endpointu rejestracji w backendzie – konto demo.');
    }
  }
  await wait(700);
  const session = demoSession(email, displayName);
  setSession(session);
  return session;
}

export async function requestPasswordReset(email: string): Promise<void> {
  if (isApiEnabled) {
    try {
      await postJson<void>('/api/auth/reset-password', { email });
      return;
    } catch (err) {
      if (!isBackendUnavailable(err) || (err instanceof ApiError && err.status === undefined)) {
        throw friendlyError(err, 'Nie udało się wysłać linku resetującego.');
      }
      console.warn('[authApi] Brak endpointu resetu hasła w backendzie – tryb demo.');
    }
  }
  await wait(700);
}

/** Wylogowanie po stronie frontu (JWT jest bezstanowy – wystarczy zapomnieć token). */
export function logout(): void {
  clearSession();
}
