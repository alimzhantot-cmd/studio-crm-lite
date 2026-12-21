import React, { useEffect, useState } from 'react';
import { Menu, X, LogOut, MoreHorizontal } from 'lucide-react';
import BrandLogo from './BrandLogo';

export interface MobileNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<any>;
}

interface MobileNavProps {
  items: MobileNavItem[];
  activeTab: string;
  setActiveTab: (tab: string) => void;
  userName: string;
  roleLabel: string;
  onLogout: () => void;
  onChangePassword?: () => void;
}

// Главные разделы нижней панели; остальное — в «Ещё» (выезжающее меню)
const BOTTOM_IDS = ['dashboard', 'leads', 'projects', 'customers'];

/** Мобильная навигация (<lg): верхняя панель с гамбургером, выезжающее меню, нижняя панель. */
export const MobileNav: React.FC<MobileNavProps> = ({
  items, activeTab, setActiveTab, userName, roleLabel, onLogout, onChangePassword,
}) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const go = (id: string) => { setActiveTab(id); setOpen(false); };
  const bottom = BOTTOM_IDS.map(id => items.find(i => i.id === id)).filter(Boolean) as MobileNavItem[];
  const moreActive = !BOTTOM_IDS.includes(activeTab);
  const current = items.find(i => i.id === activeTab);

  return (
    <div className="lg:hidden">
      {/* Верхняя панель */}
      <header className="fixed top-0 inset-x-0 z-40 h-14 pt-[env(safe-area-inset-top)] box-content bg-panel/95 backdrop-blur-md border-b border-line flex items-center gap-2 px-2">
        <button
          onClick={() => setOpen(true)}
          aria-label="Открыть меню"
          className="relative w-11 h-11 flex items-center justify-center rounded-xl text-bright hover:bg-card"
        >
          <Menu className="w-6 h-6" />
        </button>
        <BrandLogo showText={false} />
        <span className="ml-auto mr-1 text-[14px] font-semibold text-bright truncate">{current?.label ?? ''}</span>
      </header>

      {/* Выезжающее меню */}
      <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
        <div
          onClick={() => setOpen(false)}
          className={`absolute inset-0 bg-black/60 transition-opacity ${open ? 'opacity-100' : 'opacity-0'}`}
        />
        <aside
          className={`absolute left-0 top-0 bottom-0 w-[280px] max-w-[85vw] bg-panel border-r border-line flex flex-col transition-transform duration-200 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${open ? 'translate-x-0' : '-translate-x-full'}`}
        >
          <div className="flex items-center justify-between px-4 h-14 shrink-0">
            <BrandLogo />
            <button onClick={() => setOpen(false)} aria-label="Закрыть меню" className="w-11 h-11 flex items-center justify-center rounded-xl text-muted hover:text-bright">
              <X className="w-6 h-6" />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-1">
            {items.map(item => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => go(item.id)}
                  className={`w-full min-h-[48px] flex items-center gap-3 px-3.5 rounded-[12px] text-[15px] text-left ${
                    isActive ? 'bg-card text-bright font-semibold border-l-2 border-accent' : 'text-muted font-medium'
                  }`}
                >
                  <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-accent-fg' : ''}`} strokeWidth={1.8} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="p-3 border-t border-line flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold text-bright truncate">{userName}</div>
              <div className="text-xs text-muted">{roleLabel}</div>
              {onChangePassword && (
                <button type="button" onClick={() => { setOpen(false); onChangePassword(); }} className="min-h-[32px] text-xs text-muted hover:text-bright underline-offset-2 hover:underline">
                  Сменить пароль
                </button>
              )}
            </div>
            <button onClick={onLogout} className="min-h-[44px] flex items-center gap-1.5 px-3 rounded-lg text-sm text-muted hover:text-bright">
              <LogOut className="w-4 h-4" /> Выйти
            </button>
          </div>
        </aside>
      </div>

      {/* Нижняя панель */}
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-panel/95 backdrop-blur-md border-t border-line pb-[env(safe-area-inset-bottom)] flex">
        {bottom.map(item => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => go(item.id)}
              className={`flex-1 min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? 'text-bright font-semibold' : 'text-muted'}`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'text-accent-fg' : ''}`} strokeWidth={1.8} />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setOpen(true)}
          className={`flex-1 min-h-[56px] flex flex-col items-center justify-center gap-0.5 text-[11px] ${moreActive ? 'text-bright font-semibold' : 'text-muted'}`}
        >
          <MoreHorizontal className={`w-5 h-5 ${moreActive ? 'text-accent-fg' : ''}`} strokeWidth={1.8} />
          <span>Ещё</span>
        </button>
      </nav>
    </div>
  );
};
