import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Star, Repeat, Award, Crown } from 'lucide-react';

// Уровни клиента по числу проектов: 2–4 повторный, 5–9 постоянный, 10–19 ключевой, 20+ VIP
const RANKS = [
  { min: 20, label: 'VIP', Icon: Crown, solid: 'bg-gradient-to-br from-accent to-gold text-white border-owed/70 shadow-[0_0_10px_rgba(240,182,74,0.45)]', dot: 'rgb(var(--owed))' },
  { min: 10, label: 'Ключевой', Icon: Award, solid: 'bg-amber-400/20 text-amber-300 border-amber-400/60', dot: 'rgb(var(--amber-400))' },
  { min: 5, label: 'Постоянный', Icon: Star, solid: 'bg-sky-400/20 text-sky-300 border-sky-400/60', dot: 'rgb(var(--sky-400))' },
  { min: 2, label: 'Повторный', Icon: Repeat, solid: 'bg-emerald-400/20 text-emerald-300 border-emerald-400/60', dot: 'rgb(var(--emerald-400))' },
];

// Уровни аутсорсера: 5 / 10 / 20 / 30+ проектов
const OUT_RANKS = [
  { min: 30, label: 'Мастер', Icon: Crown, solid: RANKS[0].solid, dot: 'rgb(var(--owed))' },
  { min: 20, label: 'Профи', Icon: Award, solid: RANKS[1].solid, dot: 'rgb(var(--amber-400))' },
  { min: 10, label: 'Надёжный', Icon: Star, solid: RANKS[2].solid, dot: 'rgb(var(--sky-400))' },
  { min: 5, label: 'Проверенный', Icon: Repeat, solid: RANKS[3].solid, dot: 'rgb(var(--emerald-400))' },
];

export const getRank = (count: number, kind: 'customer' | 'outsourcer' = 'customer') =>
  (kind === 'outsourcer' ? OUT_RANKS : RANKS).find(r => count >= r.min) || null;

const plural = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'проект' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'проекта' : 'проектов');

// Значок уровня клиента (variant="icon" — круглый значок перед именем; "pill" — крупная метка для карточки) с аккуратной подсказкой
export const RankBadge: React.FC<{ count: number; variant?: 'icon' | 'pill'; kind?: 'customer' | 'outsourcer' }> = ({ count, variant = 'icon', kind = 'customer' }) => {
  const rank = getRank(count, kind);
  const ref = useRef<HTMLSpanElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  if (!rank) return null;
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setTip({ x: r.left + r.width / 2, y: r.bottom + 8 });
  };
  const { Icon } = rank;
  return (
    <>
      <span
        ref={ref}
        onMouseEnter={show}
        onMouseLeave={() => setTip(null)}
        className={`inline-flex items-center justify-center border shrink-0 cursor-default ${rank.solid} ${
          variant === 'icon' ? 'w-5 h-5 rounded-full' : 'gap-1.5 px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap'
        }`}
      >
        <Icon className={variant === 'icon' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        {variant === 'pill' && <span>{rank.label}</span>}
      </span>
      {tip &&
        createPortal(
          <div
            style={{ left: tip.x, top: tip.y, transform: 'translateX(-50%)' }}
            className="fixed z-[100] pointer-events-none px-3 py-1.5 rounded-lg bg-sunken border border-slate-700 shadow-xl text-xs text-bright whitespace-nowrap flex items-center gap-2"
          >
            <span className="w-2 h-2 rounded-full" style={{ background: rank.dot }} />
            <span className="font-semibold">{kind === 'outsourcer' ? `${rank.label} исполнитель` : `${rank.label} клиент`}</span>
            <span className="text-slate-400">· {count} {plural(count)}</span>
          </div>,
          document.body
        )}
    </>
  );
};
