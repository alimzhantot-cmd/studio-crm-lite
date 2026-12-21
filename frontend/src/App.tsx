import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Sidebar } from './components/Sidebar';
import { LoginView, AuthUser } from './components/LoginView';
import { DashboardMetrics, Project, Lead, Customer, Outsourcer, Expense, ExpenseCategory } from './types';

// Разделы грузятся отдельными файлами по мере открытия — основной файл сборки меньше, первый экран быстрее.
const DashboardView = lazy(() => import('./components/DashboardView').then(m => ({ default: m.DashboardView })));
const ExecutiveView = lazy(() => import('./components/ExecutiveView').then(m => ({ default: m.ExecutiveView })));
const ProjectsView = lazy(() => import('./components/ProjectsView').then(m => ({ default: m.ProjectsView })));
const LeadsView = lazy(() => import('./components/LeadsView').then(m => ({ default: m.LeadsView })));
const CustomersView = lazy(() => import('./components/CustomersView').then(m => ({ default: m.CustomersView })));
const ExpensesView = lazy(() => import('./components/ExpensesView').then(m => ({ default: m.ExpensesView })));

const SectionFallback: React.FC = () => (
  <div className="flex items-center justify-center h-64 text-xs text-muted font-medium">Загрузка…</div>
);

/** Текст ошибки из ответа сервера (detail), иначе запасной. */
const errorText = async (res: Response, fallback: string): Promise<string> => {
  const err = await res.json().catch(() => ({}));
  const d = err?.detail;
  if (typeof d === 'string' && d.trim()) return d;
  if (Array.isArray(d)) {
    const msg = d.map((x: any) => x?.msg).filter(Boolean).join('; ');
    if (msg) return msg;
  }
  if (res.status === 429) return 'Слишком много запросов — попробуйте через минуту';
  if (res.status === 401) return 'Сессия истекла — войдите снова, введённое сохранится';
  return fallback;
};

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-sunken text-bright flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-panel border border-line p-8 rounded-[15px] max-w-lg shadow-2xl">
            <h2 className="text-xl font-bold text-accent-soft mb-2">Произошла ошибка при загрузке</h2>
            <p className="text-xs text-muted mb-4 font-mono">{String(this.state.error?.message || this.state.error)}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-accent hover:bg-accent-hover font-semibold text-xs text-white rounded-[10px] transition-all"
            >
              Перезагрузить страницу
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ALL_TABS = ['dashboard', 'leads', 'projects', 'expenses', 'executive', 'customers'];
const BRAND = 'Studio CRM';

const MainApp: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  // Сессия истекла посреди работы: показываем вход поверх приложения, ничего не размонтируя
  const [sessionExpired, setSessionExpired] = useState(false);


  // Открытый раздел хранится в адресе (#projects и т.п.), чтобы «Обновить» не уводила на дашборд.
  const [activeTab, setActiveTab] = useState(() => {
    const h = window.location.hash.replace('#', '');
    return ALL_TABS.includes(h) ? h : 'dashboard';
  });
  useEffect(() => {
    if (window.location.hash.replace('#', '') !== activeTab) {
      window.history.replaceState(null, '', activeTab === 'dashboard' ? window.location.pathname : `#${activeTab}`);
    }
  }, [activeTab]);
  const [period, setPeriod] = useState('month');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Leads time filters
  const [leadPeriod, setLeadPeriod] = useState('all');
  const [leadDateFrom, setLeadDateFrom] = useState('');
  const [leadDateTo, setLeadDateTo] = useState('');

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [outsourcers, setOutsourcers] = useState<Outsourcer[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [notification, setNotification] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const notifyTimer = useRef<number | null>(null);
  const showNotification = (msg: string, type: 'success' | 'error' = 'success') => {
    setNotification({ text: msg, type });
    if (notifyTimer.current) window.clearTimeout(notifyTimer.current);
    notifyTimer.current = window.setTimeout(() => setNotification(null), type === 'error' ? 6000 : 3500);
  };

  useEffect(() => {
    document.title = BRAND;
  }, []);

  useEffect(() => {
    // Сессия — httpOnly cookie: браузер шлёт её сам, токенов в коде нет.
    fetch('/api/auth/me')
      .then(r => (r.ok ? r.json() : null))
      .then(user => {
        setCurrentUser(user);
      })
      .catch(() => setCurrentUser(null))
      .finally(() => setIsAuthChecking(false));
    // Любой ответ 401 (сессия истекла или пользователя отключили) — вход поверх приложения:
    // открытая вкладка и введённые в формы данные остаются под ним.
    const origFetch = window.fetch;
    window.fetch = async (...args) => {
      const res = await origFetch(...args);
      const url = String(args[0] instanceof Request ? args[0].url : args[0]);
      if (res.status === 401 && !url.includes('/api/auth/')) setSessionExpired(true);
      return res;
    };
    return () => { window.fetch = origFetch; };
  }, []);

  const handleLoginSuccess = (user: AuthUser) => {
    setSessionExpired(false);
    setIsLoading(true);
    setCurrentUser(user);
    setActiveTab('dashboard');
  };

  // Повторный вход после истёкшей сессии: тот же пользователь — остаёмся на месте и обновляем данные
  const handleReloginSuccess = (user: AuthUser) => {
    setSessionExpired(false);
    if (currentUser && user.id === currentUser.id && user.role === currentUser.role) {
      loadData();
    } else {
      handleLoginSuccess(user);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    setSessionExpired(false);
    setCurrentUser(null);
    setActiveTab('dashboard');
  };

  // Номер последнего запуска loadData: ответы устаревших запусков (сменили период, пока шла загрузка) отбрасываем
  const loadSeq = useRef(0);

  const loadData = async () => {
    if (!currentUser) return;
    const owner = currentUser.role === 'owner';
    const seq = ++loadSeq.current;
    try {
      let dashUrl = `/api/dashboard?period=${period}`;
      if (period === 'range' || dateFrom || dateTo) {
        dashUrl = `/api/dashboard?period=range`;
        if (dateFrom) dashUrl += `&date_from=${dateFrom}`;
        if (dateTo) dashUrl += `&date_to=${dateTo}`;
      }

      let leadsUrl = `/api/leads?period=${leadPeriod}`;
      if (leadPeriod === 'range' || leadDateFrom || leadDateTo) {
        leadsUrl = `/api/leads?period=range`;
        if (leadDateFrom) leadsUrl += `&date_from=${leadDateFrom}`;
        if (leadDateTo) leadsUrl += `&date_to=${leadDateTo}`;
      }

      // Каждый набор проверяется отдельно: ошибка одного не ломает остальные и не кладёт {detail} в состояние
      class LoadError extends Error { constructor(public status: number) { super(`HTTP ${status}`); } }
      const getJson = async (url: string, isList: boolean) => {
        const r = await fetch(url);
        if (!r.ok) throw new LoadError(r.status);
        const data = await r.json();
        if (isList ? !Array.isArray(data) : (!data || typeof data !== 'object' || Array.isArray(data))) throw new LoadError(0);
        return data;
      };
      const sets: { label: string; run: () => Promise<any>; apply: (d: any) => void }[] = [
        { label: 'дашборд', run: () => getJson(dashUrl, false), apply: setMetrics },
        { label: 'проекты', run: () => getJson('/api/projects', true), apply: setProjects },
        { label: 'заявки', run: () => getJson(leadsUrl, true), apply: setLeads },
        { label: 'заказчики', run: () => getJson('/api/customers', true), apply: setCustomers },
        { label: 'аутсорсеры', run: () => getJson('/api/outsourcers', true), apply: setOutsourcers },
        // расходы — только руководителю
        { label: 'расходы', run: () => (owner ? getJson('/api/expenses', true) : Promise.resolve([])), apply: setExpenses },
        { label: 'категории расходов', run: () => (owner ? getJson('/api/expense-categories', true) : Promise.resolve([])), apply: setCategories },
      ];
      const results = await Promise.allSettled(sets.map(s => s.run()));
      if (seq !== loadSeq.current) return; // пришёл ответ устаревшего запуска

      const failed: string[] = [];
      let authLost = false;
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') sets[i].apply(r.value);
        else {
          if ((r.reason as any)?.status === 401) authLost = true;
          failed.push(sets[i].label);
          console.error(`Error fetching ${sets[i].label}:`, r.reason);
        }
      });
      if (failed.length && !authLost) {
        showNotification(`Не удалось загрузить: ${failed.join(', ')}. Показаны прежние данные.`, 'error');
      }
    } catch (err) {
      console.error('Error fetching data:', err);
    } finally {
      if (seq === loadSeq.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser) {
      loadData();
    }
  }, [currentUser, period, dateFrom, dateTo, leadPeriod, leadDateFrom, leadDateTo]);

  // Project handlers
  const handleSaveProject = async (data: any): Promise<boolean> => {
    try {
      const isEdit = !!data.id;
      const url = isEdit ? `/api/projects/${data.id}` : '/api/projects';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });

      if (!res.ok) {
        showNotification(await errorText(res, 'Ошибка при сохранении проекта'), 'error');
        return false;
      }
      showNotification(isEdit ? 'Проект обновлён!' : 'Проект успешно создан!');
      await loadData();
      return true;
    } catch (err) {
      showNotification('Ошибка при сохранении проекта', 'error');
      return false;
    }
  };

  const handleDeleteProject = async (id: number) => {
    try {
      const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
      if (!res.ok) { showNotification(await errorText(res, 'Ошибка при удалении проекта'), 'error'); return; }
      showNotification('Проект удалён');
      await loadData();
    } catch (err) {
      showNotification('Ошибка при удалении проекта', 'error');
    }
  };

  // Lead handlers
  const handleSaveLead = async (data: any): Promise<boolean> => {
    try {
      const isEdit = !!data.id;
      const url = isEdit ? `/api/leads/${data.id}` : '/api/leads';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });

      if (!res.ok) {
        showNotification(await errorText(res, 'Ошибка при сохранении заявки'), 'error');
        return false;
      }
      showNotification(isEdit ? 'Заявка обновлена!' : 'Заявка добавлена!');
      await loadData();
      return true;
    } catch (err) {
      showNotification('Ошибка при сохранении заявки', 'error');
      return false;
    }
  };

  const handleMergeLeads = async (targetId: number, sourceId: number) => {
    try {
      const res = await fetch('/api/leads/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_id: targetId, source_id: sourceId })
      });
      if (!res.ok) { showNotification(await errorText(res, 'Не удалось объединить заявки'), 'error'); return; }
      showNotification('Заявки объединены');
      await loadData();
    } catch (err) {
      showNotification('Не удалось объединить заявки', 'error');
    }
  };

  const handleConvertToProject = async (leadId: number, options?: { total_price?: number }): Promise<boolean> => {
    try {
      const res = await fetch(`/api/leads/${leadId}/convert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options || {})
      });
      // 409 — проект по заявке уже есть, 400 — не хватает данных, 429 — слишком часто: показываем текст сервера
      if (!res.ok) {
        showNotification(await errorText(res, 'Ошибка при переводе заявки в работу'), 'error');
        return false;
      }
      const newProj = await res.json().catch(() => ({}));
      showNotification(newProj?.project_number ? `Заявка в работе. Создан проект ${newProj.project_number}` : 'Заявка в работе. Проект создан');
      await loadData();
      setActiveTab('projects');
      return true;
    } catch (err) {
      showNotification('Ошибка при переводе заявки в работу', 'error');
      return false;
    }
  };

  // Customer handlers
  const handleSaveCustomer = async (data: any) => {
    try {
      const isEdit = !!data.id;
      const url = isEdit ? `/api/customers/${data.id}` : '/api/customers';
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });

      if (!res.ok) {
        showNotification(await errorText(res, 'Ошибка при сохранении заказчика'), 'error');
        return null;
      }
      const savedCustomer = await res.json();
      showNotification(isEdit ? 'Данные заказчика обновлены!' : 'Заказчик добавлен в базу!');
      await loadData();
      return savedCustomer;
    } catch (err) {
      showNotification('Ошибка при сохранении заказчика', 'error');
      return null;
    }
  };

  const handleDeleteCustomer = async (id: number) => {
    try {
      const res = await fetch(`/api/customers/${id}`, { method: 'DELETE' });
      if (!res.ok) { showNotification(await errorText(res, 'Ошибка при удалении заказчика'), 'error'); return; }
      showNotification('Заказчик удален');
      await loadData();
    } catch (err) {
      showNotification('Ошибка при удалении заказчика', 'error');
    }
  };

  // Expense handlers
  const handleSaveExpense = async (data: any): Promise<boolean> => {
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) {
        showNotification(await errorText(res, 'Ошибка при сохранении расхода'), 'error');
        return false;
      }
      showNotification('Расход зафиксирован!');
      await loadData();
      return true;
    } catch (err) {
      showNotification('Ошибка при сохранении расхода', 'error');
      return false;
    }
  };

  const handleDeleteExpense = async (id: number) => {
    try {
      const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
      if (!res.ok) { showNotification(await errorText(res, 'Ошибка при удалении'), 'error'); return; }
      showNotification('Расход удален');
      await loadData();
    } catch (err) {
      showNotification('Ошибка при удалении', 'error');
    }
  };

  const handleOpenProjectFromDashboard = (p: Project) => {
    setSelectedProject(p);
    setActiveTab('projects');
  };

  const handleOpenProjectById = (projId: number) => {
    const p = projects.find(pr => pr.id === projId);
    if (p) {
      setSelectedProject(p);
      setActiveTab('projects');
    }
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-sunken flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-accent" />
      </div>
    );
  }

  if (!currentUser) {
    return <LoginView onSuccess={handleLoginSuccess} />;
  }


  const isOwner = currentUser.role === 'owner';

  return (
    <div className="min-h-screen bg-transparent text-ink flex font-sans antialiased selection:bg-accent selection:text-bright relative">
      {/* Мягкий фоновый градиент с акцентным свечением */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-[200px] left-1/2 -translate-x-1/2 w-[850px] h-[450px] rounded-full bg-accent/12 blur-[130px]" />
        <div className="absolute top-[28%] -right-[150px] w-[550px] h-[550px] rounded-full bg-accent/7 blur-[160px]" />
        <div className="absolute bottom-[5%] left-[20%] w-[450px] h-[450px] rounded-full bg-accent/4 blur-[140px]" />
      </div>

      {/* Сессия истекла: вход поверх приложения, раздел и формы остаются под ним */}
      {sessionExpired && (
        <div data-keep-open="1" className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm overflow-y-auto">
          <LoginView onSuccess={handleReloginSuccess} sessionExpired />
        </div>
      )}

      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        user={currentUser}
        brandName={BRAND}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <div className={`flex-1 flex flex-col min-w-0 relative z-10 overflow-x-hidden pt-[calc(3.5rem+env(safe-area-inset-top))] pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pt-0 lg:pb-0 ${activeTab === 'dashboard' ? 'lg:h-screen lg:overflow-hidden' : 'min-h-screen'}`}>
        {/* Toast Notification */}
        {notification && (
          <div className={`fixed bottom-24 lg:bottom-6 right-4 left-4 lg:left-auto lg:right-6 z-[60] max-w-md text-bright text-sm font-medium px-4 py-3 rounded-[12px] shadow-2xl flex items-center gap-2 border ${
            notification.type === 'error'
              ? 'bg-accent/10 border-accent/60 border-l-4 border-l-accent'
              : 'bg-panel border-line border-l-4 border-l-accent'
          }`}>
            <span>{notification.text}</span>
          </div>
        )}

        <main className={`flex-1 w-full mx-auto ${
          activeTab === 'dashboard'
            ? 'max-w-[1440px] px-5 sm:px-8 xl:px-10 py-4 xl:py-6 lg:h-full lg:min-h-0 lg:flex lg:flex-col'
            : 'max-w-[1360px] px-3 sm:px-12 py-5 sm:py-9'
        }`}>
          {isLoading ? (
            <div className="flex flex-col items-center justify-center h-96 gap-3">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent"></div>
              <div className="text-xs text-muted font-medium">Загрузка данных…</div>
            </div>
          ) : (
            <Suspense fallback={<SectionFallback />}>
              {activeTab === 'dashboard' && (
                <DashboardView 
                  metrics={metrics}
                  projects={projects}
                  period={period}
                  setPeriod={setPeriod}
                  dateFrom={dateFrom}
                  setDateFrom={setDateFrom}
                  dateTo={dateTo}
                  setDateTo={setDateTo}
                  onOpenProject={handleOpenProjectFromDashboard}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  userRole={currentUser.role}
                />
              )}

              {activeTab === 'executive' && isOwner && (
                <ExecutiveView 
                  metrics={metrics}
                  projects={projects}
                  expenses={expenses}
                  categories={categories}
                  period={period}
                  setPeriod={setPeriod}
                  dateFrom={dateFrom}
                  setDateFrom={setDateFrom}
                  dateTo={dateTo}
                  setDateTo={setDateTo}
                  onOpenProject={handleOpenProjectFromDashboard}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}

              {activeTab === 'projects' && (
                <ProjectsView 
                  projects={projects}
                  outsourcers={outsourcers}
                  customers={customers}
                  onSaveCustomer={handleSaveCustomer}
                  onSaveProject={handleSaveProject}
                  onDeleteProject={handleDeleteProject}
                  isOwner={isOwner}
                  expenses={expenses}
                  expenseCategories={categories}
                  onReload={loadData}
                  selectedProject={selectedProject}
                  setSelectedProject={setSelectedProject}
                />
              )}

              {activeTab === 'leads' && (
                <LeadsView 
                  leads={leads}
                  customers={customers}
                  onSaveCustomer={handleSaveCustomer}
                  onSaveLead={handleSaveLead}
                  onConvertToProject={handleConvertToProject}
                  onMergeLeads={handleMergeLeads}
                  leadPeriod={leadPeriod}
                  setLeadPeriod={setLeadPeriod}
                  leadDateFrom={leadDateFrom}
                  setLeadDateFrom={setLeadDateFrom}
                  leadDateTo={leadDateTo}
                  setLeadDateTo={setLeadDateTo}
                  onReload={loadData}
                />
              )}

              {activeTab === 'customers' && (
                <CustomersView 
                  customers={customers}
                  onSaveCustomer={handleSaveCustomer}
                  onDeleteCustomer={handleDeleteCustomer}
                  onOpenProjectById={handleOpenProjectById}
                  onReload={loadData}
                  isOwner={isOwner}
                />
              )}

              {activeTab === 'expenses' && isOwner && (
                <ExpensesView 
                  expenses={expenses}
                  categories={categories}
                  totalIncome={projects.reduce((sum, p) => sum + (p.total_paid || 0), 0) || (metrics?.total_revenue || 0)}
                  projects={projects}
                  onSaveExpense={handleSaveExpense}
                  onDeleteExpense={handleDeleteExpense}
                  onCategoriesChanged={loadData}
                  onNotify={showNotification}
                />
              )}
            </Suspense>
          )}
        </main>
      </div>

    </div>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <MainApp />
    </ErrorBoundary>
  );
};
