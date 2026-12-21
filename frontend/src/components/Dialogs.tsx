import React, { useEffect, useState } from 'react';
import { AlertTriangle, Info, KeyRound } from 'lucide-react';

// Фирменные окна вместо системных confirm / alert / prompt.
// Использование: if (!(await confirmDialog('Удалить?'))) return;  await alertDialog('Ошибка');  const s = await promptDialog('Пароль', { secret: true });

type DialogReq =
  | { kind: 'confirm'; text: string; title?: string; okLabel?: string; danger: boolean; resolve: (v: boolean) => void }
  | { kind: 'alert'; text: string; title?: string; resolve: () => void }
  | { kind: 'prompt'; text: string; secret?: boolean; initial?: string; title?: string; okLabel?: string; resolve: (v: string | null) => void };

let push: ((d: DialogReq) => void) | null = null;

export const confirmDialog = (text: string, opts: { title?: string; okLabel?: string; danger?: boolean } = {}) =>
  new Promise<boolean>(resolve => {
    if (!push) return resolve(window.confirm(text));
    push({ kind: 'confirm', text, title: opts.title, okLabel: opts.okLabel, danger: opts.danger ?? /удал/i.test(text), resolve });
  });

export const alertDialog = (text: string, title?: string) =>
  new Promise<void>(resolve => {
    if (!push) { window.alert(text); return resolve(); }
    push({ kind: 'alert', text, title, resolve });
  });

export const promptDialog = (text: string, opts: { secret?: boolean; initial?: string; title?: string; okLabel?: string } = {}) =>
  new Promise<string | null>(resolve => {
    if (!push) return resolve(window.prompt(text, opts.initial));
    push({ kind: 'prompt', text, secret: opts.secret, initial: opts.initial, title: opts.title, okLabel: opts.okLabel, resolve });
  });

export const DialogHost: React.FC = () => {
  const [queue, setQueue] = useState<DialogReq[]>([]);
  const [value, setValue] = useState('');

  useEffect(() => {
    push = d => setQueue(q => [...q, d]);
    return () => { push = null; };
  }, []);

  const cur = queue[0];
  useEffect(() => { setValue(cur && cur.kind === 'prompt' ? cur.initial || '' : ''); }, [cur]);

  const close = (result?: any) => {
    if (!cur) return;
    (cur.resolve as any)(result);
    setQueue(q => q.slice(1));
  };

  useEffect(() => {
    if (!cur) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(cur.kind === 'confirm' ? false : cur.kind === 'prompt' ? null : undefined);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cur]);

  if (!cur) return null;

  const danger = cur.kind === 'confirm' && cur.danger;
  const title =
    cur.kind === 'prompt' ? cur.title || 'Введите значение'
    : cur.title || (cur.kind === 'alert' ? 'Внимание' : danger ? 'Подтвердите удаление' : 'Подтвердите действие');
  const Icon = cur.kind === 'prompt' ? KeyRound : cur.kind === 'alert' ? Info : AlertTriangle;
  const iconColor = danger ? 'text-debt bg-accent/15' : 'text-info-fg bg-info/15';

  return (
    <div data-keep-open="1" className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={e => {
      if (e.target === e.currentTarget && cur.kind !== 'prompt') close(cur.kind === 'confirm' ? false : undefined);
    }}>
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl p-6" role="dialog" aria-modal="true">
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconColor}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-bright leading-tight">{title}</h2>
            <p className="text-sm text-slate-300 mt-1.5 whitespace-pre-line break-words">{cur.text}</p>
          </div>
        </div>

        {cur.kind === 'prompt' && (
          <input
            autoFocus
            type={cur.secret ? 'password' : 'text'}
            autoComplete="new-password"
            value={value}
            onChange={e => setValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') close(value); }}
            className="mt-4 w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-bright focus:outline-none focus:border-accent"
          />
        )}

        <div className="flex items-center justify-end gap-3 mt-6">
          {cur.kind !== 'alert' && (
            <button
              type="button"
              onClick={() => close(cur.kind === 'confirm' ? false : null)}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-sm"
            >
              Отмена
            </button>
          )}
          <button
            type="button"
            autoFocus={cur.kind !== 'prompt'}
            onClick={() => close(cur.kind === 'confirm' ? true : cur.kind === 'prompt' ? value : undefined)}
            className={`px-5 py-2 rounded-xl text-white font-semibold text-sm ${danger ? 'bg-accent hover:bg-accent-hover' : 'bg-info hover:bg-info-hover'}`}
          >
            {cur.kind === 'confirm' ? (cur.okLabel || (danger ? 'Удалить' : 'Да')) : cur.kind === 'prompt' ? (cur.okLabel || 'Сохранить') : 'Понятно'}
          </button>
        </div>
      </div>
    </div>
  );
};
