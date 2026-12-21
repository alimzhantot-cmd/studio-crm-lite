import React from 'react';
import { X } from 'lucide-react';

export const REJECT_REASONS = [
  'Дорого',
  'Выбрали другого подрядчика',
  'Перенесли или отложили',
  'Не отвечает на связь',
  'Нет бюджета',
  'Не наша услуга',
  'Передумали',
  'Нашли своими силами',
];

interface Props {
  clientName: string;
  current?: string;
  onPick: (reason: string) => void;
  onClose: () => void;
}

// Выбор причины отказа одним нажатием, без ввода текста
export const RejectModal: React.FC<Props> = ({ clientName, current, onPick, onClose }) => (
  <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
    <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wide text-accent-fg">Отказ</div>
          <h3 className="text-lg font-bold text-bright mt-0.5">{clientName}</h3>
          <p className="text-xs text-slate-400 mt-1">Выберите причину. Заявка сохранится в «Отказах».</p>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"><X className="w-5 h-5 text-accent-fg" /></button>
      </div>
      <div className="grid grid-cols-1 gap-2 mt-5">
        {REJECT_REASONS.map((r) => (
          <button
            key={r}
            onClick={() => onPick(r)}
            className={`text-left px-4 py-2.5 rounded-xl border text-sm font-medium transition-colors hover:border-accent hover:bg-accent/10 hover:text-bright ${current === r ? 'border-accent bg-accent/10 text-bright' : 'border-slate-700 text-slate-200'}`}
          >
            {r}
          </button>
        ))}
      </div>
    </div>
  </div>
);
