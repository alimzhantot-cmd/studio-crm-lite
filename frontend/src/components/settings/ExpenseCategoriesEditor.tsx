import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { ExpenseCategory } from '../../types';
import { confirmDialog } from '../Dialogs';

// Категории расходов (перенесено из раздела «Расходы»).
// onChanged — перезагрузить данные приложения, чтобы раздел «Расходы» увидел новый список.
export const ExpenseCategoriesEditor: React.FC<{
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onChanged?: () => void | Promise<void>;
}> = ({ onNotify, onChanged }) => {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [newCatName, setNewCatName] = useState('');

  const load = async () => {
    try {
      const res = await fetch('/api/expense-categories');
      if (res.ok) setCategories(await res.json());
    } catch (err) {
      console.error('Failed to load expense categories:', err);
    }
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCatName.trim();
    if (!name) return;
    try {
      const res = await fetch('/api/expense-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name })
      });
      if (!res.ok) throw new Error('request failed');
      onNotify(`Категория "${name}" добавлена!`);
      setNewCatName('');
      await load();
      await onChanged?.();
    } catch (err) {
      onNotify('Ошибка при добавлении категории', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`/api/expense-categories/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('request failed');
      onNotify('Категория удалена');
      await load();
      await onChanged?.();
    } catch (err) {
      onNotify('Ошибка при удалении категории', 'error');
    }
  };

  return (
    <div>
      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          placeholder="Новая категория (напр. Аренда офиса)..."
          value={newCatName}
          onChange={(e) => setNewCatName(e.target.value)}
          className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-bright placeholder-slate-500 focus:outline-none focus:border-accent"
        />
        <button
          type="submit"
          className="px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold text-xs whitespace-nowrap"
        >
          Добавить
        </button>
      </form>

      <div className="mt-4 space-y-2 max-h-60 overflow-y-auto">
        {categories.map((cat) => (
          <div key={cat.id} className="flex items-center justify-between p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-xs">
            <span className="font-semibold text-slate-200">{cat.name}</span>
            <button
              onClick={async () => {
                if (await confirmDialog(`Удалить категорию "${cat.name}"?`)) {
                  handleDelete(cat.id);
                }
              }}
              className="text-slate-500 hover:text-rose-400 p-1"
              title="Удалить категорию"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
