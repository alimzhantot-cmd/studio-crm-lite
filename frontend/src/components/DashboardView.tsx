import React from 'react';
import { DateInput } from './DateInput';
import { X } from 'lucide-react';
import { DashboardMetrics, Project } from '../types';

interface DashboardViewProps {
  metrics: DashboardMetrics | null;
  projects: Project[];
  period: string;
  setPeriod: (p: string) => void;
  dateFrom: string;
  setDateFrom: (d: string) => void;
  dateTo: string;
  setDateTo: (d: string) => void;
  onOpenProject: (p: Project) => void;
  onNavigateTab: (tab: string) => void;
  userRole?: 'owner' | 'manager';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  metrics,
  projects,
  period,
  setPeriod,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  onOpenProject,
  onNavigateTab,
  userRole = 'owner',
}) => {
  const isOwner = userRole === 'owner';
  const openProject = async (projId: number) => {
    let p = projects.find(pr => pr.id === projId);
    if (!p) {
      try {
        const res = await fetch(`/api/projects/${projId}`);
        if (res.ok) p = await res.json();
      } catch (e) {
        console.error(e);
      }
    }
    if (p) {
      onOpenProject(p);
    } else {
      onNavigateTab('projects');
    }
  };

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

  const maxMonthlyVal = Math.max(...metrics.monthly_chart.map(m => m.revenue), 100000);
  // Какой месяц сейчас открыт: выбранный нажатием на столбец или текущий
  const rangeMonth = (() => {
    if (!dateFrom || !dateTo) return null;
    const a = new Date(dateFrom + 'T00:00:00');
    const b = new Date(dateTo + 'T00:00:00');
    const last = new Date(a.getFullYear(), a.getMonth() + 1, 0);
    return a.getDate() === 1 && b.getTime() === last.getTime() ? { y: a.getFullYear(), m: a.getMonth() + 1 } : null;
  })();
  const today0 = new Date();
  const activeMonth = rangeMonth || { y: today0.getFullYear(), m: today0.getMonth() + 1 };
  const openMonth = (y: number, m: number) => {
    const mm = String(m).padStart(2, '0');
    const lastDay = new Date(y, m, 0).getDate();
    setDateFrom(`${y}-${mm}-01`);
    setDateTo(`${y}-${mm}-${String(lastDay).padStart(2, '0')}`);
    setPeriod('range');
  };
  const shortMoney = (v: number) =>
    v >= 1_000_000
      ? `${(v / 1_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} млн`
      : `${Math.round(v / 1000).toLocaleString('ru-RU')} тыс`;

  const now = new Date();
  const todayFull = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now).replace(' г.', '');

  const isRange = Boolean(dateFrom || dateTo || period === 'range');
  const statusPeriodText = isRange
    ? metrics.period_label
    : period === 'year'
      ? `${now.getFullYear()} год`
      : `${todayFull} года`;

  // Этапы проектов: акцентный цвет, светлый, серый, графит
  const stages = [
    { label: 'Съёмка и подготовка', value: (metrics.in_progress_projects || 0) + (metrics.shooting_projects || 0), color: 'rgb(var(--accent))' },
    { label: 'Монтаж', value: metrics.editing_projects || 0, color: 'rgb(var(--slate-100))' },
    { label: 'Сдано, на согласовании', value: metrics.delivered_projects || 0, color: 'rgb(var(--muted))' },
    { label: 'Закрыто', value: metrics.completed_projects || 0, color: 'rgb(var(--slate-700))' },
  ];
  const stagesTotal = stages.reduce((s, x) => s + x.value, 0);

  return (
    <div className="flex flex-col gap-5 lg:gap-4 xl:gap-5 lg:h-full lg:min-h-0">
      {/* Заголовок и фильтр периодов */}
      <header className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-3">
            <h1 className="text-[24px] xl:text-[28px] font-bold text-bright tracking-tight leading-none">Дашборд</h1>
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent/10 border border-accent/20 text-[11px] font-semibold text-accent-fg">
              <span className="w-2 h-2 rounded-full bg-accent rec-pulse" />
              <span>СТУДИЯ ОНЛАЙН</span>
            </div>
          </div>
          <p className="text-[13.5px] xl:text-[14px] text-muted">
            Сводка за <span className="text-ink font-medium">{statusPeriodText}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex gap-1 p-1 bg-panel border border-line rounded-[12px]">
            {[
              { id: 'today', label: 'Сегодня' },
              { id: 'month', label: 'Этот месяц' },
              { id: 'year', label: 'Год' },
            ].map((item) => {
              const active = period === item.id && !dateFrom && !dateTo;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setPeriod(item.id);
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className={`px-3 xl:px-4 min-h-[34px] rounded-[9px] text-sm whitespace-nowrap transition-colors ${
                    active ? 'bg-accent text-white font-semibold' : 'text-muted font-medium hover:text-bright'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 bg-panel border border-line px-3 min-h-[42px] rounded-[12px] text-sm text-muted">
            <label className="flex items-center gap-1.5">
              <span>с</span>
              <DateInput
                
                value={dateFrom}
                onChange={(e) => { setDateFrom(e.target.value); setPeriod('range'); }}
                className="bg-transparent text-bright text-sm focus:outline-none w-[118px]"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span>по</span>
              <DateInput
                
                value={dateTo}
                onChange={(e) => { setDateTo(e.target.value); setPeriod('range'); }}
                className="bg-transparent text-bright text-sm focus:outline-none w-[118px]"
              />
            </label>
            {(dateFrom || dateTo) && (
              <button
                onClick={() => { setDateFrom(''); setDateTo(''); setPeriod('month'); }}
                className="p-1 rounded-lg text-muted hover:text-bright hover:bg-card"
                aria-label="Сбросить даты"
              >
                <X className="w-4 h-4 text-accent-fg" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Главное: выручка крупно и график */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-10 items-end shrink-0">
        <div className="lg:col-span-6 min-w-0 flex flex-col gap-2.5">
          <span className="text-sm xl:text-base text-muted">Выручка</span>
          <div className="text-[clamp(2.5rem,4.4vw,4.5rem)] font-light tracking-[-0.04em] leading-[0.95] text-bright tabular-nums truncate">
            {new Intl.NumberFormat('ru-RU').format(Math.round(metrics.total_revenue || 0))}
            <span className="text-[0.52em] text-accent-fg ml-2 tracking-normal font-semibold">₸</span>
          </div>
          <div className="flex flex-wrap gap-x-7 xl:gap-x-9 gap-y-2 mt-1">
            {isOwner && (
              <div className="flex flex-col gap-0.5">
                <span className="text-[13px] text-muted">Чистая прибыль</span>
                <span className="text-[18px] xl:text-[21px] font-semibold text-bright tabular-nums">{formatCurrency(metrics.net_profit)}</span>
              </div>
            )}
            {isOwner && (
              <div className="flex flex-col gap-0.5">
                <span className="text-[13px] text-muted">Расходы</span>
                <span className="text-[18px] xl:text-[21px] font-semibold text-bright tabular-nums">{formatCurrency(metrics.total_costs ?? 0)}</span>
              </div>
            )}
            <button onClick={() => onNavigateTab('customers')} className="flex flex-col gap-0.5 text-left group">
              <span className="text-[13px] text-muted">Заказчики</span>
              <span className="text-[18px] xl:text-[21px] font-semibold text-bright tabular-nums group-hover:text-accent-fg transition-colors">
                {metrics.total_customers ?? 0}
                <span className="text-[13px] text-muted font-normal ml-1.5">постоянных {metrics.repeating_customers ?? 0}</span>
              </span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 min-w-0 flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm text-muted">Выручка по месяцам</span>
            {metrics.monthly_chart.length > 0 && (
              <span className="text-xs text-muted">{isOwner ? '₸ • нажмите на месяц, наведите — прибыль' : '₸ • нажмите на месяц'}</span>
            )}
          </div>
          {metrics.monthly_chart.length === 0 ? (
            <div className="h-[clamp(96px,14vh,156px)] flex items-center text-sm text-muted border-b border-line">
              Пока нет закрытых проектов за этот период.
            </div>
          ) : (
            <>
              <div className="flex items-end gap-2.5 xl:gap-3.5 h-[clamp(96px,14vh,156px)] border-b border-line">
                {metrics.monthly_chart.map((m, idx) => {
                  const pct = Math.max(5, Math.round((m.revenue / maxMonthlyVal) * 100));
                  const isLast = m.month_num === activeMonth.m && m.year === activeMonth.y;
                  return (
                    <div
                      key={idx}
                      onClick={() => openMonth(m.year, m.month_num)}
                      className="flex-1 max-w-[88px] h-full flex flex-col items-center justify-end gap-1.5 group cursor-pointer"
                      title={isOwner ? `Выручка ${formatCurrency(m.revenue)}, прибыль ${formatCurrency(m.profit)}` : `Выручка ${formatCurrency(m.revenue)}`}
                    >
                      <span className={`text-[12px] xl:text-[13px] tabular-nums shrink-0 ${isLast ? 'text-bright font-semibold' : 'text-muted'}`}>
                        {shortMoney(m.revenue)}
                      </span>
                      <div className="w-full flex-1 flex items-end">
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-t-md transition-all ${isLast ? 'bg-accent' : 'bg-card group-hover:bg-raised light:bg-slate-700 light:group-hover:bg-slate-600'}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-2.5 xl:gap-3.5">
                {metrics.monthly_chart.map((m, idx) => (
                  <span key={idx} className={`flex-1 max-w-[88px] text-center text-[12px] xl:text-[13px] ${m.month_num === activeMonth.m && m.year === activeMonth.y ? 'text-bright font-semibold' : 'text-muted'}`}>
                    {m.month}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Проекты и заявки */}
      <section className="flex flex-col gap-3 xl:gap-3.5 pt-4 xl:pt-5 border-t border-line shrink-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg xl:text-xl font-bold tracking-tight text-bright">
            Проекты <span className="text-muted font-normal">всего {metrics.total_projects}</span>
          </h2>
          <button onClick={() => onNavigateTab('projects')} className="text-[14px] font-semibold text-accent-fg hover:text-accent-soft transition-colors">
            Открыть все проекты →
          </button>
        </div>

        {stagesTotal > 0 && (
          <div className="flex h-2.5 gap-[3px] rounded-full overflow-hidden bg-panel p-0.5" aria-hidden="true">
            {stages.filter(s => s.value > 0).map((s) => (
              <div key={s.label} style={{ flex: s.value, background: s.color }} className="rounded-sm" />
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-x-8 xl:gap-x-12 gap-y-2.5">
          <div className="flex flex-wrap gap-x-8 xl:gap-x-12 gap-y-2">
            {stages.map((s) => (
              <div key={s.label} className="flex flex-col gap-0.5">
                <span className="text-[22px] xl:text-[26px] font-bold tabular-nums leading-tight text-bright">{s.value}</span>
                <span className="text-[13px] xl:text-sm text-muted flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} aria-hidden="true" />
                  {s.label}
                </span>
              </div>
            ))}
          </div>

          <button onClick={() => onNavigateTab('leads')} className="flex flex-col gap-0.5 text-left group">
            <span className="text-[22px] xl:text-[26px] font-bold tabular-nums leading-tight text-bright group-hover:text-accent-fg transition-colors">
              {metrics.new_leads}
              <span className="text-[14px] text-muted font-normal ml-2">новых заявок</span>
            </span>
            <span className="text-[13px] xl:text-sm text-muted">
              КП отправлено {metrics.kp_sent_leads}, конверсия в работу {metrics.conversion_rate}%
            </span>
          </button>
        </div>
      </section>

      {/* Долги: занимают оставшуюся высоту экрана, списки скроллятся внутри */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 xl:gap-x-12 gap-y-6 pt-4 xl:pt-5 border-t border-line lg:flex-1 lg:min-h-0">
        <div className="min-w-0 flex flex-col gap-2 lg:min-h-0">
          <div className="flex items-baseline justify-between gap-3 shrink-0">
            <h2 className="text-lg xl:text-xl font-bold tracking-tight text-bright">
              Нам должны
              {metrics.debtors.length > 0 && (
                <span className="text-sm font-normal text-muted ml-2">{metrics.debtors.length}</span>
              )}
            </h2>
            <span className="text-lg xl:text-xl font-bold text-ink tabular-nums">{formatCurrency(metrics.accounts_receivable)}</span>
          </div>
          {metrics.debtors.length === 0 ? (
            <p className="text-sm text-muted py-3 border-t border-line">Все заказчики рассчитались.</p>
          ) : (
            <div className="flex flex-col border-b border-line lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-1">
              {metrics.debtors.map((d) => (
                <button
                  key={d.project_id}
                  onClick={() => openProject(d.project_id)}
                  className="flex justify-between items-center gap-3 py-2 xl:py-2.5 px-2.5 rounded-[10px] border-t border-line text-left hover:bg-card transition-colors shrink-0"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[14px] xl:text-[14.5px] font-semibold text-bright truncate">
                      {d.client_company || d.client_name}
                    </span>
                    <span className="text-[12.5px] xl:text-[13px] text-muted truncate">
                      {d.project_number || `#${d.project_id}`}
                      {d.client_company ? `, ${d.client_name}` : ''}
                      {`, оплачено ${formatCurrency(d.total_paid)} из ${formatCurrency(d.total_price)}`}
                    </span>
                  </div>
                  <span className="text-[14.5px] xl:text-base font-bold tabular-nums whitespace-nowrap text-ink">{formatCurrency(d.debt_amount)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {isOwner && (
        <div className="min-w-0 flex flex-col gap-2 lg:min-h-0">
          <div className="flex items-baseline justify-between gap-3 shrink-0">
            <h2 className="text-lg xl:text-xl font-bold tracking-tight text-bright">
              Мы должны подрядчикам
              {metrics.creditors.length > 0 && (
                <span className="text-sm font-normal text-muted ml-2">{metrics.creditors.length}</span>
              )}
            </h2>
            <span className="text-lg xl:text-xl font-bold text-accent-fg tabular-nums">{formatCurrency(metrics.accounts_payable)}</span>
          </div>
          {metrics.creditors.length === 0 ? (
            <p className="text-sm text-muted py-3 border-t border-line">Со всеми подрядчиками рассчитались.</p>
          ) : (
            <div className="flex flex-col border-b border-line lg:flex-1 lg:min-h-0 lg:overflow-y-auto pr-1">
              {metrics.creditors.map((c, idx) => (
                <button
                  key={idx}
                  onClick={() => openProject(c.project_id)}
                  className="flex justify-between items-center gap-3 py-2 xl:py-2.5 px-2.5 rounded-[10px] border-t border-line text-left hover:bg-card transition-colors shrink-0"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-[14px] xl:text-[14.5px] font-semibold text-bright truncate">
                      {c.outsourcer_name}
                      {c.outsourcer_role && <span className="text-muted font-normal">, {c.outsourcer_role}</span>}
                    </span>
                    <span className="text-[12.5px] xl:text-[13px] text-muted truncate">
                      {c.project_number}{c.client_name ? `, ${c.client_name}` : ''}
                      {`, выплачено ${formatCurrency(c.paid_amount)} из ${formatCurrency(c.agreed_amount)}`}
                    </span>
                  </div>
                  <span className="text-[14.5px] xl:text-base font-bold tabular-nums whitespace-nowrap text-accent-fg">{formatCurrency(c.debt_amount)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        )}
      </section>
    </div>
  );
};
