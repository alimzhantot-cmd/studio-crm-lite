import React, { useState } from 'react';
import { DateInput } from './DateInput';
import { 
  Plus, 
  Trash2, 
  TrendingDown, 
  TrendingUp,
  Tag, 
  X,
  Settings,
  DollarSign
} from 'lucide-react';
import { Expense, ExpenseCategory, Project } from '../types';
import { PeriodBar, PeriodValue, inPeriod } from './PeriodBar';

import { NumInput } from './NumInput';
import { confirmDialog } from './Dialogs';
import { ExpenseCategoriesEditor } from './settings/ExpenseCategoriesEditor';
interface ExpensesViewProps {
  expenses: Expense[];
  categories: ExpenseCategory[];
  totalIncome?: number;
  projects?: Project[];
  onSaveExpense: (data: any) => Promise<boolean>;
  onDeleteExpense: (id: number) => Promise<void>;
  /** после правки списка категорий — перезагрузить данные приложения */
  onCategoriesChanged?: () => void | Promise<void>;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

export const ExpensesView: React.FC<ExpensesViewProps> = ({
  expenses,
  categories,
  totalIncome = 0,
  projects = [],
  onSaveExpense,
  onDeleteExpense,
  onCategoriesChanged,
  onNotify,
}) => {
  const [catsOpen, setCatsOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [period, setPeriod] = useState<PeriodValue>({ preset: 'month', from: '', to: '' });

  const [formData, setFormData] = useState<any>({
    category: categories[0]?.name || 'Маркетинг',
    title: '',
    amount: 50000,
    is_constant: false,
    expense_date: new Date().toISOString().split('T')[0],
    notes: ''
  });

  const [saving, setSaving] = useState(false);
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const ok = await onSaveExpense(formData);
      if (ok) setIsModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('ru-RU').format(Math.round(val || 0)) + ' ₸';
  };

  // Всё считается за выбранный период: расходы — по дате расхода, поступления — по проектам периода (дата съёмки)
  // Аутсорсерам считаем только фактически выплаченное (касса); остаток долга — в названии строки. Строки только для чтения (категория «Аутсорсеры»)
  const outsourcerRows: (Expense & { fromProject?: boolean })[] = projects
    .filter(p => p.status !== 'cancelled')
    .flatMap(p => (p.outsourcers || [])
      .filter(po => (po.paid_amount || 0) > 0)
      .map(po => {
        const debt = Math.max(0, (po.agreed_amount || 0) - (po.paid_amount || 0));
        return {
          id: -po.id,
          category: 'Аутсорсеры',
          is_constant: false,
          title: `${po.outsourcer_name || 'Аутсорсер'}${po.role ? ` (${po.role})` : ''} — ${p.project_number || 'проект'}${debt > 0 ? ` · выплачено ${formatCurrency(po.paid_amount || 0)} из ${formatCurrency(po.agreed_amount || 0)}, осталось ${formatCurrency(debt)}` : ''}`,
          amount: po.paid_amount || 0,
          expense_date: p.work_date,
          project_id: p.id,
          created_at: '',
          fromProject: true,
        };
      }));
  const allExpenses = [...expenses, ...outsourcerRows].sort((a, b) => (b.expense_date || '').localeCompare(a.expense_date || ''));
  const periodExpenses = allExpenses.filter(e => inPeriod(e.expense_date, period));
  const filteredExpenses = periodExpenses.filter(e =>
    selectedCategory === 'all' || e.category === selectedCategory
  );

  const totalAmount = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
  const periodIncome = projects.length > 0
    ? projects.filter(p => p.status !== 'cancelled' && inPeriod(p.work_date, period)).reduce((sum, p) => sum + (p.total_paid || 0), 0)
    : totalIncome;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h1 className="text-[30px] font-semibold text-bright tracking-tight leading-tight">
            Расходы и Касса
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Учёт расходов студии, настраиваемые категории затрат и аналитика
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => {
              setFormData({
                category: categories[0]?.name || 'Маркетинг',
                title: '',
                amount: 50000,
                is_constant: false,
                expense_date: new Date().toISOString().split('T')[0],
                notes: ''
              });
              setIsModalOpen(true);
            }}
            className="flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-accent hover:bg-accent-hover text-white font-bold text-sm transition-all"
          >
            <Plus className="w-5 h-5" />
            <span>Добавить расход</span>
          </button>
        </div>
      </div>

      <PeriodBar value={period} onChange={setPeriod} />

      {/* Summary Cards: Всего поступлений, Всего расходов, Количество операций */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Total Income / Receipts */}
        <div className="bg-slate-900/80 p-5 rounded-2xl border border-slate-800 shadow-xl">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="font-bold uppercase tracking-wider text-emerald-400">Всего поступлений</span>
          </div>
          <div className="text-2xl font-black text-emerald-400 tracking-tight">
            {formatCurrency(periodIncome)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Оплаты от клиентов по проектам</div>
        </div>

        {/* Total Expenses */}
        <div className="bg-slate-900/80 p-5 rounded-2xl border border-slate-800 shadow-xl">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="font-bold uppercase tracking-wider text-rose-400">Всего расходов</span>
          </div>
          <div className="text-2xl font-black text-rose-400 tracking-tight">
            {formatCurrency(totalAmount)}
          </div>
          <div className="text-xs text-slate-500 mt-1">Все зафиксированные траты кассы</div>
        </div>

        {/* Total Transactions Count */}
        <div className="bg-slate-900/80 p-5 rounded-2xl border border-slate-800 shadow-xl">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
            <span className="font-bold uppercase tracking-wider text-accent-soft">Количество операций</span>
          </div>
          <div className="text-2xl font-black text-bright tracking-tight">
            {periodExpenses.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">Транзакций в журнале кассы</div>
        </div>
      </div>

      {/* Filter by Category */}
      <div className="flex flex-wrap items-center gap-1.5 bg-slate-900/80 p-3 rounded-2xl border border-slate-800 shadow-xl">
        <button
          onClick={() => setSelectedCategory('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
            selectedCategory === 'all'
              ? 'bg-accent text-white shadow-sm'
              : 'bg-slate-800 text-slate-400 hover:text-bright hover:bg-slate-700'
          }`}
        >
          Все категории
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setSelectedCategory(c.name)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
              selectedCategory === c.name
                ? 'bg-accent text-white shadow-sm'
                : 'bg-slate-800 text-slate-400 hover:text-bright hover:bg-slate-700'
            }`}
          >
            {c.name}
          </button>
        ))}
        <button
          onClick={() => setCatsOpen(v => !v)}
          className="ml-auto px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 text-slate-400 hover:text-bright hover:bg-slate-700 transition-all"
        >
          {catsOpen ? 'Скрыть категории' : 'Настроить категории'}
        </button>
      </div>

      {catsOpen && (
        <div className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 shadow-xl">
          <ExpenseCategoriesEditor onNotify={onNotify || (() => {})} onChanged={onCategoriesChanged} />
        </div>
      )}

      {/* Expenses Table */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800 shadow-xl overflow-x-auto">
        <table className="w-full text-left text-xs text-slate-300">
          <thead className="uppercase bg-slate-950 text-slate-400 border-b border-slate-800">
            <tr>
              <th className="py-3 px-4">Дата</th>
              <th className="py-3 px-4">Категория</th>
              <th className="py-3 px-4">Наименование расхода</th>
              <th className="py-3 px-4">Сумма</th>
              <th className="py-3 px-4 text-right">Действие</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {filteredExpenses.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-slate-500">
                  Расходов не зафиксировано
                </td>
              </tr>
            ) : (
              filteredExpenses.map((e) => (
                <tr key={e.id} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-3 px-4 font-mono text-slate-400 whitespace-nowrap">
                    {e.expense_date || 'Без даты'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 border border-slate-700 font-semibold">
                      {e.category}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-bold text-bright">
                    {e.title}
                  </td>
                  <td className="py-3 px-4 font-black text-rose-400 whitespace-nowrap text-sm">
                    {formatCurrency(e.amount)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {(e as any).fromProject ? (
                      <span className="text-slate-500">из проекта</span>
                    ) : (
                    <button
                      onClick={async () => {
                        if (await confirmDialog(`Удалить расход "${e.title}"?`)) {
                          onDeleteExpense(e.id);
                        }
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Modal 1: Add Expense */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h2 className="text-xl font-bold text-bright">Добавить расход</h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5 text-accent-fg" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Категория *
                </label>
                <select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent font-medium"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Наименование расхода *
                </label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  placeholder="Например: Таргетинг Instagram / Такси на съемку"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Сумма (₸) *
                  </label>
                  <NumInput
                    required
                    value={formData.amount}
                    onChange={(e) => setFormData({ ...formData, amount: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-rose-400 font-bold focus:outline-none focus:border-accent text-sm"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Дата расхода
                  </label>
                  <DateInput
                    
                    value={formData.expense_date}
                    onChange={(e) => setFormData({ ...formData, expense_date: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold shadow-lg shadow-accent/20 disabled:opacity-60 disabled:cursor-wait"
                >
                  {saving ? 'Сохранение…' : 'Зафиксировать'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
