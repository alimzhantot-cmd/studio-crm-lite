import { RankBadge } from './CustomerRank';
import React, { useState, useMemo, useEffect } from 'react';
import { DateInput } from './DateInput';
import { 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  Calendar, 
  Clock, 
  Users, 
  X, 
  ExternalLink,
  Eye,
  CheckCircle2,
  Building,
  Phone,
  Link as LinkIcon,
  FileText,
  FileCheck,
  UserCheck,
  Sparkles,
  Info
} from 'lucide-react';
import { Project, Outsourcer, Customer, ContactPerson, Expense, ExpenseCategory } from '../types';

import { NumInput } from './NumInput';
import { RowMenu } from './RowMenu';
import { confirmDialog } from './Dialogs';
import { PaymentsJournal, CloseProjectButton } from './PaymentsJournal';
import { PAYMENT_METHODS } from './PayDialog';
import { safeHref } from '../safeUrl';
interface ProjectsViewProps {
  projects: Project[];
  outsourcers: Outsourcer[];
  customers?: Customer[];
  onSaveCustomer?: (data: any) => Promise<any>;
  onSaveProject: (projectData: any) => Promise<boolean>;
  onDeleteProject: (id: number) => Promise<void>;
  selectedProject: Project | null;
  setSelectedProject: (p: Project | null) => void;
  isOwner?: boolean;
  expenses?: Expense[];
  expenseCategories?: ExpenseCategory[];
  onReload?: () => Promise<void> | void;
}

// Выбор заказчика из базы: поиск по названию, БИН/ИИН, телефону; список внутри окна, по алфавиту
const CustomerPicker: React.FC<{
  customers: Customer[];
  value?: number;
  onPick: (id?: number) => void;
}> = ({ customers, value, onPick }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const label = (c: Customer) => (c.company && c.company !== c.name ? `${c.company} (${c.name})` : c.name);
  const selected = customers.find(c => c.id === value);
  const norm = (t?: string) => (t || '').toLowerCase().replace(/[\s"«»]/g, '');
  const digits = (t?: string) => (t || '').replace(/\D/g, '');
  const sorted = useMemo(
    () => [...customers].sort((a, b) => label(a).localeCompare(label(b), 'ru')),
    [customers]
  );
  const query = norm(q);
  const qd = digits(q);
  const list = query
    ? sorted.filter(c =>
        norm(c.name).includes(query) || norm(c.company).includes(query) ||
        (qd.length >= 3 && (digits(c.bin_iin).includes(qd) || digits(c.phone).includes(qd))))
    : sorted;

  return (
    <div className="space-y-1.5">
      <input
        type="text"
        value={open ? q : (selected ? label(selected) : '')}
        onFocus={() => { setOpen(true); setQ(''); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        placeholder="Найти заказчика: название, БИН/ИИН или телефон…"
        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs font-semibold text-bright focus:outline-none focus:border-accent"
      />
      {open && (
        <div className="rounded-lg border border-slate-700 bg-slate-900 overflow-hidden">
          <div className="max-h-52 overflow-y-auto divide-y divide-slate-800">
            <button
              type="button"
              onClick={() => { onPick(undefined); setOpen(false); }}
              className="w-full text-left px-3 py-2 text-slate-400 hover:bg-slate-800"
            >
              — Ввести нового заказчика вручную —
            </button>
            {list.length === 0 && <div className="px-3 py-3 text-slate-500">Ничего не найдено</div>}
            {list.slice(0, 100).map(c => (
              <button
                type="button"
                key={c.id}
                onClick={() => { onPick(c.id); setOpen(false); }}
                className={`w-full text-left px-3 py-2 hover:bg-slate-800 ${c.id === value ? 'bg-accent/10' : ''}`}
              >
                <div className="font-semibold text-bright truncate">{label(c)}</div>
                <div className="text-[11px] text-slate-500 truncate">
                  {[c.bin_iin ? `БИН/ИИН ${c.bin_iin}` : '', c.phone || '', c.projects_count > 0 ? `проектов: ${c.projects_count}` : ''].filter(Boolean).join(' · ')}
                </div>
              </button>
            ))}
            {list.length > 100 && <div className="px-3 py-2 text-slate-500">Показаны первые 100 — уточните поиск</div>}
          </div>
          <button type="button" onClick={() => setOpen(false)} className="w-full py-1.5 text-[11px] text-slate-400 hover:text-bright border-t border-slate-800">Закрыть список</button>
        </div>
      )}
    </div>
  );
};

// Поле «Компания»: вводишь название — подсказки из базы клиентов; выбрал — данные подтянулись
const CompanyAutocomplete: React.FC<{
  customers: Customer[];
  value: string;
  customerId?: number;
  onType: (text: string) => void;
  onPick: (id: number) => void;
}> = ({ customers, value, customerId, onType, onPick }) => {
  const [open, setOpen] = useState(false);
  const norm = (t?: string) => (t || '').toLowerCase().replace(/[\s"«»]/g, '');
  const digits = (t?: string) => (t || '').replace(/\D/g, '');
  const label = (c: Customer) => (c.company && c.company !== c.name ? c.company : c.name);
  const q = norm(value);
  const qd = digits(value);
  const list = q.length >= 1 && !customerId
    ? customers
        .filter(c => norm(c.company).includes(q) || norm(c.name).includes(q) || (qd.length >= 3 && (digits(c.bin_iin).includes(qd) || digits(c.phone).includes(qd))))
        .sort((a, b) => label(a).localeCompare(label(b), 'ru'))
        .slice(0, 8)
    : [];
  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => { onType(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
        placeholder="Начните вводить — подтянется из базы клиентов"
      />
      {customerId && <div className="text-[11px] text-emerald-400 mt-1">Выбран из базы клиентов</div>}
      {open && list.length > 0 && (
        <div className="absolute z-20 left-0 right-0 mt-1 rounded-xl border border-slate-700 bg-slate-900 shadow-xl overflow-hidden divide-y divide-slate-800">
          {list.map(c => (
            <button
              type="button"
              key={c.id}
              onMouseDown={(e) => { e.preventDefault(); onPick(c.id); setOpen(false); }}
              className="w-full text-left px-3 py-2 hover:bg-slate-800"
            >
              <div className="font-semibold text-bright truncate">{label(c)}</div>
              <div className="text-[11px] text-slate-500 truncate">
                {[c.name !== label(c) ? c.name : '', c.bin_iin ? `БИН/ИИН ${c.bin_iin}` : '', c.phone || '', c.projects_count > 0 ? `проектов: ${c.projects_count}` : ''].filter(Boolean).join(' · ')}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// Время «ЧЧ:ММ» без возни: набираете 10, 1030 или 10:30 — приводится к 10:00 / 10:30 при выходе из поля
const TimeInput: React.FC<{ value: string; onChange: (v: string) => void; placeholder?: string }> = ({ value, onChange, placeholder }) => {
  const [text, setText] = useState(value || '');
  useEffect(() => { setText(value || ''); }, [value]);
  const normalize = (raw: string) => {
    const d = raw.replace(/\D/g, '');
    if (!d) return '';
    let h: number, m: number;
    if (d.length <= 2) { h = Number(d); m = 0; }
    else if (d.length === 3) { h = Number(d.slice(0, 1)); m = Number(d.slice(1)); }
    else { h = Number(d.slice(0, 2)); m = Number(d.slice(2, 4)); }
    if (h > 23 || m > 59) return '';
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      value={text}
      placeholder={placeholder || '10:00'}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { const v = normalize(text); setText(v); onChange(v); }}
      onKeyDown={(e) => { if (e.key === 'Enter') { const v = normalize(text); setText(v); onChange(v); } }}
      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
    />
  );
};

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  outsourcers,
  customers = [],
  onSaveCustomer,
  onSaveProject,
  onDeleteProject,
  selectedProject,
  setSelectedProject,
  isOwner = false,
  expenses = [],
  expenseCategories = [],
  onReload
}) => {
  // Категории затрат проекта = категории из «Расходов», кроме общих (маркетинг, аутсорс, офис, интернет)
  const NON_PROJECT_CATEGORIES = ['маркетинг', 'аутсорсеры', 'аренда офиса', 'интернет'];
  const projectExpenseCategories = expenseCategories.filter(c => !NON_PROJECT_CATEGORIES.includes(c.name.trim().toLowerCase()));
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState('all');

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isChangeContactModalOpen, setIsChangeContactModalOpen] = useState(false);
  const [newContactPersonName, setNewContactPersonName] = useState('');
  const [newContactPersonPhone, setNewContactPersonPhone] = useState('');
  const [newContactPersonRole, setNewContactPersonRole] = useState('');
  const [rememberContactInCustomer, setRememberContactInCustomer] = useState(true);
  const [saving, setSaving] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);

  // Automatically open detail modal when selectedProject is set from Dashboard or Customer view
  React.useEffect(() => {
    if (selectedProject) {
      setIsDetailModalOpen(true);
    }
  }, [selectedProject]);

  const handleCloseDetailModal = () => {
    setIsDetailModalOpen(false);
    setSelectedProject(null);
  };

  const [formData, setFormData] = useState<any>({
    id: undefined,
    project_number: '',
    client_name: '',
    client_company: '',
    client_contact: '',
    description: '',
    service_type: 'фотосъемка',
    status: 'in_progress',
    work_date: new Date().toISOString().split('T')[0],
    location: '',
    work_time_start: '',
    work_time_end: '',
    total_price: 0,
    total_paid: 0,
    payment_status: 'pending',
    payment_method: 'Безнал',
    outsource_cost: 0,
    transfer_cost: 0,
    transfer_extra: 0,
    kp_document_name: '',
    result_link: '',
    outsourcers_data: []
  });

  // Быстрое добавление исполнителя прямо из формы проекта
  const [newOutOpen, setNewOutOpen] = useState(false);
  const [newOutBusy, setNewOutBusy] = useState(false);
  const [newOutErr, setNewOutErr] = useState('');
  const [newOut, setNewOut] = useState({ name: '', role: '', phone: '', rate: '' });
  const [outRoles, setOutRoles] = useState<string[]>([]);
  useEffect(() => {
    if (!newOutOpen || outRoles.length) return;
    fetch('/api/outsourcer-roles').then(r => (r.ok ? r.json() : [])).then((rs: any[]) => setOutRoles(rs.map(r => r.name))).catch(() => {});
  }, [newOutOpen]);

  const createOutsourcer = async () => {
    const name = newOut.name.trim();
    const role = newOut.role.trim();
    if (!name || !role) { setNewOutErr('Укажите имя и специализацию'); return; }
    setNewOutBusy(true);
    setNewOutErr('');
    try {
      const rate = parseFloat(newOut.rate.replace(/\s/g, '').replace(',', '.')) || 0;
      const res = await fetch('/api/outsourcers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, role, phone: newOut.phone.trim() || undefined, rate_type: 'fixed', default_rate: rate }),
      });
      if (!res.ok) { setNewOutErr('Не удалось добавить исполнителя'); return; }
      const created = await res.json();
      setFormData((prev: any) => {
        const newOD = [...prev.outsourcers_data, {
          outsourcer_id: created.id,
          role: created.role || role,
          agreed_amount: isOwner ? (rate || 30000) : 0,
          paid_amount: 0,
          status: 'assigned'
        }];
        return {
          ...prev,
          outsourcers_data: newOD,
          ...(isOwner ? { outsource_cost: newOD.reduce((sum: number, it: any) => sum + (it.agreed_amount || 0), 0) } : {})
        };
      });
      setNewOut({ name: '', role: '', phone: '', rate: '' });
      setNewOutOpen(false);
      if (onReload) await onReload();
    } catch {
      setNewOutErr('Ошибка сети');
    } finally {
      setNewOutBusy(false);
    }
  };

  const openCreateModal = () => {
    setNewOutOpen(false);
    setFormData({
      id: undefined,
      project_number: '',
      client_name: '',
      client_company: '',
      client_contact: '',
      customer_id: undefined,
      save_as_new_customer: true,
      description: '',
      service_type: 'фотосъемка',
      status: 'in_progress',
      work_date: new Date().toISOString().split('T')[0],
      location: '',
      work_time_start: '',
      work_time_end: '',
      total_price: 0,
      total_paid: 0,
      payment_status: 'pending',
      payment_method: 'Безнал',
      outsource_cost: 0,
      transfer_cost: 0,
      transfer_extra: 0,
      kp_document_name: '',
      result_link: '',
      outsourcers_data: [],
      ...(isOwner ? { project_expenses: [] } : {})
    });
    setIsEditModalOpen(true);
  };

  const openEditModal = (p: Project, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFormData({
      id: p.id,
      project_number: p.project_number,
      client_name: p.client_name,
      client_company: p.client_company || '',
      client_contact: p.client_contact || '',
      customer_id: p.customer_id,
      save_as_new_customer: true,
      description: p.description || '',
      service_type: p.service_type || 'фотосъемка',
      status: p.status,
      work_date: p.work_date || new Date().toISOString().split('T')[0],
      location: p.location || '',
      work_time_start: p.work_time_start || '',
      work_time_end: p.work_time_end || '',
      total_price: p.total_price,
      total_paid: p.total_paid,
      payment_status: p.payment_status,
      payment_method: p.payment_method || 'Безнал',
      ...(isOwner
        ? { outsource_cost: p.outsource_cost ?? 0, transfer_cost: p.transfer_cost ?? 0, transfer_extra: p.transfer_extra ?? 0 }
        : {}),
      kp_document_name: p.kp_document_name || '',
      result_link: p.result_link || '',
      ...(isOwner
        ? {
            project_expenses: expenses
              .filter(x => x.project_id === p.id)
              .map(x => ({ category: x.category, amount: x.amount, notes: x.notes || '' })),
          }
        : {}),
      outsourcers_data: p.outsourcers.map(po => ({
        outsourcer_id: po.outsourcer_id,
        role: po.role || 'Исполнитель',
        agreed_amount: po.agreed_amount ?? 0,
        paid_amount: po.paid_amount ?? 0,
        status: po.status
      }))
    });
    setIsEditModalOpen(true);
  };

  const openProjectDetails = (p: Project) => {
    setSelectedProject(p);
    setIsDetailModalOpen(true);
  };

  // Занятость исполнителя: другие проекты в тот же день (с учётом времени, если оно указано)
  const toMin = (t?: string) => (t && /^\d{1,2}:\d{2}$/.test(t) ? parseInt(t.split(':')[0]) * 60 + parseInt(t.split(':')[1]) : null);
  const busyConflicts = (outsourcerId: number): string[] => {
    if (!formData.work_date) return [];
    const s1 = toMin(formData.work_time_start);
    const e1 = toMin(formData.work_time_end) ?? s1;
    const res: string[] = [];
    projects.forEach((p) => {
      if (p.id === formData.id || p.status === 'cancelled' || !p.work_date) return;
      if (p.work_date.slice(0, 10) !== formData.work_date) return;
      if (!p.outsourcers?.some((o) => o.outsourcer_id === outsourcerId)) return;
      const s2 = toMin(p.work_time_start);
      const e2 = toMin(p.work_time_end) ?? s2;
      const label = `${p.client_name}${p.work_time_start ? ` (${p.work_time_start}${p.work_time_end ? '–' + p.work_time_end : ''})` : ' (время не указано)'}`;
      if (s1 === null || s2 === null) res.push(label);
      else if (s1 < (e2 as number) + (e2 === s2 ? 1 : 0) && s2 < (e1 as number) + (e1 === s1 ? 1 : 0)) res.push(label);
    });
    return res;
  };

  // Выбор заказчика из базы (из подсказки в поле «Компания»): подставляем компанию, контакт и телефон
  const pickCustomer = (custId?: number) => {
    if (!custId) {
      setFormData((prev: any) => ({ ...prev, customer_id: undefined }));
      return;
    }
    const cust = customers.find(c => c.id === custId);
    if (!cust) return;
    const firstContact = cust.contact_persons && cust.contact_persons.length > 0 ? cust.contact_persons[0] : null;
    setFormData((prev: any) => ({
      ...prev,
      customer_id: cust.id,
      client_name: firstContact ? firstContact.name : cust.name,
      client_company: cust.company || cust.name || prev.client_company,
      client_contact: firstContact?.phone || cust.phone || prev.client_contact,
    }));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
    let finalCustId = formData.customer_id;
    // Заказчик сохраняется в базу сам; если такой уже есть (по названию компании или имени) — берём его, дубль не создаём
    if (!finalCustId) {
      const norm = (t?: string) => (t || '').toLowerCase().replace(/[\s"«»]/g, '');
      const key = norm(formData.client_company) || norm(formData.client_name);
      const existing = key ? customers.find(c => norm(c.company) === key || norm(c.name) === key) : undefined;
      if (existing) finalCustId = existing.id;
    }
    if (!finalCustId && formData.save_as_new_customer && onSaveCustomer && formData.client_name.trim()) {
      try {
        const newCust = await onSaveCustomer({
          name: formData.client_name.trim(),
          company: formData.client_company || '',
          phone: formData.client_contact || '',
        });
        if (newCust && newCust.id) {
          finalCustId = newCust.id;
        }
      } catch (err) {
        console.error("Auto create customer err:", err);
      }
    }
    const { save_as_new_customer, ...restData } = formData;
    if (!isOwner) {
      // Суммы и затраты меняет только руководитель — сотрудник их не шлёт
      delete restData.outsource_cost; delete restData.transfer_cost; delete restData.transfer_extra; delete restData.org_cost;
    }
    const ok = await onSaveProject({ ...restData, customer_id: finalCustId });
    if (ok) setIsEditModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const formatCurrency = (val: number | null | undefined) => {
    return new Intl.NumberFormat('ru-RU').format(Math.round(val || 0)) + ' ₸';
  };

  const filteredProjects = projects.filter((p) => {
    const matchesSearch = 
      p.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.description && p.description.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (p.project_number && p.project_number.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (p.client_company && p.client_company.toLowerCase().includes(searchTerm.toLowerCase()));

    const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
    const matchesPayment = paymentFilter === 'all' || p.payment_status === paymentFilter;

    return matchesSearch && matchesStatus && matchesPayment;
  }).sort((a, b) => {
    // По дате съёмки: сверху самая поздняя; без даты — вниз, при равных датах — новее по id выше
    const da = a.work_date || '';
    const db = b.work_date || '';
    if (da !== db) return da < db ? 1 : -1;
    return b.id - a.id;
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h1 className="text-[30px] font-semibold text-bright tracking-tight leading-tight">
            Проекты студии
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Учёт заказов, оплат клиентов, затрат на аутсорс и выплат подрядчикам
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold text-xs shadow-lg shadow-accent/20 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Новый проект</span>
        </button>
      </div>

      {/* Search and Filters Bar */}
      <div className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 shadow-xl flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Поиск по проектам и клиентам..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-bright placeholder-slate-500 focus:outline-none focus:border-accent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 text-slate-300 text-xs rounded-xl px-3 py-2 font-medium focus:outline-none"
          >
            <option value="all">Все статусы производства</option>
            <option value="in_progress">В работе</option>
            <option value="shooting">Съёмка</option>
            <option value="editing">Монтаж</option>
            <option value="delivered">Сдано на согласование</option>
            <option value="completed">Проект закрыт полностью</option>
          </select>

          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 text-slate-300 text-xs rounded-xl px-3 py-2 font-medium focus:outline-none"
          >
            <option value="all">Все статусы оплаты</option>
            <option value="pending">Ожидает оплаты (долг)</option>
            <option value="prepaid">Предоплата 50%</option>
            <option value="paid">Полная оплата</option>
          </select>
        </div>
      </div>

      {/* Projects Table (Dark Slate) */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="uppercase bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3.5 px-4">Код / Дата</th>
                <th className="py-3.5 px-4">Заказчик / Компания</th>
                <th className="py-3.5 px-4">Описание работ</th>
                <th className="py-3.5 px-4">Стоимость проекта</th>
                <th className="py-3.5 px-4">Оплачено клиентом</th>
                <th className="py-3.5 px-4">Способ оплаты</th>
                {isOwner && <th className="py-3.5 px-4">Аутсорс</th>}
                <th className="py-3.5 px-4">Статус</th>
                <th className="py-3.5 px-4 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredProjects.length === 0 ? (
                <tr>
                  <td colSpan={isOwner ? 9 : 8} className="py-12 text-center text-slate-500">
                    Проектов не найдено
                  </td>
                </tr>
              ) : (
                filteredProjects.map((p) => {
                  const clientDebt = Math.max(0, p.total_price - p.total_paid);
                  const isPaid = p.payment_status === 'paid' || clientDebt === 0;

                  const totalOutAgreed = p.outsourcers.reduce((sum, o) => sum + (o.agreed_amount ?? 0), 0) || (p.outsource_cost ?? 0);
                  const totalOutPaid = p.outsourcers.reduce((sum, o) => sum + (o.paid_amount ?? 0), 0);
                  const totalOutDebt = Math.max(0, totalOutAgreed - totalOutPaid);

                  return (
                    <tr 
                      key={p.id} 
                      onClick={() => openProjectDetails(p)}
                      className="hover:bg-slate-800/40 cursor-pointer transition-colors group"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-bold text-accent-soft">
                          {p.project_number || `#${p.id}`}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {p.work_date || 'Без даты'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 font-bold text-bright group-hover:text-accent-soft transition-colors">
                          <span>{p.client_name}</span>
                          {p.customer_id && (() => {
                            const c = customers.find(item => item.id === p.customer_id);
                            if (c && c.projects_count > 1) return <RankBadge count={c.projects_count} />;
                            return null;
                          })()}
                        </div>
                        {p.client_company && (
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Building className="w-3 h-3 text-slate-500" />
                            <span>{p.client_company}</span>
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="text-slate-200 line-clamp-1">{p.description || p.service_type || '—'}</div>
                        <div className="text-[11px] text-slate-500">{p.service_type}</div>
                      </td>

                      <td className="py-3.5 px-4 font-black text-bright whitespace-nowrap text-sm">
                        {formatCurrency(p.total_price)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-emerald-400">
                          {formatCurrency(p.total_paid)}
                        </div>
                        {clientDebt > 0 ? (
                          <div className="text-[11px] text-amber-400 font-semibold">
                            Долг: {formatCurrency(clientDebt)}
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">Закрыто</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap font-medium text-slate-400">
                        {p.payment_method || 'Безнал'}
                      </td>

                      {isOwner && <td className="py-3.5 px-4 whitespace-nowrap">
                        {totalOutAgreed > 0 ? (
                          <div>
                            <div className="font-bold text-slate-200">
                              {formatCurrency(totalOutAgreed)}
                            </div>
                            <div className="text-[11px] text-emerald-400">
                              Оплачено: {formatCurrency(totalOutPaid)}
                            </div>
                            {totalOutDebt > 0 && (
                              <div className="text-[11px] text-rose-400 font-bold">
                                Долг: {formatCurrency(totalOutDebt)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-500">0 ₸</span>
                        )}
                      </td>}

                      <td className="py-3.5 px-3 w-[132px] max-w-[132px]">
                        {p.status === 'completed' && (
                          <span className="inline-block text-[11px] leading-tight px-2.5 py-1 rounded-lg whitespace-normal font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            Проект закрыт полностью
                          </span>
                        )}
                        {p.status === 'delivered' && (
                          <span className="inline-block text-[11px] leading-tight px-2.5 py-1 rounded-lg whitespace-normal font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                            Сдано на согласование
                          </span>
                        )}
                        {p.status === 'new' && (
                          <span className="inline-block text-[11px] leading-tight px-2.5 py-1 rounded-lg whitespace-normal font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                            Новая заявка
                          </span>
                        )}
                        {p.status === 'kp_sent' && (
                          <span className="inline-block text-[11px] leading-tight px-2.5 py-1 rounded-lg whitespace-normal font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            КП отправлено
                          </span>
                        )}
                        {p.status === 'shooting' && (
                          <span className="inline-block text-[11px] leading-tight px-2.5 py-1 rounded-lg whitespace-normal font-semibold bg-accent/15 text-accent-pale border border-accent/30">
                            Съёмочный процесс
                          </span>
                        )}
                        {p.status === 'editing' && (
                          <span className="inline-block text-[11px] leading-tight px-2.5 py-1 rounded-lg whitespace-normal font-semibold bg-purple-500/15 text-purple-300 border border-purple-500/30">
                            Монтаж / постпродакшн
                          </span>
                        )}
                        {(!p.status || p.status === 'in_progress') && (
                          <span className="inline-block text-[11px] leading-tight px-2.5 py-1 rounded-lg whitespace-normal font-semibold bg-accent/15 text-accent-pale border border-accent/30">
                            В работе
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end">
                          <RowMenu
                            items={[
                              { label: 'Редактировать', icon: <Edit3 className="w-4 h-4" />, onClick: (e) => openEditModal(p, e) },
                              ...(isOwner ? [{ label: 'Удалить', icon: <Trash2 className="w-4 h-4" />, danger: true, onClick: async () => { if (await confirmDialog(`Удалить проект "${p.client_name}"?`)) onDeleteProject(p.id); } }] : []),
                            ]}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 1. Modal DETAIL VIEW (Клик на проект - подробная карточка) */}
      {isDetailModalOpen && selectedProject && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl shadow-2xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-4 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-accent/20 text-accent-pale border border-accent/30">
                    {selectedProject.project_number || `#${selectedProject.id}`}
                  </span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold">
                    {selectedProject.status === 'completed' ? 'Завершён' : selectedProject.status === 'delivered' ? 'Сдан' : 'В работе'}
                  </span>
                </div>
                <h2 className="text-2xl font-black text-bright mt-2">
                  {selectedProject.client_name}
                </h2>
                {selectedProject.client_company && (
                  <div className="text-sm text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <Building className="w-4 h-4 text-slate-500" />
                    <span>{selectedProject.client_company}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 mt-2">
                  {selectedProject.customer_id ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                      <span>Постоянный клиент из базы: {customers.find(c => c.id === selectedProject.customer_id)?.name || selectedProject.client_name}</span>
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (onSaveCustomer) {
                            const newCust = await onSaveCustomer({
                              name: selectedProject.client_name.trim(),
                              company: selectedProject.client_company || '',
                              phone: selectedProject.client_contact || '',
                            });
                            if (newCust && newCust.id) {
                              const ok = await onSaveProject({ id: selectedProject.id, customer_id: newCust.id });
                              if (ok) setSelectedProject({
                                ...selectedProject,
                                customer_id: newCust.id
                              });
                            }
                          }
                        }}
                        className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent-pale border border-accent/30 flex items-center gap-1.5 transition-colors shadow-sm"
                        title="Добавить клиента в постоянную базу заказчиков"
                      >
                        <span>+ Добавить заказчика "{selectedProject.client_name}" в базу</span>
                      </button>

                      {customers.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={async (e) => {
                            const cId = Number(e.target.value);
                            if (cId) {
                              const ok = await onSaveProject({ id: selectedProject.id, customer_id: cId });
                              if (ok) setSelectedProject({
                                ...selectedProject,
                                customer_id: cId
                              });
                              else e.target.value = '';
                            }
                          }}
                          className="bg-slate-950 border border-slate-700 text-slate-300 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-accent cursor-pointer"
                        >
                          <option value="">-- Или привязать к заказчику из базы --</option>
                          {customers.map(c => (
                            <option key={c.id} value={c.id}>
                              {c.name} {c.company ? `(${c.company})` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <button
                onClick={handleCloseDetailModal}
                className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-6 h-6 text-accent-fg" />
              </button>
            </div>

            <div className="space-y-6 mt-6 text-xs">
              {/* Client & Representative block with fast Change Contact button */}
              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-slate-400 font-semibold text-xs flex items-center gap-1.5">
                    <span>Ответственный представитель заказчика по проекту</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNewContactPersonName(selectedProject.client_name);
                      setNewContactPersonPhone(selectedProject.client_contact || '');
                      setIsChangeContactModalOpen(true);
                    }}
                    className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent-pale border border-accent/30 flex items-center gap-1.5 transition-colors shadow-sm"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Сменить ответственного</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Имя ответственного:</span>
                    <span className="font-bold text-bright text-sm">{selectedProject.client_name}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Контакты (Телефон/Телеграм):</span>
                    <span className="font-bold text-bright text-sm">{selectedProject.client_contact || 'Не указан'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Компания / Бренд:</span>
                    <span className="font-bold text-slate-300 text-sm">{selectedProject.client_company || 'Частное лицо'}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <div className="text-slate-500 mb-1">Дата съёмки / работы:</div>
                  <div className="font-bold text-bright text-sm">
                    {selectedProject.work_date || 'Без даты'}
                    {selectedProject.work_time_start ? ` · ${selectedProject.work_time_start}${selectedProject.work_time_end ? '–' + selectedProject.work_time_end : ''}` : ''}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500 mb-1">Тип услуги:</div>
                  <div className="font-bold text-bright text-sm capitalize">
                    {selectedProject.service_type || 'Контент-продакшн'}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <div className="text-slate-500 mb-1">Адрес / место проведения:</div>
                  <div className="font-bold text-bright text-sm">
                    {selectedProject.location || 'Не указан'}
                  </div>
                </div>
              </div>

              <div>
                <div className="font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Описание проекта / ТЗ:
                </div>
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-slate-200 leading-relaxed text-sm">
                  {selectedProject.description || 'Описание проекта отсутствует'}
                </div>
              </div>

              {selectedProject.result_link && (
                <div>
                  <div className="font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                    Ссылка на сданные материалы (Облако):
                  </div>
                  <a
                    href={safeHref(selectedProject.result_link) ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-300 font-semibold text-sm hover:bg-emerald-500/20 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <span>{selectedProject.result_link}</span>
                    </span>
                  </a>
                </div>
              )}

              {/* КП */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                <div className="font-bold text-slate-400 uppercase tracking-wider text-xs flex items-center gap-1.5">
                  КП
                </div>
                <div className="p-3 bg-slate-900 rounded-lg border border-slate-800">
                  <div className="text-slate-400 text-xs font-semibold flex items-center gap-1.5 mb-1.5">
                    Отправленное КП (Коммерческое предложение):
                  </div>
                  {selectedProject.kp_document_name ? (
                    <div className="font-bold text-bright text-sm flex items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded bg-accent/20 text-accent-pale font-mono text-xs border border-accent/30">
                        {selectedProject.kp_document_name}
                      </span>
                    </div>
                  ) : (
                    <div className="text-slate-500 italic text-xs">КП не прикреплено / индивидуальный расчет</div>
                  )}
                </div>
              </div>

              {/* Client Financials */}
              <div className="bg-slate-950 rounded-xl border border-slate-800 p-5">
                <div className="font-bold text-slate-400 uppercase tracking-wider mb-4 flex items-center gap-1.5">
                  Финансы и расчёты с заказчиком
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div>
                    <div className="text-slate-500 mb-1">Стоимость проекта</div>
                    <div className="text-lg font-black text-bright">
                      {formatCurrency(selectedProject.total_price)}
                    </div>
                  </div>

                  <div>
                    <div className="text-slate-500 mb-1">Оплачено клиентом</div>
                    <div className="text-lg font-black text-emerald-400">
                      {formatCurrency(selectedProject.total_paid)}
                    </div>
                  </div>

                  <div>
                    <div className="text-slate-500 mb-1">Остаток долга клиента</div>
                    <div className="text-lg font-black text-amber-400">
                      {formatCurrency(Math.max(0, selectedProject.total_price - selectedProject.total_paid))}
                    </div>
                  </div>

                  <div>
                    <div className="text-slate-500 mb-1">Способ оплаты</div>
                    <div className="text-base font-bold text-slate-200">
                      {selectedProject.payment_method || 'Безнал'}
                    </div>
                  </div>
                </div>

                <PaymentsJournal
                  project={selectedProject}
                  isOwner={isOwner}
                  onChanged={(s) => {
                    setSelectedProject({ ...selectedProject, total_paid: s.total_paid, payment_status: s.payment_status as Project['payment_status'] });
                    if (onReload) onReload();
                  }}
                />
                <div className="flex flex-wrap justify-end gap-2 mt-4">
                  <CloseProjectButton
                    project={selectedProject}
                    onClose={async () => {
                      const ok = await onSaveProject({ id: selectedProject.id, status: 'completed' });
                      if (ok) setSelectedProject({ ...selectedProject, status: 'completed' });
                      return ok;
                    }}
                  />
                </div>
              </div>

              {/* Outsource and Contractors Breakdown */}
              <div className="bg-slate-950 rounded-xl border border-slate-800 p-5">
                <div className="font-bold text-slate-300 uppercase tracking-wider mb-4 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    Подрядчики и расчеты с аутсорсерами по проекту
                  </span>
                  <span className="text-[11px] text-purple-400 font-bold bg-purple-500/10 px-2.5 py-0.5 rounded-lg border border-purple-500/20">
                    100% аутсорс-продакшн
                  </span>
                </div>

                {selectedProject.outsourcers && selectedProject.outsourcers.length > 0 ? (
                  <div className="space-y-3">
                    {selectedProject.outsourcers.map((po) => {
                      const debt = Math.max(0, (po.agreed_amount ?? 0) - (po.paid_amount ?? 0));

                      return (
                        <div key={po.id} className="bg-slate-900 p-4 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <div className="font-bold text-bright text-sm">
                              {po.outsourcer_name || `Подрядчик #${po.outsourcer_id}`}
                            </div>
                            <div className="text-slate-400">{po.role || 'Исполнитель'}</div>
                          </div>

                          {isOwner && <div className="flex items-center gap-6">
                            <div>
                              <span className="text-slate-500 block text-[11px]">Согласовано по оплате:</span>
                              <span className="font-bold text-bright text-sm">{formatCurrency(po.agreed_amount)}</span>
                            </div>

                            <div>
                              <span className="text-slate-500 block text-[11px]">Выплачено студией:</span>
                              <span className="font-bold text-emerald-400 text-sm">{formatCurrency(po.paid_amount)}</span>
                            </div>

                            <div>
                              <span className="text-slate-500 block text-[11px]">Долг подрядчику:</span>
                              <span className={`font-bold text-sm ${debt > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                                {debt > 0 ? formatCurrency(debt) : '0 ₸ (Оплачено)'}
                              </span>
                            </div>
                          </div>}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 text-slate-400">
                    Исполнители не назначены
                  </div>
                )}
              </div>
            </div>

            <div className="pt-6 border-t border-slate-800 flex items-center justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setIsDetailModalOpen(false);
                  openEditModal(selectedProject);
                }}
                className="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold text-xs shadow-lg shadow-accent/20 flex items-center gap-1.5"
              >
                <Edit3 className="w-4 h-4" />
                <span>Редактировать проект</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Modal EDIT / CREATE PROJECT */}
      {isEditModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto shadow-2xl p-6 sm:p-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h2 className="text-xl font-bold text-bright">
                {formData.id ? 'Редактирование проекта' : 'Новый проект'}
              </h2>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5 text-accent-fg" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4 mt-5 text-xs">
              {/* Select from Customer Database */}
              <div className={`p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5 ${formData.customer_id ? '' : 'hidden'}`}>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <span>Заказчик из базы клиентов</span>
                  </label>
                  {formData.customer_id && (
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, customer_id: undefined })}
                      className="text-[11px] text-rose-400 hover:underline"
                    >
                      Отвязать от базы
                    </button>
                  )}
                </div>


                {/* Info pill about selected customer */}
                {formData.customer_id && (() => {
                  const cust = customers.find(c => c.id === formData.customer_id);
                  if (!cust) return null;
                  return (
                    <div className="p-2.5 rounded-lg bg-accent/10 border border-accent/25 text-[11px] space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1 font-semibold text-accent-pale">
                        <span className="flex items-center gap-1">
                          Компания / Клиент: <strong>{cust.company || cust.name}</strong>
                        </span>
                        {cust.projects_count > 0 ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                            ⭐ Повторный клиент: уже {cust.projects_count} {cust.projects_count === 1 ? 'проект' : 'проекта'} (LTV: {formatCurrency(cust.total_spent)})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">
                            Первое обращение клиента в студию
                          </span>
                        )}
                      </div>

                      {/* If company has multiple contact persons, let user easily choose the person for this project */}
                      {cust.contact_persons && cust.contact_persons.length > 0 && (
                        <div className="pt-2 border-t border-slate-800">
                          <label className="block text-slate-400 font-semibold mb-1 flex items-center gap-1">
                            <span>Ответственное лицо от компании ({cust.contact_persons.length} в базе):</span>
                          </label>
                          <select
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === '__CUSTOM__') {
                                // Keep or clear for manual typing
                              } else {
                                const found = cust.contact_persons?.find(cp => cp.name === val);
                                if (found) {
                                  setFormData({
                                    ...formData,
                                    client_name: found.name,
                                    client_contact: found.phone || formData.client_contact
                                  });
                                }
                              }
                            }}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-bright"
                          >
                            <option value="">-- Выбрать известного ответственного компании --</option>
                            {cust.contact_persons.map((cp, idx) => (
                              <option key={idx} value={cp.name}>
                                {cp.name} {cp.role ? `(${cp.role})` : ''} {cp.phone ? `• ${cp.phone}` : ''}
                              </option>
                            ))}
                            <option value="__CUSTOM__">+ Указать другого / нового ответственного по этому проекту...</option>
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })()}

              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Имя ответственного от заказчика (Контактное лицо) *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.client_name}
                    onChange={(e) => setFormData({ ...formData, client_name: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                    placeholder="Например: Дарья (маркетинг-директор)"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Компания / Организация
                  </label>
                  <CompanyAutocomplete
                    customers={customers}
                    value={formData.client_company}
                    customerId={formData.customer_id}
                    onType={(text) => setFormData((prev: any) => ({ ...prev, client_company: text, customer_id: undefined }))}
                    onPick={pickCustomer}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Контакты (Телефон/Телеграм)
                  </label>
                  <input
                    type="text"
                    value={formData.client_contact}
                    onChange={(e) => setFormData({ ...formData, client_contact: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                    placeholder="+7 707 ..."
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Тип услуги
                  </label>
                  <select
                    value={formData.service_type}
                    onChange={(e) => setFormData({ ...formData, service_type: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  >
                    <option value="фотосъемка">Фотосъемка</option>
                    <option value="видеосъемка">Видеосъемка</option>
                    <option value="фото и видео">Фото и видео</option>
                    <option value="монтаж">Монтаж рилс / клипов</option>
                    <option value="аэросъемка">Аэросъемка (дрон)</option>
                    <option value="трансляция">Трансляция</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Дата съемки / работы
                  </label>
                  <DateInput
                    
                    value={formData.work_date}
                    onChange={(e) => setFormData({ ...formData, work_date: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  />
                </div>

              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Время съёмки (с — до)
                    </label>
                    <div className="flex items-center gap-2">
                      <TimeInput value={formData.work_time_start} onChange={(v) => setFormData((prev: any) => ({ ...prev, work_time_start: v }))} />
                      <span className="text-slate-500">—</span>
                      <TimeInput value={formData.work_time_end} onChange={(v) => setFormData((prev: any) => ({ ...prev, work_time_end: v }))} />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Адрес / место проведения работ
                    </label>
                    <input
                      type="text"
                      value={formData.location}
                      onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                      placeholder="Город, улица, дом, зал / студия"
                    />
                  </div>
                </div>

                <div className="flex flex-col">
                  <label className="block text-slate-400 font-semibold mb-1">
                    Описание проекта / ТЗ
                  </label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent flex-1 min-h-[88px] resize-none"
                    placeholder="Что снимаем, тайминг, пожелания..."
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Ссылка на проект / сданные материалы (Яндекс Диск / Google Drive)
                </label>
                <input
                  type="text"
                  value={formData.result_link}
                  onChange={(e) => setFormData({ ...formData, result_link: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  placeholder="https://..."
                />
              </div>

              {/* КП */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1 flex items-center gap-1.5">
                    Прикреплённое КП (Документ / Название)
                  </label>
                  <input
                    type="text"
                    value={formData.kp_document_name || ''}
                    onChange={(e) => setFormData({ ...formData, kp_document_name: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent font-mono text-xs"
                    placeholder="Например: КП_Компания_2026.pdf"
                  />
                </div>
              </div>

              {/* Financial Math */}
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-4">
                <div className="text-xs font-bold text-accent-soft uppercase tracking-wider flex items-center gap-1.5">
                  Финансовая математика проекта
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Стоимость проекта (₸) *
                    </label>
                    <NumInput
                      required
                      value={formData.total_price}
                      onChange={(e) => setFormData({ ...formData, total_price: parseFloat(e.target.value) || 0 })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-bright font-bold focus:border-accent"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      {formData.id ? 'Оплачено клиентом (₸)' : 'Первая оплата (₸)'}
                    </label>
                    {formData.id ? (
                      <div className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-emerald-400 font-bold">
                        {new Intl.NumberFormat('ru-RU').format(Math.round(formData.total_paid || 0))} ₸
                        <div className="text-[11px] font-normal text-slate-500">Оплаты вносятся в журнале в карточке проекта</div>
                      </div>
                    ) : (
                      <NumInput
                        value={formData.total_paid}
                        onChange={(e) => setFormData({ ...formData, total_paid: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-emerald-400 font-bold focus:border-accent"
                      />
                    )}
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Способ оплаты
                    </label>
                    <select
                      value={formData.payment_method}
                      onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-bright font-medium focus:border-accent"
                    >
                      {PAYMENT_METHODS.map(m => <option key={m} value={m}>{m}</option>)}
                      {/* старое значение (например «Перевод») остаётся видимым у уже сохранённого проекта */}
                      {!!formData.payment_method && !PAYMENT_METHODS.includes(formData.payment_method) && (
                        <option value={formData.payment_method}>{formData.payment_method} (старый способ)</option>
                      )}
                    </select>
                  </div>

                </div>

                {/* Outsource Selection and Tracking */}
                <div className="pt-2 border-t border-slate-800">
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-slate-400 font-semibold">
                      Подрядчики / Аутсорсеры на проект:
                    </label>
                    {isOwner && (
                    <span className="text-slate-400">
                      Общая сумма на аутсорс: <strong className="text-bright">{formatCurrency(formData.outsource_cost)}</strong>
                    </span>
                    )}
                  </div>

                  <select
                    onChange={(e) => {
                      const outId = parseInt(e.target.value);
                      if (!outId) return;
                      const selectedOut = outsourcers.find(o => o.id === outId);
                      if (selectedOut) {
                        const exists = formData.outsourcers_data.some((od: any) => od.outsourcer_id === outId);
                        if (!exists) {
                          const newOD = [...formData.outsourcers_data, {
                            outsourcer_id: outId,
                            role: selectedOut.role,
                            // Сумму ставит руководитель; сотруднику — 0 без подстановки (сервер всё равно не примет)
                            agreed_amount: isOwner ? (selectedOut.default_rate || 30000) : 0,
                            paid_amount: 0,
                            status: 'assigned'
                          }];
                          setFormData({
                            ...formData,
                            outsourcers_data: newOD,
                            ...(isOwner ? { outsource_cost: newOD.reduce((sum: number, it: any) => sum + (it.agreed_amount || 0), 0) } : {})
                          });
                        }
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-300 focus:border-accent"
                  >
                    <option value="">+ Выбрать аутсорсера из базы и назначить...</option>
                    {outsourcers.map(o => (
                      <option key={o.id} value={o.id}>
                        {busyConflicts(o.id).length > 0 ? '⚠ занят · ' : ''}{o.name} ({o.role}{isOwner ? ` — ставка ${o.default_rate ? `${o.default_rate} ₸` : 'договорная'}` : ''})
                      </option>
                    ))}
                  </select>

                  <div className="mt-2">
                    <button type="button" onClick={() => { setNewOutOpen(o => !o); setNewOutErr(''); }}
                      className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700">
                      {newOutOpen ? '× Отмена' : '+ Новый исполнитель'}
                    </button>
                    {newOutOpen && (
                      <div className="mt-2 p-3 bg-slate-900 rounded-xl border border-slate-800 grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input value={newOut.name} onChange={(e) => setNewOut({ ...newOut, name: e.target.value })} placeholder="Имя"
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent" />
                        <div>
                          <input list="new-outsourcer-roles" value={newOut.role} onChange={(e) => setNewOut({ ...newOut, role: e.target.value })} placeholder="Специализация"
                            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent" />
                          <datalist id="new-outsourcer-roles">{outRoles.map(r => <option key={r} value={r} />)}</datalist>
                        </div>
                        <input value={newOut.phone} onChange={(e) => setNewOut({ ...newOut, phone: e.target.value })} placeholder="Телефон"
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent" />
                        <input value={newOut.rate} onChange={(e) => setNewOut({ ...newOut, rate: e.target.value })} placeholder="Ставка (₸)"
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent" />
                        {newOutErr && <div className="sm:col-span-4 text-rose-400">{newOutErr}</div>}
                        <div className="sm:col-span-4 flex justify-end">
                          <button type="button" onClick={createOutsourcer} disabled={newOutBusy}
                            className="px-4 py-1.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-40 text-white font-bold">
                            {newOutBusy ? 'Добавляю…' : 'Добавить в проект'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {formData.outsourcers_data.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {formData.outsourcers_data.map((od: any, idx: number) => {
                        const oInfo = outsourcers.find(o => o.id === od.outsourcer_id);
                        const debt = Math.max(0, (od.agreed_amount || 0) - (od.paid_amount || 0));

                        return (
                          <div key={idx} className="bg-slate-900 p-3 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <div className="font-bold text-bright">{oInfo?.name || `Аутсорсер #${od.outsourcer_id}`}</div>
                              <div className="text-[11px] text-slate-400">{od.role}</div>
                              {busyConflicts(od.outsourcer_id).length > 0 && (
                                <div className="mt-1 text-[11px] font-semibold text-amber-300">
                                  ⚠ Занят в это время: {busyConflicts(od.outsourcer_id).join('; ')}
                                </div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                              {isOwner && <>
                              <div>
                                <span className="text-[10px] text-slate-400 block">Согласовано по оплате (₸):</span>
                                <NumInput
                                  value={od.agreed_amount}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    const updated = [...formData.outsourcers_data];
                                    updated[idx].agreed_amount = val;
                                    setFormData({ 
                                      ...formData, 
                                      outsourcers_data: updated,
                                      outsource_cost: updated.reduce((sum: number, it: any) => sum + it.agreed_amount, 0)
                                    });
                                  }}
                                  className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 font-bold text-bright"
                                />
                              </div>

                              <div>
                                <span className="text-[10px] text-slate-400 block">Оплачено пока что (₸):</span>
                                <NumInput
                                  value={od.paid_amount}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    const updated = [...formData.outsourcers_data];
                                    updated[idx].paid_amount = val;
                                    setFormData({ ...formData, outsourcers_data: updated });
                                  }}
                                  className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 font-bold text-emerald-400"
                                />
                              </div>

                              <div>
                                <span className="text-[10px] text-slate-400 block">Долг подрядчику:</span>
                                <span className={`font-bold inline-block pt-1 ${debt > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                                  {debt > 0 ? formatCurrency(debt) : '0 ₸'}
                                </span>
                              </div>
                              </>}

                              <button
                                type="button"
                                onClick={() => {
                                  const updated = formData.outsourcers_data.filter((_: any, i: number) => i !== idx);
                                  setFormData({ 
                                    ...formData, 
                                    outsourcers_data: updated,
                                    ...(isOwner ? { outsource_cost: updated.reduce((sum: number, it: any) => sum + (it.agreed_amount || 0), 0) } : {})
                                  });
                                }}
                                className="text-slate-500 hover:text-rose-400 p-1"
                                title="Удалить"
                              >
                                <X className="w-4 h-4 text-accent-fg" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {/* Затраты проекта: категории берутся из раздела «Расходы» (кроме маркетинга, аутсорса, офиса, интернета); только руководителю */}
                {Array.isArray(formData.project_expenses) && (
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-slate-400 font-semibold">Затраты по проекту:</label>
                      <span className="text-slate-400">
                        Итого: <strong className="text-bright">{formatCurrency(formData.project_expenses.reduce((a: number, x: any) => a + (Number(x.amount) || 0), 0))}</strong>
                      </span>
                    </div>
                    {formData.project_expenses.map((x: any, i: number) => (
                      <div key={i} className="grid grid-cols-12 gap-2 items-center">
                        <select
                          value={x.category}
                          onChange={(e) => {
                            const next = [...formData.project_expenses];
                            next[i] = { ...x, category: e.target.value };
                            setFormData({ ...formData, project_expenses: next });
                          }}
                          className="col-span-4 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-bright font-medium focus:border-accent"
                        >
                          {!projectExpenseCategories.some(c => c.name === x.category) && <option value={x.category}>{x.category}</option>}
                          {projectExpenseCategories.map(c => (
                            <option key={c.id} value={c.name}>{c.name}</option>
                          ))}
                        </select>
                        <NumInput
                          min={0}
                          value={x.amount}
                          placeholder="Сумма, ₸"
                          onChange={(e) => {
                            const next = [...formData.project_expenses];
                            next[i] = { ...x, amount: parseFloat(e.target.value) || 0 };
                            setFormData({ ...formData, project_expenses: next });
                          }}
                          className="col-span-3 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-bright font-bold focus:border-accent"
                        />
                        <input
                          type="text"
                          value={x.notes || ''}
                          placeholder="Комментарий (необязательно)"
                          onChange={(e) => {
                            const next = [...formData.project_expenses];
                            next[i] = { ...x, notes: e.target.value };
                            setFormData({ ...formData, project_expenses: next });
                          }}
                          className="col-span-4 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:border-accent"
                        />
                        <button
                          type="button"
                          title="Убрать затрату"
                          onClick={() => setFormData({ ...formData, project_expenses: formData.project_expenses.filter((_: any, j: number) => j !== i) })}
                          className="col-span-1 text-slate-500 hover:text-rose-400 text-lg leading-none"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      disabled={projectExpenseCategories.length === 0}
                      onClick={() =>
                        setFormData({
                          ...formData,
                          project_expenses: [...formData.project_expenses, { category: projectExpenseCategories[0]?.name || '', amount: 0, notes: '' }],
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-200 font-semibold"
                    >
                      + Добавить затрату
                    </button>
                    {projectExpenseCategories.length === 0 && (
                      <div className="text-slate-500 text-[11px]">Нет подходящих категорий: добавьте их в разделе «Расходы».</div>
                    )}
                    {formData.transfer_cost > 0 && (
                      <div className="text-slate-500 text-[11px]">
                        Ранее внесённый трансфер {formatCurrency(formData.transfer_cost)} тоже учитывается в затратах проекта.
                      </div>
                    )}
                  </div>
                )}

              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1 flex items-center justify-between">
                    <span>Статус проекта (Этап воронки) *</span>
                    <span className="text-[10px] text-accent-soft font-normal flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-accent-soft" /> В Заявках
                    </span>
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright font-medium focus:border-accent"
                  >
                    <option value="new">🔵 Новая заявка (воронка: Новые заявки)</option>
                    <option value="kp_sent">🟡 КП отправлено (воронка: КП отправлено)</option>
                    <option value="in_progress">🟣 В работе / производство (воронка: В работе)</option>
                    <option value="shooting">🟣 Съёмочный процесс (воронка: В работе)</option>
                    <option value="editing">🟣 Монтаж / постпродакшн (воронка: В работе)</option>
                    <option value="delivered">🔵 Сдано на согласование (воронка: Сдано на проверку)</option>
                    <option value="completed">🟢 Проект закрыт полностью (воронка: Проект закрыт)</option>
                  </select>
                  <div className="text-[10px] text-slate-400 mt-1 flex items-center gap-1">
                    <Info className="w-3 h-3 text-accent-soft" />
                    <span>Проект автоматически синхронизируется с воронкой Заявок в эту колонку</span>
                  </div>
                </div>

                <div className="flex items-end justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold shadow-lg shadow-accent/20 disabled:opacity-60 disabled:cursor-wait"
                  >
                    {saving ? 'Сохранение…' : formData.id ? 'Сохранить изменения' : 'Создать проект'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Modal FAST CHANGE CONTACT PERSON */}
      {isChangeContactModalOpen && selectedProject && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-bright">
                  Сменить ответственного по проекту
                </h3>
              </div>
              <button
                onClick={() => setIsChangeContactModalOpen(false)}
                className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5 text-accent-fg" />
              </button>
            </div>

            <p className="text-xs text-slate-400 mt-2 mb-4">
              Компания: <strong className="text-bright">{selectedProject.client_company || 'Частное лицо'}</strong>. Укажите нового ответственного менеджера / представителя клиента для этого проекта.
            </p>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newContactPersonName.trim() || contactSaving) return;
                const changes = {
                  client_name: newContactPersonName.trim(),
                  client_contact: newContactPersonPhone.trim()
                };
                setContactSaving(true);
                try {
                  const ok = await onSaveProject({ id: selectedProject.id, ...changes });
                  if (ok) {
                    setSelectedProject({ ...selectedProject, ...changes });
                    setIsChangeContactModalOpen(false);
                  }
                } finally {
                  setContactSaving(false);
                }
              }}
              className="space-y-4 text-xs"
            >
              {/* Select from existing customer contacts if linked */}
              {selectedProject.customer_id && (() => {
                const cust = customers.find(c => c.id === selectedProject.customer_id);
                if (cust && cust.contact_persons && cust.contact_persons.length > 0) {
                  return (
                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                      <label className="block text-slate-300 font-semibold mb-1">
                        Выбрать из контактов компании:
                      </label>
                      <select
                        onChange={(e) => {
                          const cpName = e.target.value;
                          const found = cust.contact_persons?.find(c => c.name === cpName);
                          if (found) {
                            setNewContactPersonName(found.name);
                            setNewContactPersonPhone(found.phone || '');
                          }
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-bright text-xs"
                      >
                        <option value="">-- Выбрать сохранённого коллегу --</option>
                        {cust.contact_persons.map((cp, idx) => (
                          <option key={idx} value={cp.name}>
                            {cp.name} {cp.role ? `(${cp.role})` : ''} {cp.phone ? `• ${cp.phone}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                }
                return null;
              })()}

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Имя нового ответственного *
                </label>
                <input
                  type="text"
                  required
                  value={newContactPersonName}
                  onChange={(e) => setNewContactPersonName(e.target.value)}
                  placeholder="Например: Алина (маркетолог)"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Контакты (телефон / мессенджер)
                </label>
                <input
                  type="text"
                  value={newContactPersonPhone}
                  onChange={(e) => setNewContactPersonPhone(e.target.value)}
                  placeholder="+7 707 555-44-33"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsChangeContactModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={contactSaving}
                  className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold shadow-lg shadow-accent/20 disabled:opacity-60 disabled:cursor-wait"
                >
                  {contactSaving ? 'Сохранение…' : 'Применить и сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
