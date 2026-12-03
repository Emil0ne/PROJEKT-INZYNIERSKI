import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useSession } from '../services/session';

/** Stan przekazywany na stronę główną, gdy niezalogowany użytkownik wchodzi na chronioną stronę. */
export interface AuthRequiredState {
  authRequired: true;
  /** Ścieżka, na którą wrócimy po zalogowaniu. */
  from: string;
}

/** Wpuszcza tylko zalogowanych; pozostałych odsyła na stronę główną z otwartym logowaniem. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const session = useSession();
  const location = useLocation();

  if (!session) {
    const state: AuthRequiredState = { authRequired: true, from: `${location.pathname}${location.search}` };
    return <Navigate to="/" replace state={state} />;
  }
  return <>{children}</>;
}
