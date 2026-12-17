import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Globe2, LogOut } from 'lucide-react';
import { Button, cx } from './ui';
import { LAYER } from '../lib/layers';
import { logout } from '../services/authApi';
import { displayNameOf, useSession } from '../services/session';

interface AppHeaderProps {
  /** Gdy podane – pokazuje strzałkę powrotu i tytuł zamiast logo. */
  backTo?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  /** 'page' – sticky, wyśrodkowany kontener (Dashboard); 'workspace' – pełna szerokość (Planer). */
  layout?: 'page' | 'workspace';
  /** Dodatkowe akcje wyświetlane po lewej od profilu użytkownika. */
  actions?: ReactNode;
}

/** Wspólny górny pasek zalogowanego użytkownika. */
export function AppHeader({ backTo, title, subtitle, layout = 'page', actions }: AppHeaderProps) {
  const navigate = useNavigate();
  const session = useSession();
  const isPage = layout === 'page';
  const userName = session ? displayNameOf(session.user) : 'Gość';

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <header
      className={cx(
        'bg-white border-b border-stone-200 shrink-0',
        isPage ? `sticky top-0 ${LAYER.header}` : `relative ${LAYER.panel}`,
      )}
    >
      <div className={cx(
        'flex items-center justify-between px-4 h-14',
        isPage && 'max-w-7xl mx-auto sm:px-6 lg:px-8',
      )}>
        <div className="flex items-center gap-3 min-w-0">
          {backTo && (
            <Link to={backTo} aria-label="Wróć do listy podróży" className="p-1.5 hover:bg-stone-100 rounded-lg transition-colors text-stone-500 hover:text-zinc-900 cursor-pointer">
              <ArrowLeft className="w-5 h-5" />
            </Link>
          )}
          {title ? (
            <div className="min-w-0">
              <h1 className="font-semibold tracking-tight text-base text-zinc-900 leading-tight truncate max-w-md">{title}</h1>
              {subtitle && <div className="flex items-center gap-2 text-xs text-stone-500">{subtitle}</div>}
            </div>
          ) : (
            <Link to="/dashboard" className="flex items-center gap-2.5 cursor-pointer">
              <div className="bg-emerald-600 p-1.5 rounded-xl text-white">
                <Globe2 className="w-5 h-5" />
              </div>
              <span className="text-lg font-semibold tracking-tight text-zinc-900">TravelPlanner</span>
            </Link>
          )}
        </div>

        <div className="flex items-center gap-3">
          {actions}
          <div className="hidden sm:flex items-center gap-2.5 mr-1 border-r border-stone-200 pr-4">
            <div className="w-8 h-8 bg-emerald-50 border border-emerald-200 rounded-full flex items-center justify-center text-emerald-800 text-sm font-bold">{userName.charAt(0)}</div>
            <span className="text-sm text-stone-600" title={session?.user.email}>
              Cześć, {userName}
              {session?.demo && <span className="ml-1.5 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-0.5" title="Logowanie demo – backend logowania nie jest podłączony">demo</span>}
            </span>
          </div>
          {/* na telefonie widać samą ikonę – nazwa dla czytników ekranu i podpowiedź */}
          <Button variant="ghost" size="sm" onClick={handleLogout} aria-label="Wyloguj" title="Wyloguj" className="hover:text-red-600 hover:bg-red-50">
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:block">Wyloguj</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
