export interface DebtorItem {
  project_id: number;
  project_number?: string;
  client_name: string;
  client_company?: string;
  client_contact?: string;
  total_price: number;
  total_paid: number;
  debt_amount: number;
  work_date?: string;
  status: string;
}

export interface CreditorItem {
  project_id: number;
  project_number?: string;
  outsourcer_id: number;
  outsourcer_name: string;
  outsourcer_role?: string;
  outsourcer_phone?: string;
  outsourcer_telegram?: string;
  client_name: string;
  agreed_amount: number;
  paid_amount: number;
  debt_amount: number;
  work_date?: string;
  project_status: string;
}

export interface DashboardMetrics {
  total_revenue: number;
  net_profit: number | null; // null — скрыто от сотрудника
  accounts_receivable: number;
  accounts_payable: number | null;
  total_projects: number;
  in_progress_projects: number;
  shooting_projects: number;
  editing_projects: number;
  delivered_projects: number;
  completed_projects: number;
  total_leads: number;
  new_leads: number;
  kp_sent_leads: number;
  in_progress_leads?: number;
  review_leads?: number;
  completed_leads?: number;
  total_costs?: number | null; // null — скрыто от сотрудника
  outsource_costs?: number | null;
  operating_expenses?: number | null;
  conversion_rate: number;
  total_customers?: number;
  repeating_customers?: number;
  period_label: string;
  cost_breakdown?: { name: string; amount: number }[];
  cash_received?: number | null;
  cash_spent?: number | null;
  cash_in_hand?: number | null;
  cash_expected?: number | null;
  monthly_chart: {
    month: string;
    month_num: number;
    year: number;
    revenue: number;
    profit?: number | null; // у сотрудника этих полей нет
    costs?: number | null;
    projects: number;
  }[];
  debtors: DebtorItem[];
  creditors: CreditorItem[];
}

export interface ContactPerson {
  id?: string;
  name: string;
  role?: string;
  phone?: string;
  telegram?: string;
  email?: string;
  is_primary?: boolean;
  notes?: string;
}

export interface CustomerProjectSummary {
  id: number;
  project_number?: string;
  description?: string;
  work_date?: string;
  total_price: number;
  total_paid: number;
  debt_amount: number;
  status: string;
}

export interface Customer {
  id: number;
  name: string;
  company?: string;
  customer_type?: 'legal' | 'physical';
  legal_form?: string;
  phone?: string;
  telegram?: string;
  instagram?: string;
  doc_number?: string;
  email?: string;
  bin_iin?: string;
  bank_account?: string;
  kbe?: string;
  bank_name?: string;
  bik?: string;
  address?: string;
  city?: string;
  source?: string;
  signer_name?: string;
  signer_position?: string;
  default_contract?: string;
  notes?: string;
  projects_count: number;
  total_spent: number;
  debt_amount: number;
  projects: CustomerProjectSummary[];
  contact_persons?: ContactPerson[];
  created_at: string;
}

export interface LeadSource {
  id: number;
  name: string;
}

export interface Lead {
  id: number;
  client_name: string;
  phone?: string;
  company?: string;
  description?: string;
  service_type?: string;
  status: 'new' | 'kp_sent' | 'in_progress' | 'review' | 'completed' | 'rejected';
  source?: string;
  client_website?: string;
  estimated_budget: number;
  rejection_reason?: string;
  notes?: string;
  kp_document_name?: string;
  kp_text?: string;
  kp_file_url?: string;
  result_link?: string;
  customer_id?: number;
  previous_leads_count?: number;
  created_at: string;
  updated_at: string;
  status_changed_at?: string | null;
}

export interface OutsourcerRole {
  id: number;
  name: string;
}

export interface OutsourcerProjectItem {
  project_id: number;
  project_number?: string;
  client_name: string;
  client_company?: string;
  work_date?: string;
  role?: string;
  project_status: string;
  agreed_amount: number | null; // null — скрыто от сотрудника
  paid_amount: number | null;
  debt_amount: number | null;
  work_owed: boolean;
}

export interface Outsourcer {
  id: number;
  name: string;
  phone?: string;
  telegram?: string;
  role: string;
  extra_roles?: string;
  email?: string;
  rate_type: string;
  default_rate: number | null; // null — скрыто от сотрудника
  agreement_terms?: string;
  portfolio_url?: string;
  website_url?: string;
  instagram_url?: string;
  extra_links?: string;
  notes?: string;
  is_active: boolean;
  total_assigned: number | null;
  total_paid: number | null;
  balance_due: number | null;
  projects_count: number;
  active_projects_count: number;
  projects_history: OutsourcerProjectItem[];
  created_at: string;
}

export interface ProjectOutsourcer {
  id: number;
  project_id: number;
  outsourcer_id: number;
  outsourcer_name?: string;
  role?: string;
  agreed_amount: number | null; // null — скрыто от сотрудника
  paid_amount: number | null;
  debt_amount?: number | null;
  status: string;
  notes?: string;
}

export interface Project {
  id: number;
  project_number?: string;
  client_name: string;
  client_contact?: string;
  client_company?: string;
  description?: string;
  service_type?: string;
  status: 'new' | 'kp_sent' | 'in_progress' | 'shooting' | 'editing' | 'delivered' | 'completed' | 'cancelled';
  work_date?: string;
  location?: string;
  work_time_start?: string;
  work_time_end?: string;
  deadline?: string;
  total_price: number;
  total_paid: number;
  debt_amount: number;
  payment_status: 'pending' | 'prepaid' | 'paid';
  payment_method: string;
  payment_date?: string;
  outsource_cost: number | null; // null — скрыто от сотрудника
  org_cost: number | null;
  transfer_cost: number | null;
  transfer_extra: number | null;
  kp_document_name?: string;
  result_link?: string;
  customer_id?: number;
  lead_id?: number;
  outsourcers: ProjectOutsourcer[];
  created_at: string;
  updated_at: string;
}

export interface ExpenseCategory {
  id: number;
  name: string;
}

export interface Expense {
  id: number;
  category: string;
  is_constant: boolean;
  title: string;
  amount: number;
  expense_date?: string;
  project_id?: number;
  notes?: string;
  created_at: string;
}
