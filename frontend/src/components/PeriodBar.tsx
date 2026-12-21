import React from 'react';
import { DateInput } from './DateInput';
import { Calendar as CalendarIcon, X } from 'lucide-react';

export type PeriodPreset = 'today' | 'week' | 'month' | 'prev' | 'year' | 'all' | 'range';
export interface PeriodValue { preset: PeriodPreset; from: string; to: string }

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Границы периода (включительно) в виде ГГГГ-ММ-ДД; пустая строка = без ограничения
export const periodRange = (v: PeriodValue): { from: string; to: string } => {
  const t = new Date();
  switch (v.preset) {
    case 'today': return { from: ymd(t), to: ymd(t) };
    case 'week': {
      const mon = new Date(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 6) % 7));
      return { from: ymd(mon), to: ymd(t) };
    }
    case 'month': return { from: ymd(new Date(t.getFullYear(), t.getMonth(), 1)), to: ymd(new Date(t.getFullYear(), t.getMonth() + 1, 0)) };
    case 'prev': return { from: ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1)), to: ymd(new Date(t.getFullYear(), t.getMonth(), 0)) };
    case 'year': return { from: `${t.getFullYear()}-01-01`, to: ymd(t) };
    case 'range': return { from: v.from, to: v.to };
    default: return { from: '', to: '' };
  }
};

export const inPeriod = (date: string | undefined | null, v: PeriodValue) => {
  const { from, to } = periodRange(v);
  if (!from && !to) return true;
  if (!date) return false;
  const d = date.slice(0, 10);
  return (!from || d >= from) && (!to || d <= to);
};

const PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: 'today', label: 'Сегодня' },
  { id: 'week', label: 'Неделя' },
  { id: 'month', label: 'Этот месяц' },
  { id: 'prev', label: 'Прошлый месяц' },
  { id: 'year', label: 'Текущий год' },
  { id: 'all', label: 'Всё время' },
];

export const PeriodBar: React.FC<{ value: PeriodValue; onChange: (v: PeriodValue) => void }> = ({ value, onChange }) => (
  <div className="flex items-center gap-2 flex-wrap">
    {PRESETS.map(p => (
      <button
        key={p.id}
        onClick={() => onChange({ preset: p.id, from: '', to: '' })}
        className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
          value.preset === p.id ? 'bg-accent text-white shadow-md shadow-accent/20 font-bold' : 'bg-slate-800 text-slate-400 hover:text-bright hover:bg-slate-700/80'
        }`}
      >
        {p.label}
      </button>
    ))}
    <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-700 whitespace-nowrap">
      <CalendarIcon className="w-3.5 h-3.5 text-accent-soft shrink-0" />
      <span className="text-slate-400 font-medium text-[11px]">с:</span>
      <DateInput
        
        value={value.preset === 'range' ? value.from : ''}
        onChange={(e) => onChange({ preset: 'range', from: e.target.value, to: value.preset === 'range' ? value.to : '' })}
        className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-xs font-medium text-bright focus:outline-none focus:border-accent w-[115px] cursor-pointer"
      />
      <span className="text-slate-400 font-medium text-[11px]">по:</span>
      <DateInput
        
        value={value.preset === 'range' ? value.to : ''}
        onChange={(e) => onChange({ preset: 'range', from: value.preset === 'range' ? value.from : '', to: e.target.value })}
        className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-xs font-medium text-bright focus:outline-none focus:border-accent w-[115px] cursor-pointer"
      />
      {value.preset === 'range' && (
        <button onClick={() => onChange({ preset: 'month', from: '', to: '' })} className="text-slate-400 hover:text-bright p-0.5 rounded hover:bg-slate-800" title="Сбросить даты">
          <X className="w-3 h-3 text-accent-fg" />
        </button>
      )}
    </div>
  </div>
);
