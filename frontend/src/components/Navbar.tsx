import { Globe2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from './ui';
import { useSession } from '../services/session';

interface NavbarProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

export function Navbar({ onOpenAuth }: NavbarProps) {
  const navigate = useNavigate();
  const session = useSession();
  const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  return (
    <nav className="fixed w-full bg-stone-50/90 backdrop-blur-md border-b border-stone-200 z-40">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link to="/" onClick={scrollToTop} className="flex items-center gap-2.5 cursor-pointer">
          <div className="bg-emerald-600 p-1.5 rounded-xl text-white">
            <Globe2 className="w-5 h-5" />
          </div>
          <span className="text-lg font-semibold tracking-tight text-zinc-900">TravelPlanner</span>
        </Link>
        <div className="flex items-center gap-2">
          {session ? (
            <Button variant="primary" onClick={() => navigate('/dashboard')}>
              Moje podróże
            </Button>
          ) : (
            <>
              <Button variant="ghost" onClick={() => onOpenAuth('login')} className="hidden sm:inline-flex">
                Zaloguj się
              </Button>
              <Button variant="primary" onClick={() => onOpenAuth('register')}>
                Załóż konto
              </Button>
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
