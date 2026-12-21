import React, { useEffect, useState } from 'react';
import { Trash2, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import { Project } from '../types';
import { NumInput } from './NumInput';
import { DateInput } from './DateInput';
import { confirmDialog, alertDialog } from './Dialogs';
import { PAYMENT_METHODS, knownMethod } from './PayDialog';

const money = (v: number) => new Intl.NumberFormat('ru-RU').format(Math.round(v || 0)).replace(/ /g, '\u00a0') + '\u00a0₸';
const dmy = (d?: string | null) => (d ? d.slice(0, 10).split('-').reverse().join('.') : '');

interface Payment {
  id: number; paid_at: string | null; amount: number; method?: string; comment?: string; created_by?: string;
}
interface Summary { payments: Payment[]; total_price?: number; total_paid: number; debt_amount: number; payment_status: string }

const errText = async (res: Response) => {
  try { const j = await res.json(); return typeof j.detail === 'string' ? j.detail : 'Ошибка'; } catch { return 'Ошибка'; }
};

/** Журнал оплат заказчика по проекту: список платежей, добавить, удалить (удаляет руководитель). */
export const PaymentsJournal: React.FC<{
  project: Project;
  isOwner: boolean;
  onChanged: (s: Summary) => void;
}> = ({ project, isOwner, onChanged }) => {
  const [data, setData] = useState<Summary | null>(null);
  const [adding, setAdding] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const [amount, setAmount] = useState(0);
  const [paidAt, setPaidAt] = useState(today);
  const [method, setMethod] = useState(knownMethod(project.payment_method));
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await fetch(`/api/projects/${project.id}/payments`);
    if (res.ok) setData(await res.json());
  };
  useEffect(() => { setData(null); load(); /* eslint-disable-next-line */ }, [project.id]);

  const apply = (s: Summary) => { setData(s); onChanged(s); };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!(amount > 0) || busy) return;
    setBusy(true);
    const res = await fetch(`/api/projects/${project.id}/payments`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, paid_at: paidAt, method, comment }),
    });
    setBusy(false);
    if (!res.ok) { await alertDialog(await errText(res)); return; }
    apply(await res.json());
    setAmount(0); setComment(''); setAdding(false);
  };

  const remove = async (p: Payment) => {
    if (!(await confirmDialog(`Удалить оплату ${money(p.amount)} от ${dmy(p.paid_at)}?`, { danger: true }))) return;
    const res = await fetch(`/api/projects/${project.id}/payments/${p.id}`, { method: 'DELETE' });
    if (!res.ok) { await alertDialog(await errText(res)); return; }
    apply(await res.json());
  };

  const debt = data ? data.debt_amount : Math.max(0, project.total_price - project.total_paid);

  return (
    <div className="mt-5 pt-4 border-t border-slate-800">
      <div className="flex items-center justify-between mb-2">
        <div className="font-bold text-slate-300">Журнал оплат заказчика</div>
        {!adding && (
          <button type="button" onClick={() => { setAmount(debt > 0 ? debt : 0); setAdding(true); }}
            className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30">
            + Внести оплату
          </button>
        )}
      </div>

      {adding && (
        <form onSubmit={add} className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-3 p-3 bg-slate-900 rounded-xl border border-slate-800">
          <div>
            <label className="block text-slate-500 mb-1">Сумма (₸)</label>
            <NumInput value={amount} onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-emerald-400 font-bold" />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Дата</label>
            <DateInput value={paidAt} onChange={(e) => setPaidAt(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-bright" />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Способ</label>
            <select value={method} onChange={(e) => setMethod(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-bright">
              {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div className="col-span-2 sm:col-span-2">
            <label className="block text-slate-500 mb-1">Комментарий</label>
            <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="аванс, остаток, № платёжки"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-bright" />
          </div>
          <div className="col-span-2 sm:col-span-5 flex gap-2 justify-end">
            <button type="button" onClick={() => setAdding(false)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 font-semibold">Отмена</button>
            <button type="submit" disabled={!(amount > 0) || busy}
              className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold">Сохранить</button>
          </div>
        </form>
      )}

      {!data ? (
        <div className="text-slate-500">Загрузка…</div>
      ) : data.payments.length === 0 ? (
        <div className="text-slate-500">Оплат пока нет.</div>
      ) : (
        <table className="w-full text-left">
          <tbody className="divide-y divide-slate-800">
            {[...data.payments].reverse().map(p => (
              <tr key={p.id}>
                <td className="py-1.5 pr-3 text-slate-400 whitespace-nowrap align-top">{dmy(p.paid_at)}</td>
                <td className="py-1.5 pr-3 font-bold whitespace-nowrap align-top text-emerald-400">{money(p.amount)}</td>
                <td className="py-1.5 pr-3 text-slate-300 whitespace-nowrap align-top">{p.method || ''}</td>
                <td className="py-1.5 pr-3 text-slate-500 align-top">
                  {p.comment || ''}{p.created_by && p.created_by !== 'миграция' ? `${p.comment ? ' · ' : ''}${p.created_by}` : ''}
                </td>
                <td className="py-1.5 text-right whitespace-nowrap align-top">
                  {isOwner && (
                    <button type="button" onClick={() => remove(p)} title="Удалить оплату"
                      className="text-slate-600 hover:text-rose-400 align-middle"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};

interface CheckItem { key: string; label: string; ok: boolean; blocking: boolean; detail: string }

/** Закрытие проекта: чек-лист (ссылка на результат, оплата заказчика, выплаты исполнителям). */
export const CloseProjectButton: React.FC<{
  project: Project;
  onClose: () => Promise<boolean | void>;
}> = ({ project, onClose }) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<CheckItem[]>([]);
  const [canClose, setCanClose] = useState(false);
  const [allOk, setAllOk] = useState(false);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);

  if (project.status === 'completed') return null;

  const start = async () => {
    const res = await fetch(`/api/projects/${project.id}/close-check`);
    if (!res.ok) { await alertDialog(await errText(res)); return; }
    const j = await res.json();
    setItems(j.items); setCanClose(j.can_close); setAllOk(j.all_ok); setAck(false); setOpen(true);
  };

  const doClose = async () => {
    setBusy(true);
    if (busy) return;
    try { const ok = await onClose(); if (ok !== false) setOpen(false); } finally { setBusy(false); }
  };

  return (
    <>
      <button type="button" onClick={start}
        className="text-xs font-bold px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5">
        <CheckCircle2 className="w-4 h-4" /> Закрыть проект
      </button>
      {open && (
        <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 text-sm">
            <div className="flex items-start justify-between mb-4">
              <div className="text-lg font-black text-bright">Закрыть проект {project.project_number || ''}</div>
              <button type="button" onClick={() => setOpen(false)} className="text-slate-500 hover:text-bright"><X className="w-4 h-4" /></button>
            </div>
            <ul className="space-y-2 mb-4">
              {items.map(i => (
                <li key={i.key} className="flex items-start gap-2">
                  {i.ok
                    ? <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
                    : <AlertTriangle className={`w-4 h-4 mt-0.5 shrink-0 ${i.blocking ? 'text-rose-400' : 'text-amber-400'}`} />}
                  <div>
                    <div className={i.ok ? 'text-slate-300' : 'text-bright font-semibold'}>{i.label}</div>
                    {!i.ok && <div className={i.blocking ? 'text-rose-300' : 'text-amber-300'}>{i.detail}</div>}
                  </div>
                </li>
              ))}
            </ul>
            {canClose && !allOk && (
              <label className="flex items-start gap-2 mb-4 text-slate-300 cursor-pointer">
                <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5" />
                <span>Закрыть всё равно: остаток оплат и выплат закрою отдельно</span>
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 rounded-lg bg-slate-800 text-slate-300 font-semibold">Отмена</button>
              <button type="button" onClick={doClose} disabled={!canClose || (!allOk && !ack) || busy}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold">
                Закрыть проект
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
