import React, { useState } from 'react';

const inputCls =
  'w-full bg-sunken border border-line rounded-xl px-3.5 py-2.5 text-sm text-bright focus:outline-none focus:border-accent';

/** Смена своего пароля: старый, новый (от 8 символов), повтор → PUT /api/auth/me/password. */
export const ChangePasswordForm: React.FC = () => {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    if (newPassword.length < 8) { setError('Новый пароль — не короче 8 символов'); return; }
    if (newPassword !== repeat) { setError('Новый пароль и повтор не совпадают'); return; }
    if (newPassword === oldPassword) { setError('Новый пароль совпадает со старым'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/me/password', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        const detail = d?.detail;
        setError(
          typeof detail === 'string' ? detail
            : Array.isArray(detail) ? detail.map((x: any) => x?.msg).filter(Boolean).join('; ') || 'Не удалось сменить пароль'
            : res.status === 404 ? 'Смена пароля пока недоступна на сервере' : 'Не удалось сменить пароль'
        );
        return;
      }
      setOldPassword(''); setNewPassword(''); setRepeat('');
      setDone(true);
    } catch {
      setError('Не удалось подключиться к серверу');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3.5 max-w-sm">
      <div>
        <label htmlFor="pw-old" className="block text-xs font-semibold text-muted mb-1.5">Текущий пароль</label>
        <input id="pw-old" type="password" required autoComplete="current-password"
          value={oldPassword} onChange={e => { setOldPassword(e.target.value); setDone(false); }} className={inputCls} />
      </div>
      <div>
        <label htmlFor="pw-new" className="block text-xs font-semibold text-muted mb-1.5">Новый пароль (от 8 символов)</label>
        <input id="pw-new" type="password" required minLength={8} autoComplete="new-password"
          value={newPassword} onChange={e => { setNewPassword(e.target.value); setDone(false); }} className={inputCls} />
      </div>
      <div>
        <label htmlFor="pw-repeat" className="block text-xs font-semibold text-muted mb-1.5">Повторите новый пароль</label>
        <input id="pw-repeat" type="password" required autoComplete="new-password"
          value={repeat} onChange={e => { setRepeat(e.target.value); setDone(false); }} className={inputCls} />
      </div>
      {error && (
        <div role="alert" className="p-2.5 rounded-xl bg-accent/15 border border-accent/30 text-xs text-accent-soft font-medium">
          {error}
        </div>
      )}
      {done && <div className="text-sm text-emerald-300">Пароль изменён. В следующий раз входите с новым паролем.</div>}
      <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold text-sm disabled:opacity-60">
        {busy ? 'Сохранение…' : 'Сменить пароль'}
      </button>
    </form>
  );
};
