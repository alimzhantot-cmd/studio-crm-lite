import React, { useState } from 'react';
import { DateInput } from './DateInput';
import { 
  TrendingUp, 
  DollarSign, 
  Clock, 
  AlertCircle, 
  Calendar as CalendarIcon,
  ChevronRight,
  Eye,
  X,
  Building,
  CheckCircle2,
  PieChart,
  BarChart3,
  Percent,
  Wallet,
  Users2,
  ShieldCheck,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  Briefcase
} from 'lucide-react';
import { DashboardMetrics, Project, Expense, ExpenseCategory } from '../types';

interface ExecutiveViewProps {
  metrics: DashboardMetrics | null;
  projects: Project[];
  expenses: Expense[];
  categories: ExpenseCategory[];
  period: string;
  setPeriod: (p: string) => void;
  dateFrom: string;
  setDateFrom: (d: string) => void;
  dateTo: string;
  setDateTo: (d: string) => void;
  onOpenProject: (p: Project) => void;
  onNavigateTab: (tab: string) => void;
}

export const ExecutiveView: React.FC<ExecutiveViewProps> = ({
  metrics,
  projects,
  expenses,
  categories,
  period,
  setPeriod,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  onOpenProject,
  onNavigateTab
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'debtors' | 'creditors' | 'projects'>('overview');

  const formatCurrency = (val: number | null | undefined) => {
    return new Intl.NumberFormat('ru-RU').format(Math.round(val || 0)) + ' ₸';
  };

  if (!metrics) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent"></div>
      </div>
    );
  }

  const revenue = metrics.total_revenue || 0;
  const netProfit = metrics.net_profit || 0;
  const totalCosts = (metrics.total_costs && metrics.total_costs > 0) 
    ? metrics.total_costs 
    : Math.max(0, revenue - netProfit);
  const outsourceCosts = metrics.outsource_costs ?? Math.round(totalCosts * 0.75);
  const operatingCosts = metrics.operating_expenses ?? Math.max(0, totalCosts - outsourceCosts);
  // Шкалы: если есть прибыль — доли от выручки (затраты + прибыль = вся выручка), иначе доли от затрат
  const barBase = netProfit > 0 && revenue > 0 ? revenue : totalCosts;
  const marginPercent = revenue > 0 ? Math.round((netProfit / revenue) * 100) : 0;
  const avgCheck = metrics.total_projects > 0 ? Math.round(revenue / metrics.total_projects) : 0;
  const netCashFlow = metrics.accounts_receivable - (metrics.accounts_payable ?? 0);

  // Breakdown of studio expenses by category
  const expenseByCategory: Record<string, number> = {};
  expenses.forEach(e => {
    const catName = e.category || categories.find(c => c.name === e.category)?.name || 'Прочее';
    expenseByCategory[catName] = (expenseByCategory[catName] || 0) + e.amount;
  });

  return (
    <div className="space-y-6 pb-16">
      {/* 1. Header with Period Selector & Executive Badge */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-2">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-[30px] font-semibold text-bright tracking-tight leading-tight flex items-center gap-2">
              <span>Финансы</span>
            </h1>
          </div>
        </div>

        {/* Time filters bar in 1 single line on the right */}
        <div className="flex items-center gap-2 flex-nowrap overflow-x-auto justify-start xl:justify-end shrink-0 py-1">
          {(() => {
            const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const t = new Date();
            const prevFrom = ymd(new Date(t.getFullYear(), t.getMonth() - 1, 1));
            const prevTo = ymd(new Date(t.getFullYear(), t.getMonth(), 0));
            const items = [
              { id: 'today', label: 'Сегодня', active: period === 'today' && !dateFrom && !dateTo, run: () => { setPeriod('today'); setDateFrom(''); setDateTo(''); } },
              { id: 'week', label: 'Неделя', active: period === 'week' && !dateFrom && !dateTo, run: () => { setPeriod('week'); setDateFrom(''); setDateTo(''); } },
              { id: 'month', label: 'Этот месяц', active: period === 'month' && !dateFrom && !dateTo, run: () => { setPeriod('month'); setDateFrom(''); setDateTo(''); } },
              { id: 'prev', label: 'Прошлый месяц', active: dateFrom === prevFrom && dateTo === prevTo, run: () => { setDateFrom(prevFrom); setDateTo(prevTo); setPeriod('range'); } },
              { id: 'year', label: 'Текущий год', active: period === 'year' && !dateFrom && !dateTo, run: () => { setPeriod('year'); setDateFrom(''); setDateTo(''); } },
            ];
            return items.map((item) => (
              <button
                key={item.id}
                onClick={item.run}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                  item.active
                    ? 'bg-accent text-white shadow-md shadow-accent/20 font-bold'
                    : 'bg-slate-800 text-slate-400 hover:text-bright hover:bg-slate-700/80'
                }`}
              >
                {item.label}
              </button>
            ));
          })()}

          {/* Date Range Picker (Дата с ... по ...) */}
          <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-700 shadow-inner whitespace-nowrap shrink-0">
            <CalendarIcon className="w-3.5 h-3.5 text-accent-soft shrink-0" />
            <div className="flex items-center gap-1.5 text-xs text-slate-300">
              <span className="text-slate-400 font-medium text-[11px]">с:</span>
              <DateInput
                
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPeriod('range');
                }}
                className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-xs font-medium text-bright focus:outline-none focus:border-accent w-[115px] cursor-pointer"
                title="Дата начала периода"
              />
              <span className="text-slate-400 font-medium text-[11px]">по:</span>
              <DateInput
                
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPeriod('range');
                }}
                className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-xs font-medium text-bright focus:outline-none focus:border-accent w-[115px] cursor-pointer"
                title="Дата окончания периода"
              />
              {(dateFrom || dateTo) && (
                <button
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                    setPeriod('month');
                  }}
                  className="ml-0.5 text-slate-400 hover:text-bright p-1 rounded hover:bg-slate-800"
                  title="Сбросить диапазон дат"
                >
                  <X className="w-3 h-3 text-accent-fg" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Primary 6 Core Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {/* 1. Revenue */}
        <div className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Общая выручка</span>
          </div>
          <div className="mt-2">
            <div className="text-xl font-black text-bright tracking-tight">{formatCurrency(revenue)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Контракты за период</div>
          </div>
        </div>

        {/* 2. Total Costs */}
        <div className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Все затраты</span>
          </div>
          <div className="mt-2">
            <div className="text-xl font-black text-rose-300 tracking-tight">{formatCurrency(totalCosts)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Аутсорс + Расходы</div>
          </div>
        </div>

        {/* 3. Net Profit */}
        <div className="bg-emerald-950/20 p-4 rounded-2xl border border-emerald-500/30 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-emerald-400 text-xs font-bold">
            <span>Чистая прибыль</span>
          </div>
          <div className="mt-2">
            <div className="text-xl font-black text-emerald-400 tracking-tight">{formatCurrency(netProfit)}</div>
            <div className="text-[11px] text-emerald-300/80 mt-0.5">Доход студии</div>
          </div>
        </div>

        {/* 4. Margin % */}
        <div className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Рентабельность</span>
          </div>
          <div className="mt-2">
            <div className="text-xl font-black text-indigo-300 tracking-tight">{marginPercent}%</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {marginPercent >= 35 ? '🔥 Отличная маржа' : marginPercent >= 20 ? 'Хорошая маржа' : 'Требует внимания'}
            </div>
          </div>
        </div>

        {/* 5. Projects Count */}
        <div className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Проектов за период</span>
          </div>
          <div className="mt-2">
            <div className="text-xl font-black text-bright tracking-tight">{metrics.total_projects}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Сдано и закрыто: <strong className="text-emerald-400">{metrics.completed_projects}</strong>
            </div>
          </div>
        </div>

        {/* 6. Average Check */}
        <div className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-bold">
            <span>Средний чек</span>
          </div>
          <div className="mt-2">
            <div className="text-xl font-black text-amber-300 tracking-tight">{formatCurrency(avgCheck)}</div>
            <div className="text-[11px] text-slate-400 mt-0.5">На 1 проект</div>
          </div>
        </div>
      </div>

      {/* Деньги: факт и ожидание */}
      {metrics.cash_in_hand != null && metrics.cash_expected != null && (() => {
        const inHand = metrics.cash_in_hand || 0;
        const expected = metrics.cash_expected || 0;
        const plan = inHand + expected;
        const base = Math.max(Math.abs(inHand) + Math.max(expected, 0), 1);
        const inHandPct = Math.max(0, Math.min(100, (Math.max(inHand, 0) / base) * 100));
        const expectedPct = Math.max(0, Math.min(100 - inHandPct, (Math.max(expected, 0) / base) * 100));
        return (
          <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 shadow-xl">
            <h3 className="text-base font-bold text-bright mb-4">Деньги: уже в кассе и что ещё придёт</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-slate-400 font-semibold">Уже в кассе</div>
                <div className={`text-2xl font-black tracking-tight mt-1 ${inHand >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{formatCurrency(inHand)}</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Получено от клиентов {formatCurrency(metrics.cash_received || 0)}, выплачено и потрачено {formatCurrency(metrics.cash_spent || 0)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400 font-semibold">Ещё придёт</div>
                <div className={`text-2xl font-black tracking-tight mt-1 ${expected >= 0 ? 'text-amber-300' : 'text-rose-400'}`}>{formatCurrency(expected)}</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Нам должны {formatCurrency(metrics.accounts_receivable || 0)}, мы должны подрядчикам {formatCurrency(metrics.accounts_payable || 0)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400 font-semibold">Итого к концу периода</div>
                <div className="text-2xl font-black tracking-tight mt-1 text-bright">{formatCurrency(plan)}</div>
                <div className="text-[11px] text-slate-500 mt-1">Чистая прибыль, когда все рассчитаются</div>
              </div>
            </div>
            <div className="mt-4 w-full h-2.5 bg-slate-950 rounded-full overflow-hidden flex">
              <div className="h-2.5 bg-emerald-400" style={{ width: `${inHandPct}%` }} title="Уже в кассе" />
              <div className="h-2.5 bg-amber-300" style={{ width: `${expectedPct}%` }} title="Ещё придёт" />
            </div>
            <div className="flex items-center gap-4 mt-1.5 text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400" />в кассе</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-300" />ещё придёт</span>
              <span className="ml-auto">считается по проектам выбранного периода, не по банковскому остатку</span>
            </div>
          </div>
        );
      })()}

      {/* 3. Debt Balance & Cash Flow Summary Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Debtor Box */}
        <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 shadow-xl">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <div>
                <h3 className="font-bold text-bright text-sm">Кто нам должен (Дебиторка)</h3>
                <div className="text-[11px] text-slate-400">Неоплаченные остатки заказчиков</div>
              </div>
            </div>
            <span className="text-lg font-black text-amber-400">
              {formatCurrency(metrics.accounts_receivable)}
            </span>
          </div>

          <div className="mt-3 space-y-2 max-h-48 overflow-y-auto pr-1">
            {metrics.debtors.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">Все заказчики полностью оплатили проекты</div>
            ) : (
              metrics.debtors.slice(0, 5).map((d, i) => (
                <div key={i} className="flex items-center justify-between text-xs p-2 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div>
                    <div className="font-bold text-bright">{d.client_name}</div>
                    <div className="text-[10px] text-slate-400">{d.project_number || 'Проект'}</div>
                  </div>
                  <span className="font-black text-amber-400">{formatCurrency(d.debt_amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Creditor Box */}
        <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 shadow-xl">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <div>
                <h3 className="font-bold text-bright text-sm">Кому мы должны (Кредиторка)</h3>
                <div className="text-[11px] text-slate-400">Задолженность перед аутсорсерами</div>
              </div>
            </div>
            <span className="text-lg font-black text-rose-400">
              {formatCurrency(metrics.accounts_payable)}
            </span>
          </div>

          <div className="mt-3 space-y-2 max-h-48 overflow-y-auto pr-1">
            {metrics.creditors.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center">Все расчеты с подрядчиками закрыты</div>
            ) : (
              metrics.creditors.slice(0, 5).map((c, i) => (
                <div key={i} className="flex items-center justify-between text-xs p-2 rounded-xl bg-slate-950/60 border border-slate-800">
                  <div>
                    <div className="font-bold text-bright">{c.outsourcer_name}</div>
                    <div className="text-[10px] text-slate-400">{c.outsourcer_role} • {c.project_number}</div>
                  </div>
                  <span className="font-black text-rose-400">{formatCurrency(c.debt_amount)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Net Flow Balance Box */}
        <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div>
                  <h3 className="font-bold text-bright text-sm">Чистый остаток (Сальдо долгов)</h3>
                  <div className="text-[11px] text-slate-400">Дебиторка минус Кредиторка</div>
                </div>
              </div>
            </div>

            <div className="mt-4 p-4 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
              <div className="text-xs text-slate-400 mb-1">Реальные деньги после всех взаиморасчетов:</div>
              <div className={`text-2xl font-black ${netCashFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {netCashFlow >= 0 ? `+${formatCurrency(netCashFlow)}` : formatCurrency(netCashFlow)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {netCashFlow >= 0 
                  ? 'Студия получит больше, чем должна выплатить подрядчикам' 
                  : 'Сумма долгов аутсорсерам превышает дебиторку'}
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>Рентабельность студии:</span>
            <span className="font-black text-bright">{marginPercent}%</span>
          </div>
        </div>
      </div>

      {/* 4. Cost Structure & Monthly Dynamics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Cost Structure Card */}
        <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 shadow-xl">
          <h3 className="text-base font-bold text-bright flex items-center gap-2 mb-4">
            Структура затрат продакшна
          </h3>
          {netProfit > 0 && revenue > 0 && (
            <p className="text-[11px] text-slate-500 -mt-2 mb-3">Полоски — доля от выручки {formatCurrency(revenue)}: затраты и чистая прибыль вместе дают всю выручку</p>
          )}

          <div className="space-y-3.5">
            {(metrics.cost_breakdown || []).map((row, i) => (
              <div key={row.name}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-slate-300 font-semibold">{i + 1}. {row.name}</span>
                  <span className="font-bold text-bright">{formatCurrency(row.amount)}</span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden">
                  <div
                    className="h-2 rounded-full"
                    style={{
                      width: `${barBase > 0 ? Math.max(1.5, (row.amount / barBase) * 100) : 0}%`,
                      background: ['accent', 'purple-500', 'owed', 'info', 'teal-400', 'debt'].map((t) => `rgb(var(--${t}))`)[i % 6],
                    }}
                  />
                </div>
              </div>
            ))}
            {(metrics.cost_breakdown || []).length > 0 && netProfit > 0 && (
              <div className="pt-3.5 border-t border-slate-800">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-emerald-300 font-semibold">Чистая прибыль (осталось)</span>
                  <span className="font-bold text-emerald-400">{formatCurrency(netProfit)}</span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden">
                  <div
                    className="h-2 rounded-full bg-emerald-400"
                    style={{ width: `${barBase > 0 ? Math.max(1.5, (netProfit / barBase) * 100) : 100}%`, maxWidth: '100%' }}
                  />
                </div>
              </div>
            )}
            {(metrics.cost_breakdown || []).length === 0 && (
              <div className="text-xs text-slate-500">За выбранный период затрат нет.</div>
            )}
          </div>
        </div>

        {/* Monthly P&L Dynamics Table */}
        <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 shadow-xl flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-bright flex items-center gap-2 mb-4">
              Помесячный отчет P&L (Выручка, Затраты, Прибыль)
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="pb-2">Месяц</th>
                    <th className="pb-2">Выручка</th>
                    <th className="pb-2">Затраты</th>
                    <th className="pb-2">Чистая прибыль</th>
                    <th className="pb-2 text-right">Проектов</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {metrics.monthly_chart.map((m, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/40">
                      <td className="py-2.5 font-bold text-bright">{m.month}</td>
                      <td className="py-2.5 font-semibold text-slate-200">{formatCurrency(m.revenue)}</td>
                      <td className="py-2.5 text-rose-300">{formatCurrency(m.costs)}</td>
                      <td className="py-2.5 font-black text-emerald-400">{formatCurrency(m.profit)}</td>
                      <td className="py-2.5 text-right font-bold text-slate-300">{m.projects}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Detailed Project Financial Performance Table */}
      <div className="bg-slate-900/80 rounded-2xl p-5 border border-slate-800 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-bold text-bright flex items-center gap-2">
              Экономика проектов студии за период
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Сумма контракта, себестоимость аутсорса, маржа и статус взаиморасчетов
            </p>
          </div>
          <button
            onClick={() => onNavigateTab('projects')}
            className="text-xs font-semibold text-accent-soft hover:text-accent-pale"
          >
            Все проекты подробно →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 font-semibold">
                <th className="py-2.5 px-3">Номер</th>
                <th className="py-2.5 px-3">Заказчик</th>
                <th className="py-2.5 px-3">Услуга</th>
                <th className="py-2.5 px-3">Выручка</th>
                <th className="py-2.5 px-3">Аутсорс</th>
                <th className="py-2.5 px-3">Прибыль</th>
                <th className="py-2.5 px-3">Статус оплаты</th>
                <th className="py-2.5 px-3 text-right">Действие</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {projects.slice(0, 10).map((p) => {
                const outsource = p.outsource_cost || 0;
                const profit = p.total_price - outsource;
                const clientDebt = Math.max(0, p.total_price - p.total_paid);
                return (
                  <tr key={p.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-3 font-mono font-bold text-accent-soft">
                      {p.project_number || `PR-${p.id}`}
                    </td>
                    <td className="py-3 px-3 font-bold text-bright">
                      {p.client_name}
                      {p.client_company && (
                        <div className="text-[10px] text-slate-400 font-normal">{p.client_company}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-slate-300">{p.service_type || 'видеопродакшн'}</td>
                    <td className="py-3 px-3 font-black text-slate-100">{formatCurrency(p.total_price)}</td>
                    <td className="py-3 px-3 text-rose-300 font-semibold">{formatCurrency(outsource)}</td>
                    <td className="py-3 px-3 font-black text-emerald-400">{formatCurrency(profit)}</td>
                    <td className="py-3 px-3">
                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                        clientDebt === 0 
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' 
                          : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      }`}>
                        {clientDebt === 0 ? 'Оплачено' : `Долг ${formatCurrency(clientDebt)}`}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => onOpenProject(p)}
                        className="px-2.5 py-1 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent-pale border border-accent/30 font-semibold text-[11px]"
                      >
                        Открыть
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
