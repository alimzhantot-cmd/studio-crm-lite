import { RejectModal, REJECT_REASONS } from './RejectModal';
import React, { useState, useEffect } from 'react';
import { DateInput } from './DateInput';
import { 
  Plus, 
  Search, 
  Phone, 
  Building, 
  ArrowLeft, 
  CheckCircle2, 
  XCircle, 
  FileText, 
  Send, 
  Edit2, 
  Trash2, 
  X, 
  FileCheck2, 
  ExternalLink, 
  Link as LinkIcon, 
  Calendar as CalendarIcon,
  Globe,
  Eye,
  Copy,
  Check,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { Lead, LeadSource, Customer } from '../types';

import { NumInput } from './NumInput';
import { confirmDialog, alertDialog } from './Dialogs';
import { safeHref } from '../safeUrl';
interface ResultLinkItem {
  label: string;
  url: string;
}

const parseResultLinks = (raw?: string): ResultLinkItem[] => {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item: any) => item && typeof item.url === 'string' && item.url.trim())
          .map((item: any) => ({
            label: String(item.label || '').trim(),
            url: String(item.url).trim(),
          }));
      }
    } catch {
      // fallback to plain text
    }
  }
  return trimmed
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(url => ({ label: '', url }));
};

const serializeResultLinks = (items: ResultLinkItem[]): string => {
  const clean = items
    .map(i => ({ label: i.label.trim(), url: i.url.trim() }))
    .filter(i => i.url);
  if (clean.length === 0) return '';
  if (clean.length === 1 && !clean[0].label) return clean[0].url;
  return JSON.stringify(clean);
};

interface ParsedLeadMeta {
  cleanDescription: string;
  shootSubject: string;
  formName: string;
  pageUrl: string;
  shortPageUrl: string;
  utm: string;
  referer: string;
}

const shortenUrl = (rawUrl: string): string => {
  try {
    const u = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    const host = u.hostname.replace(/^www\./, '');
    const path = u.pathname && u.pathname !== '/' ? u.pathname.replace(/\/$/, '') : '';
    return `${host}${path}`;
  } catch {
    return rawUrl.replace(/^https?:\/\/(www\.)?/, '').split('?')[0].replace(/\/$/, '');
  }
};

const parseLeadMeta = (description?: string): ParsedLeadMeta => {
  const result: ParsedLeadMeta = {
    cleanDescription: '',
    shootSubject: '',
    formName: '',
    pageUrl: '',
    shortPageUrl: '',
    utm: '',
    referer: '',
  };
  if (!description) return result;

  const keptLines: string[] = [];
  for (const rawLine of description.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const lower = line.toLowerCase();

    if (lower.startsWith('форма:')) {
      result.formName = line.slice(line.indexOf(':') + 1).trim();
    } else if (lower.startsWith('страница:')) {
      const url = line.slice(line.indexOf(':') + 1).trim();
      result.pageUrl = url;
      result.shortPageUrl = shortenUrl(url);
    } else if (lower.startsWith('utm:')) {
      result.utm = line.slice(line.indexOf(':') + 1).trim();
    } else if (lower.startsWith('пришёл с:') || lower.startsWith('пришел с:')) {
      result.referer = line.slice(line.indexOf(':') + 1).trim();
    } else if (lower.startsWith('услуга:')) {
      // Уже отображается в отдельной ячейке "Тип услуги"
      continue;
    } else {
      if (lower.startsWith('что снимаем:')) {
        result.shootSubject = line.slice(line.indexOf(':') + 1).trim();
      }
      keptLines.push(rawLine);
    }
  }

  result.cleanDescription = keptLines.join('\n').trim();
  return result;
};

interface LeadsViewProps {
  leads: Lead[];
  customers?: Customer[];
  onSaveCustomer?: (data: any) => Promise<any>;
  onSaveLead: (leadData: any) => Promise<boolean>;
  onConvertToProject: (id: number, options?: { total_price?: number }) => Promise<boolean>;
  onMergeLeads?: (targetId: number, sourceId: number) => Promise<void>;
  leadPeriod: string;
  setLeadPeriod: (p: string) => void;
  leadDateFrom: string;
  setLeadDateFrom: (d: string) => void;
  leadDateTo: string;
  setLeadDateTo: (d: string) => void;
  openLeadId?: number | null; // открыть карточку этой заявки
  onLeadOpened?: (found: boolean) => void;
  onReload?: () => void;
}

export const LeadsView: React.FC<LeadsViewProps> = ({
  leads,
  customers = [],
  onSaveCustomer,
  onSaveLead,
  onConvertToProject,
  onMergeLeads,
  leadPeriod,
  setLeadPeriod,
  leadDateFrom,
  setLeadDateFrom,
  leadDateTo,
  setLeadDateTo,
  openLeadId,
  onLeadOpened
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [mobileCol, setMobileCol] = useState<string>('new');
  const [rejectTarget, setRejectTarget] = useState<Lead | null>(null);
  const [viewMode, setViewMode] = useState<'board' | 'completed' | 'rejected'>('board');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [leadHistory, setLeadHistory] = useState<Lead[]>([]);
  const [isMergeOpen, setIsMergeOpen] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const [mergeBusy, setMergeBusy] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Dynamic Lead Sources & Page URL toggle
  const [sources, setSources] = useState<LeadSource[]>([]);
  const [showFullPageUrl, setShowFullPageUrl] = useState(false);
  const [isPageUrlCopied, setIsPageUrlCopied] = useState(false);

  // Drag-and-Drop state
  const [draggedLeadId, setDraggedLeadId] = useState<number | null>(null);
  const [dragOverCol, setDragOverCol] = useState<Lead['status'] | null>(null);

  // Stage action modals: 1) Обсудили / КП, 2) Перевести в работу, 3) Сдать на проверку (ссылки)
  const [kpModalLead, setKpModalLead] = useState<Lead | null>(null);
  const [kpTargetStatus, setKpTargetStatus] = useState<Lead['status'] | null>(null);
  const [kpPrice, setKpPrice] = useState<number>(0);
  const [kpText, setKpText] = useState<string>('');
  const [kpDocName, setKpDocName] = useState<string>('');
  const [kpFileUrl, setKpFileUrl] = useState<string>('');

  const [contractModalLead, setContractModalLead] = useState<Lead | null>(null);
  const [contractPrice, setContractPrice] = useState<number>(0);

  const [reviewModalLead, setReviewModalLead] = useState<Lead | null>(null);
  const [reviewTargetStatus, setReviewTargetStatus] = useState<Lead['status'] | null>(null);
  const [reviewLinks, setReviewLinks] = useState<ResultLinkItem[]>([{ label: '', url: '' }]);

  // Защита от двойного нажатия на кнопках сохранения
  const [saving, setSaving] = useState(false);
  const savingRef = React.useRef(false);
  const guard = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (savingRef.current) return undefined;
    savingRef.current = true;
    setSaving(true);
    try {
      return await fn();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const openKpModal = (lead: Lead, forceStatus?: Lead['status']) => {
    setKpModalLead(lead);
    setKpTargetStatus(forceStatus || (lead.status === 'new' ? 'kp_sent' : lead.status));
    setKpPrice(lead.estimated_budget || 0);
    setKpText(lead.kp_text || '');
    setKpDocName(lead.kp_document_name || '');
    setKpFileUrl(lead.kp_file_url || '');
  };

  const handleSaveKpModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kpModalLead) return;
    const nextStatus = kpTargetStatus || (kpModalLead.status === 'new' ? 'kp_sent' : kpModalLead.status);
    // Только меняемые поля: сервер применяет присланное, остальное не трогает
    const changes = {
      status: nextStatus,
      estimated_budget: Number(kpPrice) || 0,
      kp_text: kpText.trim() || null,
      kp_document_name: kpDocName.trim() || null,
      kp_file_url: kpFileUrl.trim() || null,
    };
    const ok = await guard(() => onSaveLead({ id: kpModalLead.id, ...changes }));
    if (!ok) return;
    if (selectedLead && selectedLead.id === kpModalLead.id) {
      setSelectedLead({ ...selectedLead, ...changes } as Lead);
    }
    setKpModalLead(null);
    setKpTargetStatus(null);
  };

  const openContractModal = (lead: Lead) => {
    setContractModalLead(lead);
    setContractPrice(lead.estimated_budget || 0);
  };

  const handleConfirmContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractModalLead) return;
    const id = contractModalLead.id;
    const ok = await guard(() => onConvertToProject(id, {
      total_price: Number(contractPrice) || 0,
    }));
    if (!ok) return;
    setContractModalLead(null);
    setIsDetailModalOpen(false);
  };

  const openReviewModal = (lead: Lead, forceStatus?: Lead['status']) => {
    setReviewModalLead(lead);
    setReviewTargetStatus(forceStatus || (lead.status === 'in_progress' ? 'review' : lead.status));
    const existing = parseResultLinks(lead.result_link);
    setReviewLinks(existing.length > 0 ? existing : [{ label: '', url: '' }]);
  };

  const handleSaveReviewModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModalLead) return;
    const serialized = serializeResultLinks(reviewLinks);
    if (!serialized) {
      alertDialog('Добавьте хотя бы одну ссылку на выполненную работу');
      return;
    }
    const nextStatus = reviewTargetStatus || (reviewModalLead.status === 'in_progress' ? 'review' : reviewModalLead.status);
    const changes = {
      status: nextStatus,
      result_link: serialized,
    };
    const ok = await guard(() => onSaveLead({ id: reviewModalLead.id, ...changes }));
    if (!ok) return;
    if (selectedLead && selectedLead.id === reviewModalLead.id) {
      setSelectedLead({ ...selectedLead, ...changes } as Lead);
    }
    setReviewModalLead(null);
    setReviewTargetStatus(null);
  };

  const handleDropToColumn = async (targetStatus: Lead['status']) => {
    setDragOverCol(null);
    if (draggedLeadId === null) return;
    const lead = leads.find(l => l.id === draggedLeadId);
    setDraggedLeadId(null);
    if (!lead || lead.status === targetStatus) return;
    // Если перетаскивают карточку из review в ту же объединённую колонку in_progress — просто возвращаем в in_progress
    if (targetStatus === 'in_progress' && lead.status === 'review') {
      await moveLeadStatus(lead, 'in_progress');
      return;
    }

    if (targetStatus === 'kp_sent') {
      openKpModal(lead, 'kp_sent');
    } else if (targetStatus === 'in_progress') {
      openContractModal(lead);
    } else if (targetStatus === 'review') {
      openReviewModal(lead, 'review');
    } else if (targetStatus === 'rejected') {
      setRejectTarget(lead);
    } else if (targetStatus === 'completed' && parseResultLinks(lead.result_link).length === 0) {
      openReviewModal(lead, 'completed');
    } else {
      await moveLeadStatus(lead, targetStatus);
    }
  };

  const loadSources = async () => {
    try {
      const res = await fetch('/api/lead-sources');
      if (res.ok) {
        const data = await res.json();
        setSources(data);
      }
    } catch (err) {
      console.error('Failed to load lead sources:', err);
    }
  };

  useEffect(() => {
    loadSources();
  }, []);

  const [formData, setFormData] = useState<any>({
    id: undefined,
    client_name: '',
    phone: '',
    company: '',
    description: '',
    service_type: 'фото и видео',
    status: 'new',
    source: 'WhatsApp',
    client_website: '',
    estimated_budget: 200000,
    rejection_reason: '',
    notes: '',
    kp_document_name: '',
    result_link: ''
  });

  // 4 колонки на канбане: «В работе» и «Сдано на проверку» раздельно; «Закрыто» и «Отказы» вынесены в отдельные вкладки
  const boardColumns: {
    id: Lead['status'];
    statuses: Lead['status'][];
    title: string;
    color: string;
    border: string;
    bg: string;
  }[] = [
    { id: 'new', statuses: ['new'], title: 'Новые заявки', color: 'text-accent-soft', border: 'border-slate-800', bg: 'bg-slate-900/50' },
    { id: 'kp_sent', statuses: ['kp_sent'], title: 'Обсудили / КП', color: 'text-amber-400', border: 'border-slate-800', bg: 'bg-slate-900/50' },
    { id: 'in_progress', statuses: ['in_progress'], title: 'В работе', color: 'text-purple-400', border: 'border-slate-800', bg: 'bg-slate-900/50' },
    { id: 'review', statuses: ['review'], title: 'Сдано на проверку', color: 'text-cyan-400', border: 'border-slate-800', bg: 'bg-slate-900/50' },
  ];

  // Полный справочник названий статусов (для истории, модалок и бейджей)
  const columns: { id: Lead['status']; title: string; color: string; border: string; bg: string }[] = [
    { id: 'new', title: 'Новые заявки', color: 'text-accent-soft', border: 'border-slate-800', bg: 'bg-slate-900/50' },
    { id: 'kp_sent', title: 'Обсудили / КП', color: 'text-amber-400', border: 'border-slate-800', bg: 'bg-slate-900/50' },
    { id: 'in_progress', title: 'В работе', color: 'text-purple-400', border: 'border-slate-800', bg: 'bg-slate-900/50' },
    { id: 'review', title: 'Сдано на проверку', color: 'text-cyan-400', border: 'border-slate-800', bg: 'bg-slate-900/50' },
    { id: 'completed', title: 'Закрыто', color: 'text-emerald-400', border: 'border-slate-800', bg: 'bg-slate-900/50' },
    { id: 'rejected', title: 'Отказ', color: 'text-rose-400', border: 'border-slate-800', bg: 'bg-slate-900/50' },
  ];

  const openCreateModal = () => {
    setFormData({
      id: undefined,
      client_name: '',
      phone: '',
      company: '',
      customer_id: undefined,
      save_as_new_customer: true,
      description: '',
      service_type: 'фото и видео',
      status: 'new',
      source: sources.length > 0 ? sources[0].name : 'WhatsApp',
      client_website: '',
      estimated_budget: 200000,
      rejection_reason: '',
      notes: '',
      kp_document_name: '',
      result_link: ''
    });
    setIsModalOpen(true);
  };

  const openEditModal = (lead: Lead, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFormData({
      id: lead.id,
      client_name: lead.client_name,
      phone: lead.phone || '',
      company: lead.company || '',
      customer_id: lead.customer_id,
      save_as_new_customer: true,
      description: lead.description || '',
      service_type: lead.service_type || 'фото и видео',
      status: lead.status,
      source: lead.source || 'WhatsApp',
      client_website: lead.client_website || '',
      estimated_budget: lead.estimated_budget,
      rejection_reason: lead.rejection_reason || '',
      notes: lead.notes || '',
      kp_document_name: lead.kp_document_name || '',
      result_link: lead.result_link || ''
    });
    setIsModalOpen(true);
  };

  const openDetailModal = (lead: Lead, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedLead(lead);
    setShowFullPageUrl(false);
    setIsPageUrlCopied(false);
    setLeadHistory([]);
    setIsDetailModalOpen(true);
    setIsLoadingHistory(true);
    fetch(`/api/leads/${lead.id}/history`)
      .then(r => (r.ok ? r.json() : []))
      .then(data => {
        if (Array.isArray(data)) setLeadHistory(data);
      })
      .catch(() => {})
      .finally(() => setIsLoadingHistory(false));
  };

  // Открыть карточку по внешней ссылке
  useEffect(() => {
    if (!openLeadId) return;
    const lead = leads.find(l => l.id === openLeadId);
    if (lead) {
      setViewMode('board');
      openDetailModal(lead);
    }
    onLeadOpened?.(!!lead);
  }, [openLeadId, leads]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await guard(async () => {
    let finalCustId = formData.customer_id;
    if (!finalCustId && formData.save_as_new_customer && onSaveCustomer && formData.client_name.trim()) {
      try {
        const newCust = await onSaveCustomer({
          name: formData.client_name.trim(),
          company: formData.company || '',
          phone: formData.phone || '',
        });
        if (newCust && newCust.id) {
          finalCustId = newCust.id;
        }
      } catch (err) {
        console.error("Auto create customer err:", err);
      }
    }
    const { save_as_new_customer, ...restData } = formData;
    const ok = await onSaveLead({ ...restData, customer_id: finalCustId });
    if (ok) setIsModalOpen(false);
    });
  };

  const formatCurrency = (val: number | null | undefined) => {
    return new Intl.NumberFormat('ru-RU').format(Math.round(val || 0)) + ' ₸';
  };

  const filteredLeads = leads.filter((l) => {
    return (
      l.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (l.company && l.company.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (l.description && l.description.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (l.source && l.source.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (l.phone && l.phone.includes(searchTerm))
    );
  });

  // Смена этапа: шлём только статус, чтобы не затереть поля, изменённые кем-то ещё
  const moveLeadStatus = async (lead: Lead, newStatus: Lead['status']) => {
    return !!(await guard(() => onSaveLead({ id: lead.id, status: newStatus })));
  };

  const copyPageUrl = (url: string) => {
    navigator.clipboard.writeText(url);
    setIsPageUrlCopied(true);
    setTimeout(() => setIsPageUrlCopied(false), 2000);
  };

  return (
    <div className="space-y-4 pb-12">
      {/* Top Header with Time Filters (Clean 1-line Right Alignment) */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h1 className="text-[30px] font-semibold text-bright tracking-tight leading-tight shrink-0">
            Заявки
          </h1>

          {/* Time filters bar: сегодня, этот месяц, текущий год, дата с по in 1 line */}
          <div className="flex items-center gap-2 flex-wrap order-3 w-full py-1">
            {[
              { id: 'today', label: 'Сегодня' },
              { id: 'month', label: 'Этот месяц' },
              { id: 'year', label: 'Текущий год' },
              { id: 'all', label: 'Всё время' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setLeadPeriod(item.id);
                  setLeadDateFrom('');
                  setLeadDateTo('');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                  leadPeriod === item.id && !leadDateFrom && !leadDateTo
                    ? 'bg-accent text-white shadow-md font-bold'
                    : 'bg-slate-800 text-slate-400 hover:text-bright hover:bg-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}

            {/* Date Range Picker (Дата с ... по ...) */}
            <div className="flex items-center gap-2 bg-slate-950/80 px-3 py-1.5 rounded-xl border border-slate-700 shadow-inner whitespace-nowrap shrink-0">
              <CalendarIcon className="w-3.5 h-3.5 text-accent-soft shrink-0" />
              <div className="flex items-center gap-1.5 text-xs text-slate-300">
                <span className="text-slate-400 font-medium text-[11px]">с:</span>
                <DateInput
                  
                  value={leadDateFrom}
                  onChange={(e) => {
                    setLeadDateFrom(e.target.value);
                    setLeadPeriod('range');
                  }}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-xs font-medium text-bright focus:outline-none focus:border-accent w-[115px] cursor-pointer"
                  title="Дата начала периода"
                />
                <span className="text-slate-400 font-medium text-[11px]">по:</span>
                <DateInput
                  
                  value={leadDateTo}
                  onChange={(e) => {
                    setLeadDateTo(e.target.value);
                    setLeadPeriod('range');
                  }}
                  className="bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-0.5 text-xs font-medium text-bright focus:outline-none focus:border-accent w-[115px] cursor-pointer"
                  title="Дата окончания периода"
                />
                {(leadDateFrom || leadDateTo) && (
                  <button
                    onClick={() => {
                      setLeadDateFrom('');
                      setLeadDateTo('');
                      setLeadPeriod('month');
                    }}
                    className="ml-1 text-slate-400 hover:text-bright p-0.5 rounded hover:bg-slate-800"
                    title="Сбросить даты"
                  >
                  </button>
                )}
              </div>
            </div>

          </div>
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <button
              onClick={openCreateModal}
              className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold text-xs shadow-md transition-all ml-1"
            >
              <Plus className="w-4 h-4" />
              <span>Новая заявка</span>
            </button>
          </div>
      </div>

      {/* Search Bar & View Mode Switcher (Воронка / Отказы) */}
      <div className="bg-slate-900/80 p-3 rounded-2xl border border-slate-800 shadow-xl flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Поиск по клиенту, компании, телефону, источнику..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-1.5 text-xs text-bright placeholder-slate-500 focus:outline-none focus:border-accent"
          />
        </div>

        {(viewMode === 'rejected' || viewMode === 'completed') && (() => {
          const rows = filteredLeads.filter(l => l.status === (viewMode === 'rejected' ? 'rejected' : 'completed'));
          const sum = rows.reduce((s, l) => s + (l.estimated_budget || 0), 0);
          const bad = viewMode === 'rejected';
          return (
            <div className={`flex-1 min-w-[180px] text-center text-xs font-semibold ${bad ? 'text-rose-300' : 'text-emerald-300'}`}>
              {bad ? 'Потеряно за период' : 'Закрыто за период'}: <strong className="text-bright text-sm">{rows.length}</strong>
              {sum > 0 && <span className="text-slate-400 font-medium"> · {bad ? 'упущено' : 'на'} <strong className="text-bright">{formatCurrency(sum)}</strong></span>}
            </div>
          );
        })()}

        <div className="flex items-center gap-2">
          <button
            onClick={() => setViewMode('board')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all ${
              viewMode === 'board'
                ? 'bg-card text-bright border-accent/50'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-bright'
            }`}
          >
            Воронка ({filteredLeads.filter(l => l.status !== 'rejected' && l.status !== 'completed').length})
          </button>
          <button
            onClick={() => setViewMode('completed')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
              viewMode === 'completed'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-emerald-300'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Закрыто ({filteredLeads.filter(l => l.status === 'completed').length})</span>
          </button>
          <button
            onClick={() => setViewMode('rejected')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
              viewMode === 'rejected'
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-rose-300'
            }`}
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Отказы ({filteredLeads.filter(l => l.status === 'rejected').length})</span>
          </button>
        </div>
      </div>

      {viewMode === 'rejected' ? (
        /* ОТДЕЛЬНАЯ ВКЛАДКА: ОТКАЗЫ (с учётом выбранного сверху периода: день / месяц / год / даты) */
        (() => {
          const rejectedLeads = filteredLeads.filter(l => l.status === 'rejected');
          return (
            <div className="space-y-4">
              {rejectedLeads.length === 0 ? (
                <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center text-xs text-slate-500">
                  За выбранный период отказов нет.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {rejectedLeads.map(lead => {
                    const meta = parseLeadMeta(lead.description);
                    const summary = meta.shootSubject || meta.cleanDescription.split('\n')[0]?.trim() || lead.service_type || '';
                    return (
                      <div
                        key={lead.id}
                        onClick={() => openDetailModal(lead)}
                        className="bg-slate-900 rounded-xl border border-rose-500/25 p-4 hover:border-rose-400/50 cursor-pointer transition-all flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-bold text-bright text-sm truncate">{lead.client_name}</h3>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-400">
                                <span>Пришла {new Date(lead.created_at).toLocaleDateString('ru-RU')}</span>
                                <span className="text-rose-300">· отказ {new Date(lead.status_changed_at || lead.updated_at).toLocaleDateString('ru-RU')}</span>
                                {lead.source && (
                                  <span className="px-1.5 py-0.2 rounded bg-slate-800 text-accent-pale border border-slate-700 text-[10px] font-bold">
                                    {lead.source}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="font-bold text-bright text-xs whitespace-nowrap">
                              {formatCurrency(lead.estimated_budget)}
                            </span>
                          </div>

                          {lead.phone && (
                            <div className="text-[11px] text-accent-soft flex items-center gap-1 font-medium">
                              <Phone className="w-3 h-3 shrink-0" />
                              <span>{lead.phone}</span>
                            </div>
                          )}

                          {summary && (
                            <div className="text-xs text-slate-300 truncate">{summary}</div>
                          )}

                          <div className="text-xs text-rose-300 bg-rose-500/10 p-2.5 rounded-lg border border-rose-500/20">
                            <span className="text-rose-400 font-semibold">Причина отказа: </span>
                            {lead.rejection_reason || 'Не указана'}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-800" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => moveLeadStatus(lead, 'new')}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                          >
                            Вернуть в воронку
                          </button>
                          <div className="flex items-center gap-1 text-slate-400">
                            <button
                              onClick={e => openDetailModal(lead, e)}
                              className="p-1.5 hover:text-bright hover:bg-slate-800 rounded"
                              title="Подробнее"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()
      ) : viewMode === 'completed' ? (
        /* ОТДЕЛЬНАЯ ВКЛАДКА: ЗАКРЫТО (с учётом выбранного сверху периода) */
        (() => {
          const doneLeads = filteredLeads.filter(l => l.status === 'completed');
          return (
            <div className="space-y-4">
              {doneLeads.length === 0 ? (
                <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center text-xs text-slate-500">
                  За выбранный период закрытых заявок нет.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                  {doneLeads.map(lead => {
                    const meta = parseLeadMeta(lead.description);
                    const summary = meta.shootSubject || meta.cleanDescription.split('\n')[0]?.trim() || lead.service_type || '';
                    const rLinks = parseResultLinks(lead.result_link);
                    return (
                      <div
                        key={lead.id}
                        onClick={() => openDetailModal(lead)}
                        className="bg-slate-900 rounded-xl border border-emerald-500/25 p-4 hover:border-emerald-400/50 cursor-pointer transition-all flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-bold text-bright text-sm truncate">{lead.client_name}</h3>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-400">
                                {lead.company && <span className="truncate">{lead.company}</span>}
                                <span>Пришла {new Date(lead.created_at).toLocaleDateString('ru-RU')}</span>
                                <span className="text-emerald-300">· закрыта {new Date(lead.status_changed_at || lead.updated_at).toLocaleDateString('ru-RU')}</span>
                              </div>
                            </div>
                            <span className="font-bold text-bright text-xs whitespace-nowrap">
                              {formatCurrency(lead.estimated_budget)}
                            </span>
                          </div>
                          {summary && <div className="text-xs text-slate-300 truncate">{summary}</div>}
                          {rLinks.length > 0 && (
                            <div className="text-[11px] text-emerald-300 flex items-center gap-1" onClick={e => e.stopPropagation()}>
                              <LinkIcon className="w-3 h-3 shrink-0" />
                              <a href={safeHref(rLinks[0].url) ?? undefined} target="_blank" rel="noreferrer" className="underline truncate">
                                {rLinks[0].label || 'Результат работ'}
                              </a>
                              {rLinks.length > 1 && <span className="text-slate-500">+{rLinks.length - 1}</span>}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-800" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => moveLeadStatus(lead, 'review')}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
                          >
                            Вернуть на проверку
                          </button>
                          <button
                            onClick={e => openDetailModal(lead, e)}
                            className="p-1.5 text-slate-400 hover:text-bright hover:bg-slate-800 rounded"
                            title="Подробнее"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()
      ) : (
      /* Kanban Board 4 Columns */
      <>
      {/* Мобильные вкладки статусов (<md) */}
      <div className="md:hidden flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
        {boardColumns.map((c) => (
          <button
            key={c.id}
            onClick={() => setMobileCol(c.id)}
            className={`shrink-0 min-h-[44px] px-4 rounded-xl border text-sm font-semibold whitespace-nowrap ${
              mobileCol === c.id ? 'bg-card border-accent text-bright' : 'border-slate-800 text-muted'
            }`}
          >
            {c.title} <span className="ml-1 text-xs opacity-70">{filteredLeads.filter(l => c.statuses.includes(l.status)).length}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 items-start pb-3">
        {boardColumns.map((col) => {
          const colLeads = filteredLeads.filter(l => col.statuses.includes(l.status));

          return (
            <div 
              key={col.id}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverCol !== col.id) setDragOverCol(col.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragOverCol(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropToColumn(col.id);
              }}
              className={`${mobileCol === col.id ? '' : 'max-md:hidden'} rounded-2xl border p-3 flex flex-col min-h-[260px] md:min-h-[460px] transition-colors ${
                dragOverCol === col.id
                  ? 'border-accent bg-accent/10'
                  : `${col.border} ${col.bg}`
              }`}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800 px-1">
                <span className={`text-xs font-black uppercase tracking-wider ${col.color}`}>
                  {col.title}
                </span>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-900 text-slate-300 border border-slate-700">
                  {colLeads.length}
                </span>
              </div>

              {/* Cards inside Column */}
              <div className="space-y-2.5 flex-1">
                {colLeads.length === 0 ? (
                  <div className="h-32 flex items-center justify-center text-xs text-slate-600 italic">
                    Заявок нет
                  </div>
                ) : (
                  colLeads.map((lead) => {
                    const isInProgress = lead.status === 'in_progress';
                    const isReview = lead.status === 'review';
                    return (
                    <div
                      key={lead.id}
                      draggable
                      onDragStart={(e) => {
                        setDraggedLeadId(lead.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', String(lead.id));
                      }}
                      onDragEnd={() => {
                        setDraggedLeadId(null);
                        setDragOverCol(null);
                      }}
                      onClick={() => openDetailModal(lead)}
                      className={`rounded-xl border p-3 shadow-md cursor-grab active:cursor-grabbing transition-all flex flex-col justify-between gap-2 group ${
                        isReview
                          ? 'bg-cyan-950/30 border-cyan-500/40 border-l-4 border-l-cyan-400 hover:border-cyan-400'
                          : isInProgress
                            ? 'bg-purple-950/25 border-purple-500/35 border-l-4 border-l-purple-500 hover:border-purple-400'
                            : 'bg-slate-900 border-slate-800 hover:border-accent/50'
                      } ${
                        draggedLeadId === lead.id ? 'opacity-45 scale-[0.98]' : ''
                      }`}
                    >
                      <div>
                        {/* Top: Client Name & Quick Actions */}
                        <div className="flex items-start justify-between gap-1 mb-1">
                          <div className="min-w-0 flex-1">
                            <h3 className="font-bold text-bright text-sm group-hover:text-accent-soft transition-colors truncate" title={lead.client_name}>
                              {lead.client_name}
                            </h3>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0 text-slate-400" onClick={(e) => e.stopPropagation()}>
                            <button
                              onClick={(e) => openDetailModal(lead, e)}
                              className="p-1 hover:text-accent-soft hover:bg-slate-800 rounded transition-colors"
                              title="Подробнее"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={(e) => openEditModal(lead, e)}
                              className="p-1 hover:text-bright hover:bg-slate-800 rounded transition-colors"
                              title="Редактировать"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1 mb-1.5">
                          {(isInProgress || isReview) && (
                            <>
                              {isReview ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/35">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Сдано на проверку</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/35">
                              <span>В работе</span>
                            </span>
                          )}
                            </>
                          )}
                          {lead.source && (
                            <span className="inline-block text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-800 text-accent-pale border border-slate-700">
                              {lead.source}
                            </span>
                          )}
                          {(lead.previous_leads_count || 0) > 0 && (
                            <span
                              className="inline-block text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              title={`Клиент уже обращался ранее (${lead.previous_leads_count}). Откройте карточку, чтобы увидеть историю.`}
                            >
                              Повторное ({lead.previous_leads_count})
                            </span>
                          )}
                        </div>

                        {(lead.company || lead.phone) && (
                          <div className="grid grid-cols-[1fr_auto] gap-x-2 mb-1">
                            {lead.company ? (
                              <div className="text-[11px] text-slate-400 flex items-center gap-1 min-w-0" title={lead.company}>
                                <Building className="w-3 h-3 text-slate-500 shrink-0" />
                                <span className="truncate">{lead.company}</span>
                              </div>
                            ) : <span />}
                            {lead.phone && (
                              <div className="text-[11px] text-accent-soft flex items-center gap-1 font-medium min-w-0 justify-end">
                                <Phone className="w-3 h-3 shrink-0" />
                                <span className="whitespace-nowrap">{lead.phone}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {(() => {
                          const meta = parseLeadMeta(lead.description);
                          const firstCleanLine = meta.cleanDescription.split('\n')[0]?.trim() || '';
                          const shortSummary = meta.shootSubject || firstCleanLine || lead.service_type || '';
                          if (!shortSummary) return null;
                          return (
                            <div
                              className="text-[11.5px] text-slate-300 truncate mb-1"
                              title={shortSummary}
                            >
                              {meta.shootSubject ? (
                                <>
                                  <span className="text-slate-500">Снимаем: </span>
                                  <span>{meta.shootSubject}</span>
                                </>
                              ) : (
                                shortSummary
                              )}
                            </div>
                          );
                        })()}

                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500 font-medium">Бюджет:</span>
                          <span className="font-bold text-bright">{formatCurrency(lead.estimated_budget)}</span>
                        </div>

                        {/* KP Document / Text Attached Badge */}
                        {(lead.kp_document_name || lead.kp_text) && (
                          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] bg-amber-500/10 text-amber-300 border border-amber-500/20 px-2 py-1 rounded-md font-medium">
                            <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span className="truncate">{lead.kp_document_name || 'КП (текст)'}</span>
                          </div>
                        )}

                        {/* Result Links (Cloud Drive) */}
                        {(() => {
                          const rLinks = parseResultLinks(lead.result_link);
                          if (rLinks.length === 0) return null;
                          if (rLinks.length === 1) {
                            const first = rLinks[0];
                            return (
                              <a
                                href={safeHref(first.url) ?? undefined}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="mt-1.5 flex items-center justify-between text-[11px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-2 py-1 rounded-md hover:bg-emerald-500/20 transition-colors font-medium"
                              >
                                <span className="truncate">{first.label || 'Сданные материалы'}</span>
                                <ExternalLink className="w-3 h-3 shrink-0 ml-1" />
                              </a>
                            );
                          }
                          return (
                            <div className="mt-1.5 flex items-center justify-between text-[11px] bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 px-2 py-1 rounded-md font-medium">
                              <span className="truncate">Сданные материалы ({rLinks.length} ссылки)</span>
                              <ExternalLink className="w-3 h-3 shrink-0 ml-1" />
                            </div>
                          );
                        })()}

                        {lead.rejection_reason && (
                          <div className="mt-2 text-[11px] text-rose-300 bg-rose-500/10 p-2 rounded border border-rose-500/20">
                            Причина: {lead.rejection_reason}
                          </div>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {lead.status === 'new' && (
                          <button
                            onClick={() => openKpModal(lead)}
                            className="order-2 flex-1 whitespace-nowrap py-1.5 px-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center justify-center gap-1"
                          >
                            <Send className="w-3 h-3 text-amber-400" />
                            <span>Обсудили</span>
                          </button>
                        )}

                        {lead.status === 'kp_sent' && (
                          <button
                            onClick={() => openContractModal(lead)}
                            className="order-2 flex-1 whitespace-nowrap py-1.5 px-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-bold flex items-center justify-center gap-1 shadow-md shadow-accent/20"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>Перевести в работу</span>
                          </button>
                        )}

                        {lead.status === 'in_progress' && (
                          <button
                            onClick={() => openReviewModal(lead)}
                            className="order-2 flex-1 whitespace-nowrap py-1.5 px-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center justify-center gap-1 shadow-md shadow-indigo-600/30"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Сдать на проверку</span>
                          </button>
                        )}

                        {lead.status === 'review' && (
                          <button
                            disabled={saving}
                            onClick={() => {
                              moveLeadStatus(lead, 'completed');
                            }}
                            className="order-2 flex-1 whitespace-nowrap py-1.5 px-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1 shadow-md shadow-emerald-600/30"
                          >
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>Проект закрыт полностью</span>
                          </button>
                        )}

                        {lead.status === 'completed' && (
                          <div className="order-2 flex-1 py-1 px-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold text-center flex items-center justify-center gap-1">
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            <span>Проект закрыт и согласован</span>
                          </div>
                        )}

                        {/* Move between stages */}
                        <div className="contents text-[11px] text-slate-500">
                          {lead.status !== 'new' && (
                            <button
                              onClick={() => {
                                const idx = columns.findIndex(c => c.id === lead.status);
                                if (idx > 0) moveLeadStatus(lead, columns[idx - 1].id);
                              }}
                              className="order-1 text-[11px] text-slate-500 hover:text-bright flex items-center gap-0.5"
                              title="Назад на шаг"
                            >
                              <ArrowLeft className="w-3.5 h-3.5" />
                            </button>
                          )}
                                                    {lead.status !== 'rejected' && lead.status !== 'completed' && (
                            <button
                              onClick={() => setRejectTarget(lead)}
                              className="order-3 text-[11px] hover:text-rose-400 text-slate-500 px-1"
                              title="Отказ"
                            >
                              Отказ
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
      </>
      )}

      {/* 1. DETAIL VIEW MODAL (Клик по карточке или значку глаза) */}
      {isMergeOpen && selectedLead && onMergeLeads && (() => {
        const digits = (v?: string) => (v || '').replace(/\D/g, '');
        const sp = digits(selectedLead.phone).slice(-10);
        const q = mergeSearch.trim().toLowerCase();
        const qd = digits(mergeSearch);
        const sameName = (a: string, b: string) => {
          const x = a.toLowerCase().split(/\s+/)[0]; const y = b.toLowerCase().split(/\s+/)[0];
          return x.length > 2 && x === y;
        };
        const cands = leads
          .filter(l => l.id !== selectedLead.id && l.status !== 'rejected')
          .filter(l => !q || l.client_name.toLowerCase().includes(q) || (qd.length > 2 && digits(l.phone).includes(qd)) || (l.company || '').toLowerCase().includes(q))
          .map(l => ({ l, score: (sp && digits(l.phone).slice(-10) === sp ? 2 : 0) + (sameName(l.client_name, selectedLead.client_name) ? 1 : 0) }))
          .sort((a, b) => b.score - a.score || +new Date(b.l.created_at) - +new Date(a.l.created_at))
          .slice(0, 30);
        return (
          <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto shadow-2xl p-6 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-bright">Объединить заявки</h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Главной останется «{selectedLead.client_name}». Выбранная заявка вольётся в неё: текст, бюджет и проекты перенесутся, а сама она исчезнет из списка.
                  </p>
                </div>
                <button onClick={() => setIsMergeOpen(false)} className="text-slate-400 hover:text-bright text-lg leading-none">×</button>
              </div>
              <input
                value={mergeSearch}
                onChange={(e) => setMergeSearch(e.target.value)}
                placeholder="Поиск по имени, телефону, компании"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-bright outline-none focus:border-accent-soft"
              />
              <div className="space-y-2">
                {cands.length === 0 && <div className="text-xs text-slate-500 py-3 text-center">Ничего не найдено</div>}
                {cands.map(({ l, score }) => (
                  <div key={l.id} className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 flex items-center justify-between gap-3">
                    <div className="min-w-0 text-[12px]">
                      <div className="font-bold text-bright truncate">
                        {l.client_name}
                        {score >= 2 && <span className="ml-2 text-[10px] text-amber-300">тот же номер</span>}
                        {score === 1 && <span className="ml-2 text-[10px] text-amber-300">похожее имя</span>}
                      </div>
                      <div className="text-slate-400 truncate">{l.phone || 'без телефона'} · {new Date(l.created_at).toLocaleDateString('ru-RU')} · {columns.find(c => c.id === l.status)?.title || l.status}</div>
                    </div>
                    <button
                      disabled={mergeBusy}
                      onClick={async () => {
                        if (!await confirmDialog(`Объединить «${l.client_name}» с «${selectedLead.client_name}»?`)) return;
                        setMergeBusy(true);
                        await onMergeLeads(selectedLead.id, l.id);
                        setMergeBusy(false);
                        setIsMergeOpen(false);
                        setIsDetailModalOpen(false);
                      }}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 text-xs font-bold hover:bg-amber-500/30 disabled:opacity-50"
                    >
                      Объединить
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {isDetailModalOpen && selectedLead && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 sm:p-7">
            <div className="flex items-start justify-between pb-4 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-accent/15 text-accent-pale border border-accent/30">
                    {columns.find(c => c.id === selectedLead.status)?.title || selectedLead.status}
                  </span>
                  {selectedLead.source && (
                    <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                      Источник: {selectedLead.source}
                    </span>
                  )}
                </div>
                <h2 className="text-2xl font-black text-bright mt-2">
                  {selectedLead.client_name}
                </h2>
                {selectedLead.company && (
                  <div className="text-sm text-slate-400 flex items-center gap-1.5 mt-0.5">
                    <Building className="w-4 h-4 text-slate-500" />
                    <span>{selectedLead.company}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 mt-2">
                  {selectedLead.customer_id ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                      <span>Клиент из базы: {customers?.find(c => c.id === selectedLead.customer_id)?.name || selectedLead.client_name}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        if (onSaveCustomer) {
                          const newCust = await onSaveCustomer({
                            name: selectedLead.client_name.trim(),
                            company: selectedLead.company || '',
                            phone: selectedLead.phone || '',
                          });
                          if (newCust && newCust.id) {
                            const ok = await onSaveLead({ id: selectedLead.id, customer_id: newCust.id });
                            if (ok) setSelectedLead({
                              ...selectedLead,
                              customer_id: newCust.id
                            });
                          }
                        }
                      }}
                      className="text-[11px] font-bold px-3 py-1 rounded-lg bg-accent/20 hover:bg-accent/30 text-accent-pale border border-accent/30 flex items-center gap-1.5 transition-colors"
                      title="Добавить клиента в постоянную базу заказчиков"
                    >
                      <span>+ Добавить заказчика "{selectedLead.client_name}" в базу</span>
                    </button>
                  )}
                </div>
              </div>
              <button
                onClick={() => setIsDetailModalOpen(false)}
                className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-6 h-6 text-accent-fg" />
              </button>
            </div>

            {(() => {
              const leadMeta = parseLeadMeta(selectedLead.description);
              return (
            <div className="space-y-4 mt-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
                <div>
                  <div className="text-slate-500 mb-1">Телефон клиента:</div>
                  <div className="font-bold text-bright text-sm">
                    {selectedLead.phone || 'Не указан'}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500 mb-1">Ориентировочный бюджет:</div>
                  <div className="font-bold text-emerald-400 text-sm">
                    {formatCurrency(selectedLead.estimated_budget)}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500 mb-1">Тип услуги:</div>
                  <div className="font-semibold text-slate-200 capitalize">
                    {selectedLead.service_type || 'фото и видео'}
                  </div>
                </div>

                <div>
                  <div className="text-slate-500 mb-1">Дата создания:</div>
                  <div className="font-semibold text-slate-300">
                    {new Date(selectedLead.created_at).toLocaleString('ru-RU')}
                  </div>
                </div>

                {leadMeta.formName && (
                  <div className="sm:col-span-2 pt-2.5 border-t border-slate-800/80">
                    <div className="text-slate-500 mb-1">Форма заявки:</div>
                    <div className="font-semibold text-slate-200 text-sm">
                      {leadMeta.formName}
                    </div>
                  </div>
                )}
              </div>

              {/* Объединение дублей */}
              {onMergeLeads && selectedLead.status !== 'rejected' && (
                <button
                  onClick={() => { setMergeSearch(''); setIsMergeOpen(true); }}
                  className="w-full py-2.5 rounded-xl border border-amber-500/40 text-amber-300 text-xs font-bold hover:bg-amber-500/10 transition-colors"
                >
                  Объединить с другой заявкой (дубль)
                </button>
              )}

              {/* История прошлых обращений этого клиента (включая отказы и старые КП) */}
              {!isLoadingHistory && leadHistory.length > 0 && (
                <div className="p-4 bg-amber-500/10 rounded-xl border border-amber-500/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 text-xs">
                      История прошлых обращений ({leadHistory.length})
                    </span>
                    <span className="text-[11px] text-amber-200/80">
                      Клиент уже обращался ранее
                    </span>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {leadHistory.map((h) => {
                      const hMeta = parseLeadMeta(h.description);
                      const statusTitle = columns.find(c => c.id === h.status)?.title || h.status;
                      return (
                        <div key={h.id} className="p-2.5 bg-slate-950/80 rounded-lg border border-slate-800 space-y-1 text-[11.5px]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400">
                                {new Date(h.created_at).toLocaleDateString('ru-RU')}
                              </span>
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                h.status === 'rejected'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : h.status === 'completed'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-slate-800 text-slate-300'
                              }`}>
                                {statusTitle}
                              </span>
                            </div>
                            {h.estimated_budget > 0 && (
                              <span className="font-bold text-bright">{formatCurrency(h.estimated_budget)}</span>
                            )}
                          </div>
                          {(hMeta.cleanDescription || h.service_type) && (
                            <div className="text-slate-300 line-clamp-2">
                              {hMeta.cleanDescription || h.service_type}
                            </div>
                          )}
                          {(h.kp_text || h.kp_document_name) && (
                            <div className="text-amber-300/90 text-[11px] bg-amber-500/10 px-2 py-1 rounded border border-amber-500/20 whitespace-pre-wrap line-clamp-3">
                              <span className="font-semibold">КП: </span>
                              {h.kp_text || h.kp_document_name}
                            </div>
                          )}
                          {h.rejection_reason && (
                            <div className="text-rose-300 text-[11px]">
                              Причина отказа: {h.rejection_reason}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Client Website / Social link */}
              {selectedLead.client_website && (
                <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800">
                  <div className="text-slate-500 mb-1 font-semibold flex items-center gap-1.5">
                    Сайт / Каналы / Соцсети заказчика:
                  </div>
                  <a
                    href={safeHref(selectedLead.client_website) ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent-soft hover:underline font-bold text-sm flex items-center gap-1.5 break-all"
                  >
                    <span>{selectedLead.client_website}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                </div>
              )}

              {/* Description / TZ */}
              <div>
                <div className="font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  Описание запроса / Пожелания клиента / ТЗ:
                </div>
                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 text-slate-200 leading-relaxed text-sm whitespace-pre-wrap">
                  {leadMeta.cleanDescription || 'Не указано'}
                </div>
              </div>

              {/* Коммерческое предложение (КП) — текст из WhatsApp и/или файл */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-300 text-xs">
                    Коммерческое предложение (КП)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openKpModal(selectedLead)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-semibold transition-colors"
                    >
                      {selectedLead.kp_text || selectedLead.kp_document_name ? 'Изменить КП / цену' : '+ Прикрепить КП и цену'}
                    </button>
                  </div>
                </div>

                {!selectedLead.kp_text && !selectedLead.kp_document_name ? (
                  <p className="text-xs text-slate-500">
                    КП ещё не прикреплено. После обсуждения с клиентом добавьте предложенную цену, текст предложения или ссылку на файл.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedLead.kp_text && (
                      <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 text-slate-200 text-xs leading-relaxed whitespace-pre-wrap">
                        {selectedLead.kp_text}
                      </div>
                    )}
                    {selectedLead.kp_document_name && (
                      <div className="flex items-center justify-between gap-2 p-2.5 bg-slate-900 rounded-lg border border-slate-800">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="text-amber-300 font-semibold text-xs truncate">{selectedLead.kp_document_name}</span>
                        </div>
                        {selectedLead.kp_file_url && (
                          <a
                            href={safeHref(selectedLead.kp_file_url) ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-bright text-[11px] font-semibold flex items-center gap-1 shrink-0"
                          >
                            <span>Открыть</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Result links (одна или несколько ссылок на выполненную работу) */}
              {(() => {
                const rLinks = parseResultLinks(selectedLead.result_link);
                if (rLinks.length === 0) return null;
                return (
                  <div className="p-3.5 bg-emerald-500/10 rounded-xl border border-emerald-500/20 text-emerald-300 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold flex items-center gap-1.5 text-emerald-400">
                        <LinkIcon className="w-4 h-4" />
                        <span>Результат работ ({rLinks.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openReviewModal(selectedLead)}
                        className="text-[11px] font-semibold text-emerald-300 hover:text-bright underline"
                      >
                        Изменить ссылки
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {rLinks.map((item, idx) => (
                        <a
                          key={idx}
                          href={safeHref(item.url) ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-950/60 hover:bg-slate-950 border border-emerald-500/20 text-xs font-semibold transition-colors"
                        >
                          <div className="min-w-0">
                            {item.label && <div className="text-emerald-200">{item.label}</div>}
                            <div className="text-emerald-400/90 truncate">{item.url}</div>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Rejection reason */}
              {selectedLead.rejection_reason && (
                <div className="p-3.5 bg-rose-500/10 rounded-xl border border-rose-500/20 text-rose-300">
                  <div className="text-[11px] font-semibold mb-1 text-rose-400">Причина отказа:</div>
                  <div className="font-medium text-sm">{selectedLead.rejection_reason}</div>
                </div>
              )}

              {/* Page URL & UTM (compact, expandable) */}
              {(leadMeta.pageUrl || leadMeta.utm || leadMeta.referer) && (
                <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-slate-500 text-[11px] mb-0.5">Страница заявки:</div>
                      <button
                        type="button"
                        onClick={() => setShowFullPageUrl(prev => !prev)}
                        className="text-left text-slate-200 hover:text-bright font-semibold text-xs flex items-center gap-1.5 max-w-full"
                        title="Нажмите, чтобы показать или скрыть полный адрес и UTM-метки"
                      >
                        <Globe className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{leadMeta.shortPageUrl || 'Открыть детали'}</span>
                        {showFullPageUrl ? (
                          <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowFullPageUrl(prev => !prev)}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-[11px] font-medium transition-colors"
                      >
                        {showFullPageUrl ? 'Скрыть' : 'Полный адрес'}
                      </button>
                      {leadMeta.pageUrl && (
                        <a
                          href={safeHref(leadMeta.pageUrl) ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 transition-colors"
                          title="Открыть страницу"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>

                  {showFullPageUrl && (
                    <div className="pt-2.5 border-t border-slate-800/80 space-y-2 text-[11px]">
                      {leadMeta.pageUrl && (
                        <div className="flex items-start justify-between gap-2 bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                          <span className="text-slate-300 break-all select-all">{leadMeta.pageUrl}</span>
                          <button
                            type="button"
                            onClick={() => copyPageUrl(leadMeta.pageUrl)}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-bright shrink-0"
                            title="Скопировать ссылку"
                          >
                            {isPageUrlCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      )}
                      {leadMeta.utm && (
                        <div className="text-slate-400 break-all">
                          <span className="text-slate-500">UTM: </span>
                          {leadMeta.utm}
                        </div>
                      )}
                      {leadMeta.referer && (
                        <div className="text-slate-400 break-all">
                          <span className="text-slate-500">Пришёл с: </span>
                          {leadMeta.referer}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
              );
            })()}

            <div className="flex items-center justify-between pt-5 border-t border-slate-800 mt-6">
              <div className="flex items-center gap-2">
                {selectedLead.status === 'new' && (
                  <button
                    onClick={() => openKpModal(selectedLead)}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-graphite font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <Send className="w-4 h-4" />
                    <span>Обсудили (прикрепить КП)</span>
                  </button>
                )}
                {selectedLead.status === 'kp_sent' && (
                  <button
                    onClick={() => openContractModal(selectedLead)}
                    className="px-4 py-2 bg-accent hover:bg-accent-hover text-white font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    <span>Перевести в работу</span>
                  </button>
                )}
                {selectedLead.status === 'in_progress' && (
                  <button
                    onClick={() => openReviewModal(selectedLead)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Сдать на проверку</span>
                  </button>
                )}
                {selectedLead.status === 'review' && (
                  <button
                    disabled={saving}
                    onClick={async () => {
                      if (await moveLeadStatus(selectedLead, 'completed')) setIsDetailModalOpen(false);
                    }}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center gap-1.5"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    <span>Проект закрыт полностью</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const l = selectedLead;
                    setIsDetailModalOpen(false);
                    openEditModal(l);
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-bright font-semibold rounded-xl"
                >
                  Редактировать
                </button>
                <button
                  onClick={() => setIsDetailModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl"
                >
                  Закрыть
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. CREATE / EDIT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 sm:p-7">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h2 className="text-xl font-bold text-bright">
                {formData.id ? 'Редактирование заявки' : 'Новая заявка'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5 text-accent-fg" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4 mt-4 text-xs">
              {/* Select from Customer Database */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <span>Выбрать заказчика из базы клиентов</span>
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

                <select
                  value={formData.customer_id || ''}
                  onChange={(e) => {
                    const custId = e.target.value ? Number(e.target.value) : undefined;
                    if (custId) {
                      const cust = customers.find(c => c.id === custId);
                      if (cust) {
                        const firstCp = cust.contact_persons && cust.contact_persons.length > 0 ? cust.contact_persons[0] : null;
                        setFormData({
                          ...formData,
                          customer_id: cust.id,
                          client_name: firstCp ? firstCp.name : cust.name,
                          company: cust.company || cust.name || formData.company,
                          phone: firstCp?.phone || cust.phone || formData.phone,
                        });
                      }
                    } else {
                      setFormData({ ...formData, customer_id: undefined });
                    }
                  }}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs font-semibold text-bright focus:outline-none focus:border-accent cursor-pointer"
                >
                  <option value="">-- Ввести нового заказчика вручную --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company ? `${c.company} (${c.name})` : c.name} {c.projects_count > 0 ? `⭐ [${c.projects_count} проектов]` : ''} {c.phone ? `• ${c.phone}` : ''}
                    </option>
                  ))}
                </select>

                {/* Info and contact persons selector if customer is from database */}
                {formData.customer_id && (() => {
                  const cust = customers.find(c => c.id === formData.customer_id);
                  if (!cust) return null;
                  return (
                    <div className="p-2.5 rounded-lg bg-accent/10 border border-accent/25 text-[11px] space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1 font-semibold text-accent-pale">
                        <span>Компания: <strong>{cust.company || cust.name}</strong></span>
                        {cust.projects_count > 0 && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                            ⭐ Повторный клиент ({cust.projects_count} проектов)
                          </span>
                        )}
                      </div>

                      {cust.contact_persons && cust.contact_persons.length > 0 && (
                        <div className="pt-2 border-t border-slate-800">
                          <label className="block text-slate-400 font-semibold mb-1">
                            Выбрать ответственного представителя:
                          </label>
                          <select
                            onChange={(e) => {
                              const cpName = e.target.value;
                              const found = cust.contact_persons?.find(c => c.name === cpName);
                              if (found) {
                                setFormData({
                                  ...formData,
                                  client_name: found.name,
                                  phone: found.phone || formData.phone
                                });
                              }
                            }}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-bright"
                          >
                            <option value="">-- Сохранённые контакты компании ({cust.contact_persons.length}) --</option>
                            {cust.contact_persons.map((cp, idx) => (
                              <option key={idx} value={cp.name}>
                                {cp.name} {cp.role ? `(${cp.role})` : ''} {cp.phone ? `• ${cp.phone}` : ''}
                              </option>
                            ))}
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
                    Имя ответственного от клиента *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.client_name}
                    onChange={(e) => setFormData({ ...formData, client_name: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                    placeholder="Например: Алина"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Компания / Проект
                  </label>
                  <input
                    type="text"
                    value={formData.company}
                    onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                    placeholder="Например: Вектор Плюс"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Телефон
                  </label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                    placeholder="+7 707 ..."
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Источник заявки
                  </label>
                  <select
                    value={formData.source}
                    onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  >
                    {sources.length === 0 ? (
                      <option value="WhatsApp">WhatsApp</option>
                    ) : (
                      sources.map((s) => (
                        <option key={s.id} value={s.name}>{s.name}</option>
                      ))
                    )}
                  </select>
                                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Услуга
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
              </div>

              {/* Client Website / Socials */}
              <div>
                <label className="block text-slate-400 font-semibold mb-1 flex items-center gap-1.5">
                  Ссылка на сайт компании или соцсети заказчика (Instagram, сайт, канал)
                </label>
                <input
                  type="text"
                  value={formData.client_website || ''}
                  onChange={(e) => setFormData({ ...formData, client_website: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  placeholder="https://example.com или @instagram"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Описание запроса / ТЗ / Пожелания
                </label>
                <textarea
                  rows={3}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  placeholder="Что планируется снимать, дата, локация, формат..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Ориентировочный бюджет (₸)
                  </label>
                  <NumInput
                    value={formData.estimated_budget}
                    onChange={(e) => setFormData({ ...formData, estimated_budget: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright font-bold focus:outline-none focus:border-accent"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Статус в воронке
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  >
                    <option value="new">Новые заявки</option>
                    <option value="kp_sent">КП отправлено</option>
                    <option value="in_progress">В работе</option>
                    <option value="review">Сдано на проверку</option>
                    <option value="completed">Проект закрыт полностью</option>
                    <option value="rejected">Отказ</option>
                  </select>
                </div>
              </div>

              {/* KP Document Name */}
              <div>
                <label className="block text-slate-400 font-semibold mb-1 flex items-center gap-1.5">
                  Прикрепленный документ КП (Коммерческое предложение)
                </label>
                <input
                  type="text"
                  value={formData.kp_document_name}
                  onChange={(e) => setFormData({ ...formData, kp_document_name: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright font-mono text-xs focus:outline-none focus:border-accent"
                  placeholder="Например: КП_Компания_2026.pdf"
                />
              </div>

              {/* Result Link */}
              <div>
                <label className="block text-slate-400 font-semibold mb-1 flex items-center gap-1.5">
                  Ссылка на сданные материалы (Яндекс Диск / Google Drive)
                </label>
                <input
                  type="text"
                  value={formData.result_link}
                  onChange={(e) => setFormData({ ...formData, result_link: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-bright focus:outline-none focus:border-accent"
                  placeholder="https://..."
                />
              </div>

              {formData.status === 'rejected' && (
                <div>
                  <label className="block text-rose-400 font-semibold mb-1">
                    Причина отказа
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {REJECT_REASONS.map((r) => (
                      <button
                        type="button"
                        key={r}
                        onClick={() => setFormData({ ...formData, rejection_reason: r })}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium ${formData.rejection_reason === r ? 'border-accent bg-accent/15 text-bright' : 'border-slate-700 text-slate-300 hover:border-slate-500'}`}
                      >
                        {r}
                      </button>
                    ))}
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
                  {saving ? 'Сохранение…' : formData.id ? 'Сохранить' : 'Создать заявку'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. MODAL: ОБСУДИЛИ — ПРИКРЕПИТЬ ЦЕНУ И КП */}
      {kpModalLead && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-800">
              <div>
                <h2 className="text-lg font-bold text-bright">Обсудили — коммерческое предложение</h2>
                <p className="text-xs text-slate-400 mt-0.5">{kpModalLead.client_name}{kpModalLead.company ? ` • ${kpModalLead.company}` : ''}</p>
              </div>
              <button onClick={() => setKpModalLead(null)} className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800">
                <X className="w-5 h-5 text-accent-fg" />
              </button>
            </div>

            <form onSubmit={handleSaveKpModal} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Предложенная цена (₸)
                </label>
                <NumInput
                  value={kpPrice}
                  onChange={(e) => setKpPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-bright text-sm font-bold focus:outline-none focus:border-accent"
                  placeholder="Например: 350000"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Текст КП (можно вставить из мессенджера)
                </label>
                <textarea
                  rows={5}
                  value={kpText}
                  onChange={(e) => setKpText(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-200 text-xs leading-relaxed focus:outline-none focus:border-accent"
                  placeholder="Вставьте текст предложения, условия, сроки и стоимость, отправленные клиенту..."
                />
              </div>

              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-semibold">Ссылка на КП в облаке</span>
                </div>

                <input
                  type="text"
                  value={kpFileUrl}
                  onChange={(e) => {
                    setKpFileUrl(e.target.value);
                    if (e.target.value && !kpDocName) setKpDocName('КП (облако)');
                  }}
                  placeholder="Вставьте ссылку на КП в облаке (https://...)"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-accent"
                />

                {kpDocName && (
                  <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900 border border-slate-800">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-amber-300 font-semibold truncate">{kpDocName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setKpDocName(''); setKpFileUrl(''); }}
                      className="text-slate-400 hover:text-rose-400 p-1"
                      title="Убрать КП"
                    >
                      <X className="w-3.5 h-3.5 text-accent-fg" />
                    </button>
                  </div>
                )}

              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setKpModalLead(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-graphite font-bold transition-colors disabled:opacity-60 disabled:cursor-wait"
                >
                  {saving ? 'Сохранение…' : kpModalLead.status === 'new' ? 'Сохранить → Обсудили' : 'Сохранить КП'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. MODAL: ПЕРЕВЕСТИ В РАБОТУ (СОЗДАНИЕ ПРОЕКТА) */}
      {contractModalLead && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-800">
              <div>
                <h2 className="text-lg font-bold text-bright">Перевести в работу</h2>
                <p className="text-xs text-slate-400 mt-0.5">{contractModalLead.client_name}{contractModalLead.company ? ` • ${contractModalLead.company}` : ''}</p>
              </div>
              <button onClick={() => setContractModalLead(null)} className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800">
                <X className="w-5 h-5 text-accent-fg" />
              </button>
            </div>

            <form onSubmit={handleConfirmContract} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Согласованная стоимость проекта (₸)
                </label>
                <NumInput
                  value={contractPrice}
                  onChange={(e) => setContractPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-emerald-400 text-sm font-bold focus:outline-none focus:border-accent"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  После подтверждения заявка перейдёт в «В работе», а в разделе «Проекты» автоматически создастся карточка проекта с этой ценой и КП.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setContractModalLead(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white font-bold transition-colors disabled:opacity-60 disabled:cursor-wait"
                >
                  {saving ? 'Сохранение…' : 'Создать проект'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. MODAL: СДАТЬ НА ПРОВЕРКУ — НЕСКОЛЬКО ССЫЛОК НА РЕЗУЛЬТАТ */}
      {reviewModalLead && (
        <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-800">
              <div>
                <h2 className="text-lg font-bold text-bright">Сдать на проверку — ссылки на результат</h2>
                <p className="text-xs text-slate-400 mt-0.5">{reviewModalLead.client_name}{reviewModalLead.company ? ` • ${reviewModalLead.company}` : ''}</p>
              </div>
              <button onClick={() => setReviewModalLead(null)} className="text-slate-400 hover:text-bright p-1 rounded-lg hover:bg-slate-800">
                <X className="w-5 h-5 text-accent-fg" />
              </button>
            </div>

            <form onSubmit={handleSaveReviewModal} className="space-y-3.5 mt-4 text-xs">
              <p className="text-slate-400">
                Прикрепите одну или несколько ссылок на готовые материалы (Яндекс Диск, Google Drive, YouTube, облако).
              </p>

              <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-1">
                {reviewLinks.map((item, idx) => (
                  <div key={idx} className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) => {
                          const next = [...reviewLinks];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setReviewLinks(next);
                        }}
                        placeholder="Подпись (напр. Фото — Яндекс Диск, Видео — Google Drive)"
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-bright placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                      />
                      {reviewLinks.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setReviewLinks(reviewLinks.filter((_, i) => i !== idx))}
                          className="p-1.5 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800"
                          title="Удалить ссылку"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      required={idx === 0}
                      value={item.url}
                      onChange={(e) => {
                        const next = [...reviewLinks];
                        next[idx] = { ...next[idx], url: e.target.value };
                        setReviewLinks(next);
                      }}
                      placeholder="https://..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-emerald-300 placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setReviewLinks([...reviewLinks, { label: '', url: '' }])}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить ещё ссылку</span>
              </button>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setReviewModalLead(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition-colors disabled:opacity-60 disabled:cursor-wait"
                >
                  {saving ? 'Сохранение…' : reviewModalLead.status === 'in_progress' ? 'Сдать на проверку' : 'Сохранить ссылки'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {rejectTarget && (
        <RejectModal
          clientName={rejectTarget.client_name}
          current={rejectTarget.rejection_reason}
          onClose={() => setRejectTarget(null)}
          onPick={async (reason) => {
            const lead = rejectTarget;
            const ok = await guard(() => onSaveLead({ id: lead.id, status: 'rejected', rejection_reason: reason }));
            if (ok) setRejectTarget(null);
          }}
        />
      )}
    </div>
  );
};
