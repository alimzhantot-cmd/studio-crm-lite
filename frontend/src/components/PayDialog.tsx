import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Wallet } from 'lucide-react';

// Нейтральный список способов оплаты.
export const PAYMENT_METHODS = ['Безнал', 'Карта', 'Наличные', 'Перевод'];

/** Способ из списка — как есть, иначе (старая запись, пусто) — Безнал. */
export const knownMethod = (m?: string | null) => (m && PAYMENT_METHODS.includes(m) ? m : 'Безнал');

const parseSum = (s: string) => Number(s.replace(/[\s ₸]/g, '').replace(',', '.'));

interface PayDialogOpts {
  text: string;
  title: string;
  okLabel: string;
  initial: number;
  method?: string;
}
export interface PayDialogResult { amount: number; method: string }

const PayDialogView: React.FC<{ o: PayDialogOpts; done: (r: PayDialogResult | null) => void }> = ({ o, done }) => {
  const [amount, setAmount] = useState(String(Math.round(o.initial * 100) / 100));
  const [method, setMethod] = useState(knownMethod(o.method));
  const [err, setErr] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done]);

  const submit = () => {
    const v = parseSum(amount);
    if (!Number.isFinite(v) || v <= 0) { setErr('Введите сумму больше нуля'); return; }
    done({ amount: v, method });
  };

  return (
    <div data-keep-open="1" className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl p-6" role="dialog" aria-modal="true">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-info-fg bg-info/15">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-bright leading-tight">{o.title}</h2>
            <p className="text-sm text-slate-300 mt-1.5 whitespace-pre-line break-words">{o.text}</p>
          </div>
        </div>

        <label className="block text-xs text-slate-400 font-semibold mt-4 mb-1">Сумма (₸)</label>
        <input
          autoFocus
          value={amount}
          onChange={e => { setAmount(e.target.value); setErr(''); }}
          onKeyDown={e => { if (e.key === 'Enter') submit(); }}
          className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-bright focus:outline-none focus:border-accent"
        />
        <label className="block text-xs text-slate-400 font-semibold mt-3 mb-1">Способ оплаты</label>
        <select
          value={method}
          onChange={e => setMethod(e.target.value)}
          className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sm text-bright focus:outline-none focus:border-accent"
        >
          {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
        {err && <div className="text-[12px] text-debt mt-2">{err}</div>}

        <div className="flex items-center justify-end gap-3 mt-6">
          <button type="button" onClick={() => done(null)}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-sm">Отмена</button>
          <button type="button" onClick={submit}
            className="px-5 py-2 rounded-xl text-white font-semibold text-sm bg-info hover:bg-info-hover">{o.okLabel}</button>
        </div>
      </div>
    </div>
  );
};

/** Окно «сумма + способ оплаты» . Отмена — null. */
export const payDialog = (o: PayDialogOpts) =>
  new Promise<PayDialogResult | null>(resolve => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (r: PayDialogResult | null) => {
      root.unmount();
      host.remove();
      resolve(r);
    };
    root.render(<PayDialogView o={o} done={done} />);
  });
