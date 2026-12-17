import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { login, register, requestPasswordReset } from '../services/authApi';
import type { Session } from '../services/session';
import { AuthModal } from './AuthModal';

// Sam formularz – logowanie przez sieć / tryb demo zastępujemy atrapami
vi.mock('../services/authApi', () => ({
  login: vi.fn(),
  register: vi.fn(),
  requestPasswordReset: vi.fn(),
}));

const SESSION: Session = { token: 'demo', demo: true, user: { id: 'demo-user', email: 'jan@example.com' } };
const STRONG_PASSWORD = 'Bezpieczne-Haslo1';

type Mode = 'login' | 'register' | 'reset';

const renderModal = (mode: Mode, props: { isOpen?: boolean; redirectTo?: string } = {}) => {
  const onClose = vi.fn();
  const onSwitchMode = vi.fn();
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<AuthModal isOpen={props.isOpen ?? true} onClose={onClose} initialMode={mode} onSwitchMode={onSwitchMode} redirectTo={props.redirectTo} />} />
        <Route path="/dashboard" element={<p>Lista podróży</p>} />
        <Route path="/planer/:id" element={<p>Planer podróży</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { onClose, onSwitchMode, user: userEvent.setup() };
};

beforeEach(() => {
  vi.mocked(login).mockReset().mockResolvedValue(SESSION);
  vi.mocked(register).mockReset().mockResolvedValue(SESSION);
  vi.mocked(requestPasswordReset).mockReset().mockResolvedValue(undefined);
});

describe('AuthModal', () => {
  it('zamknięty modal niczego nie pokazuje', () => {
    renderModal('login', { isOpen: false });
    expect(screen.queryByRole('heading', { name: 'Zaloguj się' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Adres e-mail')).not.toBeInTheDocument();
  });

  describe('logowanie', () => {
    it('pokazuje pola e-mail i hasło, bez pól rejestracji', () => {
      renderModal('login');
      expect(screen.getByRole('heading', { name: 'Zaloguj się' })).toBeInTheDocument();
      expect(screen.getByLabelText('Adres e-mail')).toBeInTheDocument();
      expect(screen.getByLabelText('Hasło')).toHaveAttribute('type', 'password');
      expect(screen.queryByLabelText('Imię')).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText('Powtórz hasło')).not.toBeInTheDocument();
    });

    it('loguje (e-mail bez spacji na końcach), zamyka okno i przechodzi do listy podróży', async () => {
      const { user, onClose } = renderModal('login');

      await user.type(screen.getByLabelText('Adres e-mail'), '  jan@example.com ');
      await user.type(screen.getByLabelText('Hasło'), 'tajne-haslo');
      await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));

      expect(await screen.findByText('Lista podróży')).toBeInTheDocument();
      expect(login).toHaveBeenCalledExactlyOnceWith('jan@example.com', 'tajne-haslo');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('po zalogowaniu wraca na stronę, na którą użytkownik próbował wejść', async () => {
      const { user } = renderModal('login', { redirectTo: '/planer/barcelona' });

      await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
      await user.type(screen.getByLabelText('Hasło'), 'tajne-haslo{Enter}');

      expect(await screen.findByText('Planer podróży')).toBeInTheDocument();
    });

    it('pokazuje komunikat błędu i zostawia okno otwarte', async () => {
      vi.mocked(login).mockRejectedValue(new Error('Nieprawidłowy adres e-mail lub hasło.'));
      const { user, onClose } = renderModal('login');

      await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
      await user.type(screen.getByLabelText('Hasło'), 'zledane');
      await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));

      expect(await screen.findByText('Nieprawidłowy adres e-mail lub hasło.')).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.queryByText('Lista podróży')).not.toBeInTheDocument();
      // po błędzie można próbować ponownie
      expect(screen.getByRole('button', { name: 'Zaloguj się' })).toBeEnabled();
    });

    it('nie wysyła formularza bez adresu e-mail', async () => {
      const { user } = renderModal('login');
      await user.type(screen.getByLabelText('Hasło'), 'tajne-haslo');
      await user.click(screen.getByRole('button', { name: 'Zaloguj się' }));
      expect(login).not.toHaveBeenCalled();
    });

    it('przełącza na rejestrację i reset hasła', async () => {
      const { user, onSwitchMode } = renderModal('login');
      await user.click(screen.getByRole('button', { name: 'Zarejestruj się' }));
      await user.click(screen.getByRole('button', { name: 'Zapomniałeś hasła?' }));
      expect(onSwitchMode.mock.calls).toEqual([['register'], ['reset']]);
    });
  });

  describe('rejestracja', () => {
    const fill = async (user: ReturnType<typeof userEvent.setup>, password: string, confirm = password) => {
      await user.type(screen.getByLabelText('Imię'), 'Jan');
      await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
      await user.type(screen.getByLabelText('Hasło'), password);
      await user.type(screen.getByPlaceholderText('Powtórz hasło'), confirm);
    };

    it('tworzy konto przy haśle spełniającym wymagania', async () => {
      const { user, onClose } = renderModal('register');
      await fill(user, STRONG_PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Utwórz konto' }));

      expect(await screen.findByText('Lista podróży')).toBeInTheDocument();
      expect(register).toHaveBeenCalledExactlyOnceWith('jan@example.com', STRONG_PASSWORD, 'Jan');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['za krótkie', 'Krotkie-1'],
      ['bez wielkiej litery', 'bezpieczne-haslo1'],
      ['bez cyfry', 'Bezpieczne-Haslo'],
      ['bez znaku specjalnego', 'BezpieczneHaslo1'],
    ])('odrzuca hasło %s', async (_, password) => {
      const { user } = renderModal('register');
      await fill(user, password);
      await user.click(screen.getByRole('button', { name: 'Utwórz konto' }));

      expect(await screen.findByText('Hasło nie spełnia wszystkich wymagań albo hasła się różnią.')).toBeInTheDocument();
      expect(register).not.toHaveBeenCalled();
    });

    it('odrzuca różne hasła i podpowiada to pod polem', async () => {
      const { user } = renderModal('register');
      await fill(user, STRONG_PASSWORD, 'Inne-Haslo-12345');
      expect(screen.getByText('Hasła nie są identyczne.')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Utwórz konto' }));
      expect(register).not.toHaveBeenCalled();
    });

    it('zaznacza spełnione wymagania hasła na zielono, niespełnione na czerwono', async () => {
      const { user } = renderModal('register');
      expect(screen.getByText('Min. 12 znaków')).toHaveClass('text-stone-400');

      await user.type(screen.getByLabelText('Hasło'), 'abc1');
      expect(screen.getByText('Min. 12 znaków')).toHaveClass('text-red-500');
      expect(screen.getByText('Min. 1 cyfra')).toHaveClass('text-emerald-600');
      expect(screen.getByText('Znak specjalny')).toHaveClass('text-red-500');
    });

    it('pokazuje błąd z serwera, np. zajęty adres e-mail', async () => {
      vi.mocked(register).mockRejectedValue(new Error('Konto z tym adresem e-mail już istnieje.'));
      const { user, onClose } = renderModal('register');
      await fill(user, STRONG_PASSWORD);
      await user.click(screen.getByRole('button', { name: 'Utwórz konto' }));

      expect(await screen.findByText('Konto z tym adresem e-mail już istnieje.')).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe('reset hasła', () => {
    it('pyta tylko o e-mail i potwierdza wysłanie linku', async () => {
      const { user, onClose } = renderModal('reset');
      expect(screen.queryByLabelText('Hasło')).not.toBeInTheDocument();

      await user.type(screen.getByLabelText('Adres e-mail'), 'jan@example.com');
      await user.click(screen.getByRole('button', { name: 'Wyślij link' }));

      expect(await screen.findByText('Link resetujący został wysłany na Twój e-mail!')).toBeInTheDocument();
      expect(requestPasswordReset).toHaveBeenCalledExactlyOnceWith('jan@example.com');
      expect(onClose).not.toHaveBeenCalled();
    });

    it('pozwala wrócić do logowania', async () => {
      const { user, onSwitchMode } = renderModal('reset');
      await user.click(screen.getByRole('button', { name: /Wróć do logowania/ }));
      expect(onSwitchMode).toHaveBeenCalledWith('login');
    });
  });

  describe('pokazywanie hasła', () => {
    it('przycisk przy haśle ma nazwę i przełącza widoczność', async () => {
      const { user } = renderModal('login');
      const password = screen.getByLabelText('Hasło');
      await user.type(password, 'tajne-haslo');

      const toggle = screen.getByRole('button', { name: 'Pokaż hasło' });
      expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await user.click(toggle);

      expect(password).toHaveAttribute('type', 'text');
      expect(screen.getByRole('button', { name: 'Ukryj hasło' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('przy rejestracji powtórzone hasło ma osobny przełącznik', async () => {
      const { user } = renderModal('register');
      await user.click(screen.getByRole('button', { name: 'Pokaż powtórzone hasło' }));
      expect(screen.getByPlaceholderText('Powtórz hasło')).toHaveAttribute('type', 'text');
      expect(screen.getByLabelText('Hasło')).toHaveAttribute('type', 'password');
    });
  });

  describe('zamykanie', () => {
    it('zamyka się przyciskiem i klawiszem Escape', async () => {
      const { user, onClose } = renderModal('login');
      await user.click(screen.getByRole('button', { name: 'Zamknij' }));
      await user.keyboard('{Escape}');
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(2));
    });
  });
});
