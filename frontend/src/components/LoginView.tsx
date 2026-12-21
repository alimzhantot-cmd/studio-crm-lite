import React, { useState } from 'react';
import BrandLogo from './BrandLogo';

export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  role: 'owner';
  is_active?: boolean;
}

interface LoginViewProps {
  onSuccess: (user: AuthUser) => void;
  /** Вход поверх приложения после истёкшей сессии (фон прозрачный, введённое под окном сохраняется) */
  sessionExpired?: boolean;
}

const inputCls =
  'w-full bg-sunken border border-line rounded-xl px-3.5 py-2.5 text-sm text-bright focus:outline-none focus:border-accent';

export const LoginView: React.FC<LoginViewProps> = ({ onSuccess, sessionExpired = false }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.detail || 'Неверный логин или пароль');
        return;
      }
      onSuccess(data);
    } catch {
      setError('Не удалось подключиться к серверу');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`min-h-screen text-ink flex items-center justify-center p-4 ${sessionExpired ? '' : 'bg-sunken'}`}>
      <div className="w-full max-w-sm bg-panel border border-line rounded-[15px] p-7 space-y-6">
        <BrandLogo />
        <div>
          <h1 className="text-xl font-bold text-bright">{sessionExpired ? 'Сессия истекла' : 'Вход'}</h1>
          <p className="text-xs text-muted mt-1">
            {sessionExpired
              ? 'Войдите снова — открытый раздел и введённые данные останутся на месте.'
              : 'Введите логин и пароль'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-xs font-semibold text-muted mb-1.5">Логин</label>
            <input
              id="login-username"
              required
              autoFocus
              autoComplete="username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-muted mb-1.5">Пароль</label>
            <input
              id="login-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className={inputCls}
            />
          </div>

          {error && (
            <div role="alert" className="p-2.5 rounded-xl bg-accent/15 border border-accent/30 text-xs text-accent-soft font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-3 rounded-xl bg-accent hover:bg-accent-hover text-white font-bold text-sm transition-colors disabled:opacity-60"
          >
            {isSubmitting ? 'Вход…' : 'Войти'}
          </button>
        </form>
      </div>
    </div>
  );
};
