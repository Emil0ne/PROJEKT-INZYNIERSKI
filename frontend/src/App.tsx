import { useState } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { AuthModal } from './components/AuthModal';
import { RequireAuth, type AuthRequiredState } from './components/RequireAuth';
import { Home } from './pages/Home';
import { NotFound } from './pages/NotFound';
import { Dashboard } from './pages/Dashboard';
import { Planer } from './pages/Planer';
import { getSession } from './services/session';

type AuthMode = 'login' | 'register' | 'reset';

const isAuthRequiredState = (state: unknown): state is AuthRequiredState =>
  !!state && typeof state === 'object' && (state as AuthRequiredState).authRequired === true;

function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('login');

  // Niezalogowany użytkownik odesłany z chronionej strony → od razu okno logowania
  const authRequired = isAuthRequiredState(location.state) ? location.state : null;
  const isModalOpen = isAuthOpen || !!authRequired;

  const openAuth = (mode: AuthMode) => {
    // Zalogowany użytkownik nie potrzebuje formularza – od razu do swoich podróży
    if (getSession()) {
      navigate('/dashboard');
      return;
    }
    setAuthMode(mode);
    setIsAuthOpen(true);
  };

  const closeAuth = () => {
    setIsAuthOpen(false);
    if (authRequired) navigate(location.pathname, { replace: true, state: null });
  };

  // Globalny Nav i stopkę ukrywamy w widokach aplikacji (Dashboard, Planer)
  const isAppView = location.pathname.startsWith('/dashboard') || location.pathname.startsWith('/planer');

  return (
    <div className="min-h-screen bg-[#FAF9F6] font-sans text-zinc-900 overflow-x-hidden flex flex-col">
      {!isAppView && <Navbar onOpenAuth={openAuth} />}
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Home onOpenAuth={openAuth} />} />
          <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
          <Route path="/planer/:id" element={<RequireAuth><Planer /></RequireAuth>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      {!isAppView && <Footer />}

      <AuthModal
        isOpen={isModalOpen}
        onClose={closeAuth}
        initialMode={authRequired && !isAuthOpen ? 'login' : authMode}
        onSwitchMode={(mode) => { setAuthMode(mode); setIsAuthOpen(true); }}
        redirectTo={authRequired?.from ?? '/dashboard'}
      />
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
