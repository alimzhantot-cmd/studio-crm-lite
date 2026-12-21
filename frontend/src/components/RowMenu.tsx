import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';

export interface RowMenuItem {
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  onClick: (e: React.MouseEvent) => void;
}

// Кнопка «три точки» в строке таблицы: по клику — меню действий (редактировать, удалить…)
export const RowMenu: React.FC<{ items: RowMenuItem[] }> = ({ items }) => {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [pos]);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (pos) { setPos(null); return; }
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const menuH = items.length * 38 + 12;
    const y = r.bottom + 6 + menuH > window.innerHeight ? r.top - menuH - 6 : r.bottom + 6;
    setPos({ x: Math.max(8, r.right - 176), y });
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        title="Действия"
        className="p-1.5 rounded-lg text-slate-400 hover:text-bright hover:bg-slate-800 transition-colors"
      >
        <MoreHorizontal className="w-5 h-5" />
      </button>
      {pos &&
        createPortal(
          <div
            style={{ left: pos.x, top: pos.y }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[100] w-44 rounded-xl border border-slate-700 bg-sunken shadow-2xl p-1.5"
          >
            {items.map((it, i) => (
              <button
                key={i}
                type="button"
                onClick={(e) => { setPos(null); it.onClick(e); }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-left transition-colors ${
                  it.danger ? 'text-rose-400 hover:bg-rose-500/10' : 'text-slate-200 hover:bg-slate-800'
                }`}
              >
                {it.icon}
                <span>{it.label}</span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
};
