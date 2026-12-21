import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  Phone, 
  Send, 
  Building, 
  Edit2, 
  Trash2, 
  X,
  ExternalLink,
  Film,
  DollarSign,
  Briefcase,
  Users,
  Eye,
  UserCheck,
  UserPlus,
  Sparkles,
  User,
  Instagram,
  MapPin,
  Compass
} from 'lucide-react';
import { Customer, Project, ContactPerson, LeadSource } from '../types';
import { RankBadge } from './CustomerRank';

import { RowMenu } from './RowMenu';
import { confirmDialog, alertDialog } from './Dialogs';
interface CustomersViewProps {
  customers: Customer[];
  onSaveCustomer: (data: any) => Promise<any>;
  onDeleteCustomer: (id: number) => Promise<void>;
  onOpenProjectById?: (projectId: number) => void;
  onReload?: () => void | Promise<void>;
  isOwner?: boolean;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  onSaveCustomer,
  onDeleteCustomer,
  onOpenProjectById,
  onReload,
  isOwner = false
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [leadSources, setLeadSources] = useState<LeadSource[]>([]);

  useEffect(() => {
    fetch('/api/lead-sources')
      .then(r => (r.ok ? r.json() : []))
      .then(data => {
        if (Array.isArray(data)) setLeadSources(data);
      })
      .catch(() => {});
  }, []);

  // Contact Persons management state inside customer modal
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactRole, setContactRole] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSaving, setContactSaving] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleAddContactPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || !contactName.trim() || contactSaving) return;
    setContactSaving(true);
    try {
      const res = await fetch(`/api/customers/${selectedCustomer.id}/contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName.trim(),
          role: contactRole.trim() || 'Представитель',
          phone: contactPhone.trim(),
          email: contactEmail.trim()
        })
      });
      if (res.ok) {
        const updatedContacts = await res.json();
        setSelectedCustomer({
          ...selectedCustomer,
          contact_persons: updatedContacts
        });
        setContactName('');
        setContactRole('');
        setContactPhone('');
        setContactEmail('');
        setIsAddContactOpen(false);
        // Эндпоинт сам сохраняет контакт; полный PUT старого снимка не нужен — только обновить список
        await onReload?.();
      } else {
        const err = await res.json().catch(() => ({}));
        alertDialog(typeof err.detail === 'string' ? err.detail : 'Ошибка при добавлении контактного лица');
      }
    } catch (err) {
      alertDialog('Ошибка при добавлении контактного лица');
    } finally {
      setContactSaving(false);
    }
  };

  const handleDeleteContactPerson = async (contactId: string) => {
    if (!selectedCustomer || !await confirmDialog('Удалить это контактное лицо?')) return;
    try {
      const res = await fetch(`/api/customers/${selectedCustomer.id}/contacts/${contactId}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        const updatedContacts = await res.json();
        setSelectedCustomer({
          ...selectedCustomer,
          contact_persons: updatedContacts
        });
        await onReload?.();
      } else {
        const err = await res.json().catch(() => ({}));
        alertDialog(typeof err.detail === 'string' ? err.detail : 'Не удалось удалить контакт');
      }
    } catch (err) {
      alertDialog('Ошибка при удалении контакта');
    }
  };

  const [formData, setFormData] = useState<any>({
    id: undefined,
    name: '',
    company: '',
    customer_type: 'legal',
    legal_form: 'ТОО',
    phone: '',
    email: '',
    city: '',
    source: '',
    address: '',
    bin_iin: '',
    bank_account: '',
    kbe: '17',
    bank_name: '',
    bik: '',
    signer_name: '',
    signer_position: 'Директор',
    default_contract: '',
    notes: ''
  });

  const openCreateModal = () => {
    setFormData({
      id: undefined,
      name: '',
      company: '',
      customer_type: 'legal',
      legal_form: 'ТОО',
      phone: '',
      email: '',
      city: '',
      source: leadSources.length > 0 ? leadSources[0].name : '',
      address: '',
      bin_iin: '',
      bank_account: '',
      kbe: '17',
      bank_name: '',
      bik: '',
      signer_name: '',
      signer_position: 'Директор',
      default_contract: '',
      notes: ''
    });
    setIsModalOpen(true);
  };

  const openEditModal = (c: Customer, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFormData({
      id: c.id,
      name: c.name,
      company: c.company || '',
      customer_type: c.customer_type || (c.company ? 'legal' : 'physical'),
      legal_form: c.legal_form || 'ТОО',
      phone: c.phone || '',
      email: c.email || '',
      city: c.city || '',
      source: c.source || 'Instagram',
      address: c.address || '',
      bin_iin: c.bin_iin || '',
      bank_account: c.bank_account || '',
      kbe: c.kbe || '17',
      bank_name: c.bank_name || '',
      bik: c.bik || '',
      signer_name: c.signer_name || '',
      signer_position: c.signer_position || 'Директор',
      default_contract: c.default_contract || '',
      notes: c.notes || ''
    });
    setIsModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const saved = await onSaveCustomer(formData);
      if (saved) {
        setIsModalOpen(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('ru-RU').format(Math.round(val || 0)) + ' ₸';
  };

  const filteredCustomers = customers.filter(c => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.company && c.company.toLowerCase().includes(q)) ||
      (c.bin_iin && c.bin_iin.toLowerCase().includes(q)) ||
      (c.city && c.city.toLowerCase().includes(q)) ||
      (c.source && c.source.toLowerCase().includes(q)) ||
      (c.phone && c.phone.toLowerCase().includes(q)) ||
      (c.notes && c.notes.toLowerCase().includes(q))
    );
  });

  const totalClientsRevenue = customers.reduce((sum, c) => sum + (c.total_spent || 0), 0);
  const totalClientsDebt = customers.reduce((sum, c) => sum + (c.debt_amount || 0), 0);
  const repeatingClientsCount = customers.filter(c => c.projects_count > 1).length;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h1 className="text-[30px] font-semibold text-bright tracking-tight leading-tight">
            База заказчиков
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
            Единый реестр постоянных клиентов, история обращений и общий LTV
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold text-xs shadow-lg shadow-accent/20 transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>Добавить заказчика</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-slate-900/80 p-4 rounded-2xl border border-slate-800 shadow-xl flex items-center justify-between gap-4">
        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Поиск по имени, компании, номеру, БИН / ИИН..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2 text-xs text-bright placeholder-slate-500 focus:outline-none focus:border-accent"
          />
        </div>
        <div className="text-xs text-slate-400">
          Найдено: <strong className="text-bright">{filteredCustomers.length}</strong>
        </div>
      </div>

      {/* Customers Table */}
      <div className="bg-slate-900/80 rounded-2xl border border-slate-800 shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="uppercase bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-3 px-4">Заказчик</th>
                <th className="py-3 px-4">Компания / Бренд</th>
                <th className="py-3 px-4">Контакты</th>
                <th className="py-3 px-4 whitespace-nowrap">Проектов</th>
                <th className="py-3 px-4 whitespace-nowrap">Всего принёс (LTV)</th>
                <th className="py-3 px-4 whitespace-nowrap">Текущий долг</th>
                <th className="py-3 px-4 text-right">Действия</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    Заказчиков не найдено
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => {
                  const hasDebt = c.debt_amount > 0;

                  return (
                    <tr 
                      key={c.id} 
                      onClick={() => setSelectedCustomer(c)}
                      className="hover:bg-slate-800/40 cursor-pointer transition-colors group"
                    >
                      <td className="py-3.5 px-4 font-bold text-bright group-hover:text-accent-soft transition-colors">
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 empty:hidden"><RankBadge count={c.projects_count} /></span>
                          <div>
                            <span>{c.name}</span>
                            {c.contact_persons && c.contact_persons.length > 0 && (
                              <div className="text-[10px] text-slate-400 font-normal flex items-center gap-1 mt-0.5">
                                <Users className="w-3 h-3 text-slate-500" />
                                <span>{c.contact_persons.length} конт. {c.contact_persons.length === 1 ? 'лицо' : 'лиц'}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-slate-300 font-medium">
                        {c.customer_type === 'physical' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-800/80 text-slate-300 border border-slate-700/60 text-[11px] font-normal">
                            <span>Физлицо</span>
                          </span>
                        ) : c.company ? (
                          <div className="flex items-center gap-1.5">
                            <Building className="w-3.5 h-3.5 text-slate-500" />
                            <span>{c.legal_form ? `${c.legal_form} ` : ''}{c.company}</span>
                          </div>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                        {(c.city || c.source) && (
                          <div className="flex items-center gap-1 text-[10px] text-slate-400 font-normal mt-1">
                            {c.city && (
                              <span className="flex items-center gap-0.5 text-slate-300">
                                <MapPin className="w-3 h-3 text-accent-soft" />
                                {c.city}
                              </span>
                            )}
                            {c.city && c.source && <span className="text-slate-600">•</span>}
                            {c.source && (
                              <span className="text-amber-400/90 font-medium">
                                {c.source}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-slate-400">
                        {c.phone && (
                          <div className="flex items-center gap-1 text-slate-300">
                            <Phone className="w-3 h-3 text-slate-500" />
                            <span>{c.phone}</span>
                          </div>
                        )}
                        {c.email && (
                          <div className="text-[10px] text-slate-400 truncate max-w-[170px] mt-0.5">
                            {c.email}
                          </div>
                        )}
                        {!c.phone && !c.email && (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 font-bold border border-slate-700 whitespace-nowrap">
                          {c.projects_count}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 font-black text-slate-100 whitespace-nowrap">
                        {formatCurrency(c.total_spent)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className={`font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                          hasDebt 
                            ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30' 
                            : 'text-slate-500'
                        }`}>
                          {hasDebt ? formatCurrency(c.debt_amount) : 'Оплачено'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end">
                          <RowMenu
                            items={[
                              { label: 'Редактировать', icon: <Edit2 className="w-4 h-4" />, onClick: (e) => openEditModal(c, e) },
                              ...(isOwner ? [{ label: 'Удалить', icon: <Trash2 className="w-4 h-4" />, danger: true, onClick: async () => { if (await confirmDialog(`Удалить заказчика "${c.name}"?`)) onDeleteCustomer(c.id); } }] : []),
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

      {/* 1. Detail Modal: Customer History & Profile */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl p-6">
            <div className="flex items-start justify-between pb-4 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-2xl font-bold text-bright tracking-tight">
                    {selectedCustomer.name}
                  </h2>
                  {selectedCustomer.customer_type === 'physical' ? (
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1 font-medium">
                      <User className="w-3 h-3 text-accent-soft" />
                      <span>Физлицо (частный клиент)</span>
                    </span>
                  ) : selectedCustomer.legal_form ? (
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-accent/20 text-accent-pale border border-accent/30 font-bold">
                      {selectedCustomer.legal_form}
                    </span>
                  ) : null}
                </div>
                {selectedCustomer.company && selectedCustomer.customer_type !== 'physical' && (
                  <div className="text-sm text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <Building className="w-4 h-4 text-slate-500" />
                    <span>{selectedCustomer.company}</span>
                  </div>
                )}
              </div>
              <div className="flex items-start gap-3">
                <RankBadge count={selectedCustomer.projects_count} variant="pill" />
                <button
                  onClick={() => setSelectedCustomer(null)}
                  className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"
                >
                  <X className="w-6 h-6 text-accent-fg" />
                </button>
              </div>
            </div>

            {/* Profile Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs">
                <div className="text-slate-500 mb-1">Контакты:</div>
                <div className="text-bright font-semibold">{selectedCustomer.phone || '—'}</div>
                {selectedCustomer.email && (
                  <div className="text-slate-400 mt-0.5">{selectedCustomer.email}</div>
                )}
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs">
                <div className="text-slate-500 mb-1">Общая выручка от клиента (LTV):</div>
                <div className="text-lg font-bold text-emerald-400">{formatCurrency(selectedCustomer.total_spent)}</div>
                <div className="text-slate-400 mt-0.5">Всего проектов: {selectedCustomer.projects_count}</div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs">
                <div className="text-slate-500 mb-1">Текущий долг клиента:</div>
                <div className="text-lg font-bold text-amber-400">{formatCurrency(selectedCustomer.debt_amount)}</div>
                <div className="text-slate-400 mt-0.5">{selectedCustomer.debt_amount > 0 ? 'Есть неоплаченные счета' : 'Все счета оплачены'}</div>
              </div>
            </div>

            {/* Requisites Card: Physical vs Legal */}
            {selectedCustomer.customer_type === 'physical' ? (
              <div className="mt-4 p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-300 block text-xs uppercase tracking-wider flex items-center gap-1.5">
                    Данные частного заказчика (физлицо):
                  </span>
                  <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-pale font-bold border border-accent/30 text-[10px]">
                    Физическое лицо
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Телефон / WhatsApp:</div>
                    <div className="font-bold text-bright text-xs">{selectedCustomer.phone || '—'}</div>
                  </div>

                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">E-mail (для облака):</div>
                    <div className="font-medium text-slate-200 text-xs truncate">{selectedCustomer.email || '—'}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Город заказчика:</div>
                    <div className="font-semibold text-accent-soft text-xs flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{selectedCustomer.city || 'Не указан'}</span>
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Откуда заявка была (источник):</div>
                    <div className="font-semibold text-amber-400 text-xs flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5" />
                      <span>{selectedCustomer.source || 'Не указан'}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-4 p-4 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-300 block text-xs uppercase tracking-wider">
                    Реквизиты компании для договоров, счетов и АВР:
                  </span>
                  {selectedCustomer.legal_form && (
                    <span className="px-2 py-0.5 rounded bg-accent/20 text-accent-pale font-bold border border-accent/30 text-[10px]">
                      {selectedCustomer.legal_form}
                    </span>
                  )}
                </div>

                {/* Город и Источник юрлица */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Город / локация компании:</div>
                    <div className="font-semibold text-accent-soft text-xs flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>{selectedCustomer.city || 'Не указан'}</span>
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Откуда заявка (источник):</div>
                    <div className="font-semibold text-amber-400 text-xs flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5" />
                      <span>{selectedCustomer.source || 'Не указан'}</span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">БИН / ИИН:</div>
                    <div className="font-mono font-bold text-bright text-xs">{selectedCustomer.bin_iin || '—'}</div>
                  </div>

                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">ИИК (IBAN / РС):</div>
                    <div className="font-mono font-bold text-accent-soft text-xs truncate" title={selectedCustomer.bank_account}>
                      {selectedCustomer.bank_account || '—'}
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Кбе:</div>
                    <div className="font-mono font-bold text-amber-400 text-xs">{selectedCustomer.kbe || '17'}</div>
                  </div>

                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">БИК банка:</div>
                    <div className="font-mono font-bold text-emerald-400 text-xs">{selectedCustomer.bik || '—'}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Банк компании:</div>
                    <div className="font-medium text-slate-200 text-xs truncate" title={selectedCustomer.bank_name}>
                      {selectedCustomer.bank_name || '—'}
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Руководитель (подписант АВР):</div>
                    <div className="font-semibold text-bright text-xs">
                      {selectedCustomer.signer_name ? `${selectedCustomer.signer_position || 'Директор'}: ${selectedCustomer.signer_name}` : '—'}
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                    <div className="text-slate-500 text-[11px] mb-0.5">Договор по умолчанию:</div>
                    <div className="font-mono font-semibold text-purple-300 text-xs">
                      {selectedCustomer.default_contract || 'Без договора'}
                    </div>
                  </div>
                </div>

                {selectedCustomer.address && (
                  <div className="text-slate-400 text-[11px] pt-1">
                    <strong className="text-slate-500 font-medium">Юр. адрес: </strong>
                    {selectedCustomer.address}
                  </div>
                )}
              </div>
            )}

            {/* Notes */}
            {selectedCustomer.notes && (
              <div className="mt-4 p-3.5 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-300">
                <span className="font-bold text-slate-400 block mb-1">Заметки о заказчике:</span>
                <p className="italic">{selectedCustomer.notes}</p>
              </div>
            )}

            {/* Contact Persons of Company (only for legal entities or if defined) */}
            {(selectedCustomer.customer_type !== 'physical' || (selectedCustomer.contact_persons && selectedCustomer.contact_persons.length > 0)) && (
              <div className="mt-5 p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-bright text-xs uppercase tracking-wider">
                      Ответственные и контактные лица компании ({selectedCustomer.contact_persons?.length || 0})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddContactOpen(!isAddContactOpen)}
                    className="px-2.5 py-1 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent-pale border border-accent/30 text-[11px] font-bold flex items-center gap-1 transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>+ Добавить ответственного</span>
                  </button>
                </div>

                {isAddContactOpen && (
                  <form onSubmit={handleAddContactPerson} className="p-3 bg-slate-900 rounded-xl border border-slate-700/80 space-y-2.5 text-xs">
                    <div className="font-semibold text-slate-300 text-[11px]">Новый представитель компании:</div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        required
                        placeholder="Имя / ФИО *"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-bright"
                      />
                      <input
                        type="text"
                        placeholder="Должность (маркетолог, продюсер)"
                        value={contactRole}
                        onChange={(e) => setContactRole(e.target.value)}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-bright"
                      />
                      <input
                        type="text"
                        placeholder="Телефон / TG"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-bright"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={contactSaving}
                          className="w-full px-3 py-1.5 bg-accent hover:bg-accent-hover text-white font-bold rounded-lg disabled:opacity-60 disabled:cursor-wait"
                        >
                          {contactSaving ? 'Сохранение…' : 'Сохранить'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsAddContactOpen(false)}
                          className="px-2 py-1.5 bg-slate-800 text-slate-300 rounded-lg"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {selectedCustomer.contact_persons && selectedCustomer.contact_persons.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 pt-1">
                    {selectedCustomer.contact_persons.map((cp, idx) => (
                      <div key={idx} className="p-3 bg-slate-900 rounded-xl border border-slate-800 flex items-start justify-between gap-2">
                        <div>
                          <div className="font-bold text-bright text-xs flex items-center gap-1.5">
                            <span>{cp.name}</span>
                            {cp.is_primary && (
                              <span className="text-[9px] px-1.5 py-0.2 rounded bg-accent/20 text-accent-pale border border-accent/30">
                                Основной
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{cp.role || 'Представитель'}</div>
                          {cp.phone && <div className="text-[11px] text-accent-soft mt-1">{cp.phone}</div>}
                          {cp.email && <div className="text-[10px] text-slate-500">{cp.email}</div>}
                        </div>
                        {cp.id && isOwner && (
                          <button
                            type="button"
                            onClick={() => handleDeleteContactPerson(cp.id!)}
                            className="text-slate-500 hover:text-rose-400 p-1"
                            title="Удалить"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-500 italic py-1">
                    Отдельные ответственные лица пока не зафиксированы. Используется основной контакт: {selectedCustomer.name} ({selectedCustomer.phone || 'без тел.'})
                  </div>
                )}
              </div>
            )}

            {/* Projects History Table */}
            <div className="mt-6">
              <h3 className="text-sm font-bold text-bright uppercase tracking-wider mb-3 flex items-center gap-2">
                История проектов этого заказчика ({selectedCustomer.projects.length})
              </h3>

              {selectedCustomer.projects.length === 0 ? (
                <div className="text-xs text-slate-500 italic py-4">
                  Проектов пока нет
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="uppercase bg-slate-950 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3">Код</th>
                        <th className="py-2.5 px-3">Описание работ</th>
                        <th className="py-2.5 px-3">Дата</th>
                        <th className="py-2.5 px-3">Сумма</th>
                        <th className="py-2.5 px-3">Оплачено</th>
                        <th className="py-2.5 px-3">Долг</th>
                        <th className="py-2.5 px-3">Статус</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {selectedCustomer.projects.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-mono font-bold text-accent-soft">
                            {p.project_number || `#${p.id}`}
                          </td>
                          <td className="py-2.5 px-3 max-w-xs truncate text-slate-200">
                            {p.description || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                            {p.work_date || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-bright">
                            {formatCurrency(p.total_price)}
                          </td>
                          <td className="py-2.5 px-3 text-emerald-400 font-semibold">
                            {formatCurrency(p.total_paid)}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-amber-400">
                            {p.debt_amount > 0 ? formatCurrency(p.debt_amount) : '0 ₸'}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 font-semibold">
                              {p.status === 'completed' ? 'Закрыт' : p.status === 'delivered' ? 'Сдан' : 'В работе'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="pt-5 border-t border-slate-800 flex items-center justify-end gap-2 mt-6">
              <button
                onClick={() => {
                  const c = selectedCustomer;
                  setSelectedCustomer(null);
                  openEditModal(c);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-bright font-semibold text-xs"
              >
                Редактировать контакты
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Add / Edit Customer Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl p-6 sm:p-7">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h2 className="text-xl font-bold text-bright">
                {formData.id ? 'Редактировать заказчика' : 'Новый заказчик в базу'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5 text-accent-fg" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4 mt-4 text-xs">
              {/* Type Switcher: Юрлицо vs Физлицо */}
              <div className="flex items-center gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, customer_type: 'legal' })}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    formData.customer_type !== 'physical'
                      ? 'bg-accent text-white shadow-lg shadow-accent/20'
                      : 'text-slate-400 hover:text-bright hover:bg-slate-800'
                  }`}
                >
                  <Building className="w-4 h-4" />
                  <span>Юридическое лицо / ИП</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, customer_type: 'physical', legal_form: '', company: '' })}
                  className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    formData.customer_type === 'physical'
                      ? 'bg-accent text-white shadow-lg shadow-accent/20'
                      : 'text-slate-400 hover:text-bright hover:bg-slate-800'
                  }`}
                >
                  <User className="w-4 h-4" />
                  <span>Физическое лицо (частный заказчик)</span>
                </button>
              </div>

              {/* A. ФОРМА ДЛЯ ФИЗИЧЕСКОГО ЛИЦА */}
              {formData.customer_type === 'physical' ? (
                <div className="space-y-3.5 pt-1">
                  <div className="p-3 bg-accent/10 border border-accent/25 rounded-xl text-[11px] text-accent-pale flex items-center gap-2">
                    <User className="w-4 h-4 text-accent-soft shrink-0" />
                    <span>Карточка частного заказчика: только необходимые контактные данные и город.</span>
                  </div>

                  {/* 1. ФИО и Телефон */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Имя / ФИО заказчика *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="Например: Айгерим Серикова"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        Номер телефона / WhatsApp *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.phone || ''}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="+7 707 111-22-33"
                      />
                    </div>
                  </div>

                  {/* 2. E-mail и Город */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        E-mail <span className="text-[10px] text-slate-500 font-normal">(для отправки ссылки на облако)</span>
                      </label>
                      <input
                        type="email"
                        value={formData.email || ''}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="client@example.com"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-300 font-semibold mb-1 flex items-center gap-1.5">
                        <span>Город заказчика</span>
                      </label>
                      <input
                        type="text"
                        value={formData.city || ''}
                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="Город"
                      />
                    </div>
                  </div>

                  {/* 3. Откуда заявка (источник) */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1 flex items-center gap-1.5">
                      <span>Откуда заявка (источник)</span>
                    </label>
                    <select
                      value={formData.source || ''}
                      onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent cursor-pointer"
                    >
                      <option value="">— Выберите источник —</option>
                      {leadSources.map((s) => (
                        <option key={s.id} value={s.name}>{s.name}</option>
                      ))}
                      {formData.source && !leadSources.some(s => s.name === formData.source) && (
                        <option value={formData.source}>{formData.source}</option>
                      )}
                    </select>
                  </div>

                  {/* 4. Заметки */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Заметки о клиенте <span className="text-[10px] text-slate-500 font-normal">(пожелания, детали съемки)</span>
                    </label>
                    <textarea
                      rows={2}
                      value={formData.notes || ''}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                      placeholder="Пожелания по съемке, даты, важные моменты..."
                    />
                  </div>
                </div>
              ) : (
                /* B. ФОРМА ДЛЯ ЮРИДИЧЕСКОГО ЛИЦА / ИП (ПО ИСУТИ / ЭСФ) */
                <div className="space-y-4 pt-1">
                  {/* 1. Форма и Наименование */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-1">
                      <label className="block text-slate-400 font-semibold mb-1">
                        Форма <span className="text-[10px] text-slate-500 font-normal">— необязательно</span>
                      </label>
                      <select
                        value={formData.legal_form || ''}
                        onChange={(e) => setFormData({ ...formData, legal_form: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent cursor-pointer"
                      >
                        <option value="">— без формы —</option>
                        <option value="ТОО">ТОО</option>
                        <option value="ИП">ИП</option>
                        <option value="АО">АО</option>
                        <option value="ОО">ОО</option>
                        <option value="Филиал">Филиал</option>
                        <option value="Представительство">Представительство</option>
                      </select>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-slate-400 font-semibold mb-1">
                        Наименование <span className="text-[10px] text-slate-500 font-normal">— без кавычек; если формы нет, напишите полное название *</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value, company: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="Например: Вектор Плюс или Алма-Ата Логистик"
                      />
                    </div>
                  </div>

                  {/* Город и Откуда заявка компании */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1 flex items-center gap-1.5">
                        <span>Город компании / локация</span>
                      </label>
                      <input
                        type="text"
                        value={formData.city || ''}
                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="Город"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 font-semibold mb-1 flex items-center gap-1.5">
                        <span>Откуда заявка (источник)</span>
                      </label>
                      <select
                        value={formData.source || ''}
                        onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent cursor-pointer"
                      >
                        <option value="">— Выберите источник —</option>
                        {leadSources.map((s) => (
                          <option key={s.id} value={s.name}>{s.name}</option>
                        ))}
                        {formData.source && !leadSources.some(s => s.name === formData.source) && (
                          <option value={formData.source}>{formData.source}</option>
                        )}
                      </select>
                    </div>
                  </div>

                  {/* 2. БИН/ИИН, ИИК (IBAN), Кбе */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-4">
                      <label className="block text-slate-400 font-semibold mb-1">
                        БИН / ИИН
                      </label>
                      <input
                        type="text"
                        maxLength={12}
                        value={formData.bin_iin || ''}
                        onChange={(e) => setFormData({ ...formData, bin_iin: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright font-mono focus:outline-none focus:border-accent"
                        placeholder="12 цифр"
                      />
                    </div>

                    <div className="sm:col-span-6">
                      <label className="block text-slate-400 font-semibold mb-1">
                        ИИК (IBAN)
                      </label>
                      <input
                        type="text"
                        value={formData.bank_account || ''}
                        onChange={(e) => setFormData({ ...formData, bank_account: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright font-mono focus:outline-none focus:border-accent"
                        placeholder="Номер счёта"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-slate-400 font-semibold mb-1">
                        Кбе
                      </label>
                      <input
                        type="text"
                        maxLength={5}
                        value={formData.kbe || ''}
                        onChange={(e) => setFormData({ ...formData, kbe: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright font-mono focus:outline-none focus:border-accent"
                        placeholder="17"
                      />
                    </div>
                  </div>

                  {/* 3. Банк и БИК */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-8">
                      <label className="block text-slate-400 font-semibold mb-1">
                        Банк
                      </label>
                      <input
                        type="text"
                        value={formData.bank_name || ''}
                        onChange={(e) => setFormData({ ...formData, bank_name: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="Например: АО «Банк Пример»"
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-slate-400 font-semibold mb-1">
                        БИК
                      </label>
                      <input
                        type="text"
                        value={formData.bik || ''}
                        onChange={(e) => setFormData({ ...formData, bik: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright font-mono focus:outline-none focus:border-accent uppercase"
                        placeholder="EXMPKZKX"
                      />
                    </div>
                  </div>

                  {/* 4. Адрес */}
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Адрес
                    </label>
                    <input
                      type="text"
                      value={formData.address || ''}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                      placeholder="г. Астана, ул. Достык, д. 18, офис 402"
                    />
                  </div>

                  {/* 5. Телефон, E-mail, Руководитель (для АВР «Принял») */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">
                        Телефон
                      </label>
                      <input
                        type="text"
                        value={formData.phone || ''}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="+7 707 ..."
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">
                        E-mail
                      </label>
                      <input
                        type="email"
                        value={formData.email || ''}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="client@example.com"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">
                        Руководитель <span className="text-[10px] text-slate-500 font-normal">(для АВР «Принял»)</span>
                      </label>
                      <input
                        type="text"
                        value={formData.signer_name || ''}
                        onChange={(e) => setFormData({ ...formData, signer_name: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="Иванов И. И."
                      />
                    </div>
                  </div>

                  {/* 6. Должность руководителя и Договор по умолчанию */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">
                        Должность руководителя
                      </label>
                      <input
                        type="text"
                        value={formData.signer_position || ''}
                        onChange={(e) => setFormData({ ...formData, signer_position: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                        placeholder="Директор"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">
                        Договор по умолчанию <span className="text-[10px] text-slate-500 font-normal">(пусто — без договора)</span>
                      </label>
                      <input
                        type="text"
                        value={formData.default_contract || ''}
                        onChange={(e) => setFormData({ ...formData, default_contract: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent font-mono text-xs"
                        placeholder="№ 12 от 01.02.2026"
                      />
                    </div>
                  </div>

                  {/* 7. Заметка */}
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Заметка
                    </label>
                    <textarea
                      rows={2}
                      value={formData.notes || ''}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                      placeholder="Особенности, договоренности, специфика заказчика..."
                    />
                  </div>
                </div>
              )}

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
                  {saving ? 'Сохранение…' : 'Сохранить'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
