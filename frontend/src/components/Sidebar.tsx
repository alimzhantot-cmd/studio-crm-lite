import React, { useState } from 'react';
import { LayoutDashboard, TrendingUp, Film, KanbanSquare, Contact2, Wallet, LogOut, KeyRound, X } from 'lucide-react';
import { AuthUser } from './LoginView';
import { MobileNav } from './MobileNav';
import BrandLogo from './BrandLogo';
import { ChangePasswordForm } from './ChangePasswordForm';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  user: AuthUser;
  brandName: string;
  onLogout: () => void;
}

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Дашборд', icon: LayoutDashboard },
  { id: 'leads', label: 'Заявки', icon: KanbanSquare },
  { id: 'projects', label: 'Проекты', icon: Film },
  { id: 'expenses', label: 'Расходы и касса', icon: Wallet },
  { id: 'executive', label: 'Финансы', icon: TrendingUp },
  { id: 'customers', label: 'База заказчиков', icon: Contact2 },
];

/** Окно смены пароля (открывается из меню). */
const PasswordModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
    <div className="bg-panel border border-line rounded-[15px] w-full max-w-sm p-6" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-bright">Смена пароля</h2>
        <button onClick={onClose} aria-label="Закрыть" className="w-9 h-9 flex items-center justify-center rounded-lg text-muted hover:text-bright">
          <X className="w-5 h-5" />
        </button>
      </div>
      <ChangePasswordForm />
    </div>
  </div>
);

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab, user, brandName, onLogout }) => {
  const [pwOpen, setPwOpen] = useState(false);

  return (
    <>
    {pwOpen && <PasswordModal onClose={() => setPwOpen(false)} />}
    <MobileNav
      items={NAV_ITEMS}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      userName={user.display_name}
      roleLabel="Руководитель"
      onLogout={onLogout}
      onChangePassword={() => setPwOpen(true)}
    />
    <aside className="hidden lg:flex w-64 bg-panel/95 backdrop-blur-md border-r border-line flex-col justify-between shrink-0 h-screen sticky top-0 z-30 select-none">
      <div className="px-3.5 py-4 flex flex-col gap-3 min-h-0 overflow-y-auto">
        <button
          onClick={() => setActiveTab('dashboard')}
          className="flex flex-col gap-2.5 px-3 py-1 text-left group"
          aria-label={`На дашборд ${brandName}`}
        >
          <div className="flex items-center justify-between">
            <BrandLogo className="transition-transform group-hover:scale-[1.02]" />
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent/15 border border-accent/30 text-[10.5px] font-bold text-accent-fg tracking-wide">
              <span className="w-2 h-2 rounded-full bg-accent rec-pulse" />
              <span>REC</span>
            </div>
          </div>
          <div className="text-[12px] text-muted font-medium">Учёт продакшн-студии</div>
        </button>

        <nav className="flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-[7px] rounded-[12px] text-[14px] transition-all text-left ${
                  isActive
                    ? 'bg-card text-bright font-semibold border-l-2 border-accent'
                    : 'text-muted font-medium hover:text-bright hover:bg-card'
                }`}
              >
                <Icon className={`w-[18px] h-[18px] shrink-0 transition-colors ${isActive ? 'text-accent-fg' : 'text-muted'}`} strokeWidth={1.8} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="px-3 py-3 border-t border-line flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 leading-tight pl-2">
          <div className="text-xs font-bold text-bright truncate">{user.display_name}</div>
          <div className="text-[11px] text-muted truncate">{['Руководитель', user.username].filter(t => t !== user.display_name).join(' · ')}</div>
        </div>
        <div className="flex items-center shrink-0">
          <button
            onClick={() => setPwOpen(true)}
            aria-label="Сменить пароль"
            title="Сменить пароль"
            className="flex items-center px-2 py-1.5 rounded-lg text-muted hover:text-bright hover:bg-card transition-colors"
          >
            <KeyRound className="w-4 h-4" />
          </button>
          <button
            onClick={onLogout}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs text-muted hover:text-bright hover:bg-card transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Выйти
          </button>
        </div>
      </div>
    </aside>
    </>
  );
};
