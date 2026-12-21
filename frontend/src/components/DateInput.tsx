import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const DOW = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

interface Props {
  value: string; // ГГГГ-ММ-ДД или ''
  onChange: (e: { target: { value: string } }) => void;
  className?: string;
  title?: string;
  placeholder?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
  [key: string]: any;
}

/** Замена <input type="date"> в стиле CRM: календарь открывается под полем, значение — строка ГГГГ-ММ-ДД. */
export const DateInput: React.FC<Props> = ({ value, onChange, className = '', title, placeholder = 'дд.мм.гггг', disabled, min, max }) => {
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const today = new Date();
  const sel = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });

  const openPopup = () => {
    if (disabled) return;
    if (sel) setView({ y: +sel.slice(0, 4), m: +sel.slice(5, 7) - 1 });
    else setView({ y: today.getFullYear(), m: today.getMonth() });
    const r = btnRef.current?.getBoundingClientRect();
    if (r) {
      const W = 288, H = 340;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
      const top = r.bottom + 6 + H > window.innerHeight ? Math.max(8, r.top - H - 6) : r.bottom + 6;
      setPos({ left, top });
    }
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', () => setOpen(false), { once: true, capture: true });
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const pick = (v: string) => { onChange({ target: { value: v } }); setOpen(false); };
  const shift = (dm: number) => {
    const d = new Date(view.y, view.m + dm, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };

  const first = new Date(view.y, view.m, 1);
  const offset = (first.getDay() + 6) % 7; // понедельник — первый
  const daysIn = new Date(view.y, view.m + 1, 0).getDate();
  const cells: { y: number; m: number; d: number; out: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const dt = new Date(view.y, view.m, 1 - offset + i);
    cells.push({ y: dt.getFullYear(), m: dt.getMonth(), d: dt.getDate(), out: dt.getMonth() !== view.m });
  }
  void daysIn;
  const todayIso = iso(today.getFullYear(), today.getMonth(), today.getDate());
  const text = sel ? `${sel.slice(8, 10)}.${sel.slice(5, 7)}.${sel.slice(0, 4)}` : '';
  const navBtn = 'w-7 h-7 flex items-center justify-center rounded-lg text-muted hover:text-bright hover:bg-card';

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        title={title}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPopup())}
        className={`${className} text-left whitespace-nowrap cursor-pointer ${text ? '' : 'text-slate-500'}`}
      >
        {text || placeholder}
      </button>
      {open && createPortal(
        <div
          ref={popRef}
          style={{ left: pos.left, top: pos.top, width: 288 }}
          className="fixed z-[200] rounded-2xl bg-panel border border-line shadow-2xl p-3 select-none"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex">
              <button type="button" className={navBtn} onClick={() => shift(-12)} title="Год назад"><ChevronsLeft className="w-4 h-4" /></button>
              <button type="button" className={navBtn} onClick={() => shift(-1)} title="Месяц назад"><ChevronLeft className="w-4 h-4" /></button>
            </div>
            <div className="text-sm font-bold text-bright">{MONTHS[view.m]} {view.y}</div>
            <div className="flex">
              <button type="button" className={navBtn} onClick={() => shift(1)} title="Месяц вперёд"><ChevronRight className="w-4 h-4" /></button>
              <button type="button" className={navBtn} onClick={() => shift(12)} title="Год вперёд"><ChevronsRight className="w-4 h-4" /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 text-center text-[11px] text-muted mb-1">
            {DOW.map(d => <div key={d} className="py-1">{d}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((c, i) => {
              const v = iso(c.y, c.m, c.d);
              const isSel = v === sel;
              const isToday = v === todayIso;
              const blocked = (min && v < min) || (max && v > max);
              return (
                <button
                  type="button"
                  key={i}
                  disabled={!!blocked}
                  onClick={() => pick(v)}
                  className={`h-8 rounded-lg text-sm transition-colors ${
                    isSel ? 'bg-accent text-white font-bold'
                      : c.out ? 'text-faint hover:bg-card'
                      : 'text-ink hover:bg-card'
                  } ${isToday && !isSel ? 'ring-1 ring-accent/70' : ''} ${blocked ? 'opacity-30 cursor-not-allowed' : ''}`}
                >
                  {c.d}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between mt-2 pt-2 border-t border-line text-xs font-semibold">
            <button type="button" onClick={() => pick('')} className="text-muted hover:text-bright px-2 py-1">Очистить</button>
            <button type="button" onClick={() => pick(todayIso)} className="text-accent-soft hover:text-bright px-2 py-1">Сегодня</button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
