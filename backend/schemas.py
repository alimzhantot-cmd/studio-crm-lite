from datetime import date, datetime
from typing import List, Optional
import json
from pydantic import BaseModel, field_validator

import re as _re
from pydantic_core import PydanticCustomError

# --- Ссылки: только пустое или http(s)://; другие схемы (javascript:, data:, file: …) — 400 ---
_CTRL = _re.compile(r"[\x00-\x20\x7f]+")
_SCHEME = _re.compile(r"^([a-z][a-z0-9+.\-]*):(?!\d)", _re.I)  # «host:8080» схемой не считаем


def _unsafe(field: str):
    return PydanticCustomError("unsafe_url", "Недопустимая ссылка в поле «{field}»: можно только http(s)://",
                               {"field": field})


def _file_url_ok(v: str) -> bool:
    c = _CTRL.sub("", v)
    return bool(_re.match(r"^https?://", c, _re.I))


def _link_ok(v: str) -> bool:
    """Одна или несколько ссылок через пробел/запятую; без схемы (instagram.com/x) — можно, интерфейс добавит https://."""
    for tok in _re.split(r"[\s,;]+", v):
        c = _CTRL.sub("", tok)
        if not c:
            continue
        m = _SCHEME.match(c)
        if m and m.group(1).lower() not in ("http", "https"):
            return False
    return True


def check_file_url(v, field):
    if v is None or not str(v).strip():
        return v
    if not _file_url_ok(str(v).strip()):
        raise _unsafe(field)
    return str(v).strip()


def check_link(v, field):
    if v is None or not str(v).strip():
        return v
    raw = str(v).strip()
    if raw.startswith("["):  # result_link: JSON [{label, url}]
        try:
            items = json.loads(raw)
        except Exception:
            items = None
        if isinstance(items, list):
            for it in items:
                if isinstance(it, dict) and not _link_ok(str(it.get("url") or "")):
                    raise _unsafe(field)
            return raw
    if not _link_ok(_CTRL.sub(" ", raw)) or not _link_ok(raw.replace(" ", "")):
        raise _unsafe(field)
    return raw


class _UrlGuard(BaseModel):
    """Подмешивается во входные схемы (Create/Update), ответы не трогает."""
    @field_validator("kp_file_url", check_fields=False)
    @classmethod
    def _v_file(cls, v, info):
        return check_file_url(v, info.field_name)

    @field_validator("client_website", "result_link", "portfolio_url", "website_url", "instagram_url", "extra_links",
                     check_fields=False)
    @classmethod
    def _v_link(cls, v, info):
        return check_link(v, info.field_name)


# --- Входные данные: деньги и длина строк (только Create/Update, ответы не трогает) ---
import math as _math

MONEY_FIELDS = ("total_price", "total_paid", "estimated_budget", "amount", "agreed_amount", "paid_amount",
                "default_rate", "outsource_cost", "org_cost", "transfer_cost", "transfer_extra")
MONEY_MAX = 1e12


def _bad_money(field: str, why: str):
    return PydanticCustomError("bad_money", "Поле «{field}»: {why}", {"field": field, "why": why})


def check_money(v, field):
    """None/пусто → 0; иначе конечное число от 0 (бесконечность, NaN, минус, текст — 400)."""
    if v is None or (isinstance(v, str) and not v.strip()):
        return 0.0
    if isinstance(v, bool):
        raise _bad_money(field, "нужно число")
    try:
        f = float(v)
    except (TypeError, ValueError):
        raise _bad_money(field, "нужно число")
    if not _math.isfinite(f):
        raise _bad_money(field, "нужно конечное число")
    if f < 0:
        raise _bad_money(field, "сумма не может быть отрицательной")
    if f > MONEY_MAX:
        raise _bad_money(field, "слишком большое число")
    return f


LEN_NAME = 300      # имена, названия, справочные значения
LEN_PHONE = 100     # телефоны, почта, мессенджеры, реквизиты-коды
LEN_LINK = 1000     # одиночные ссылки
LEN_TEXT = 20000    # заметки, описания, тексты, списки ссылок
NAME_FIELDS = ("name", "client_name", "company", "client_company", "title", "category", "role", "extra_roles",
               "service_type", "source", "status", "legal_form", "customer_type", "signer_name", "signer_position",
               "default_contract", "contract_type", "kp_document_name", "contract_file_name", "project_number",
               "rejection_reason", "payment_method", "payment_status", "rate_type", "city", "bank_name")
PHONE_FIELDS = ("phone", "client_contact", "email", "telegram", "instagram", "bin_iin", "bank_account", "kbe", "bik",
                "doc_number", "work_time_start", "work_time_end")
LINK_FIELDS = ("client_website", "portfolio_url", "website_url", "instagram_url", "kp_file_url", "contract_file_url", "location")
TEXT_FIELDS = ("description", "notes", "kp_text", "agreement_terms", "address", "result_link", "extra_links")


def _too_long(field: str, n: int):
    return PydanticCustomError("too_long", "Слишком длинное значение в поле «{field}»: не больше {n} символов",
                               {"field": field, "n": n})


def _check_len(v, field, n):
    if isinstance(v, str) and len(v) > n:
        raise _too_long(field, n)
    return v


class _InputGuard(BaseModel):
    """Подмешивается во входные схемы: суммы — конечные числа ≥ 0 (null → 0), строки — с ограничением длины."""
    @field_validator(*MONEY_FIELDS, mode="before", check_fields=False)
    @classmethod
    def _v_money(cls, v, info):
        return check_money(v, info.field_name)

    @field_validator(*NAME_FIELDS, check_fields=False)
    @classmethod
    def _v_len_name(cls, v, info):
        return _check_len(v, info.field_name, LEN_NAME)

    @field_validator(*PHONE_FIELDS, check_fields=False)
    @classmethod
    def _v_len_phone(cls, v, info):
        return _check_len(v, info.field_name, LEN_PHONE)

    @field_validator(*LINK_FIELDS, check_fields=False)
    @classmethod
    def _v_len_link(cls, v, info):
        return _check_len(v, info.field_name, LEN_LINK)

    @field_validator(*TEXT_FIELDS, check_fields=False)
    @classmethod
    def _v_len_text(cls, v, info):
        return _check_len(v, info.field_name, LEN_TEXT)


# Contact Persons
class ContactPerson(BaseModel):
    id: Optional[str] = None
    name: str
    role: Optional[str] = None
    phone: Optional[str] = None
    telegram: Optional[str] = None
    email: Optional[str] = None
    is_primary: Optional[bool] = False
    notes: Optional[str] = None

# Customers
class CustomerProjectSummary(BaseModel):
    id: int
    project_number: Optional[str] = None
    description: Optional[str] = None
    work_date: Optional[date] = None
    total_price: float
    total_paid: float
    debt_amount: Optional[float] = 0.0
    status: str

    class Config:
        from_attributes = True

class CustomerBase(BaseModel):
    name: str
    company: Optional[str] = None
    customer_type: Optional[str] = "legal"
    legal_form: Optional[str] = None
    phone: Optional[str] = None
    telegram: Optional[str] = None
    instagram: Optional[str] = None
    doc_number: Optional[str] = None
    email: Optional[str] = None
    bin_iin: Optional[str] = None
    bank_account: Optional[str] = None
    kbe: Optional[str] = None
    bank_name: Optional[str] = None
    bik: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    source: Optional[str] = None
    signer_name: Optional[str] = None
    signer_position: Optional[str] = "Директор"
    default_contract: Optional[str] = None
    notes: Optional[str] = None
    contact_persons: Optional[List[ContactPerson]] = []

class CustomerCreate(CustomerBase, _InputGuard):
    pass

class CustomerUpdate(_InputGuard):
    name: Optional[str] = None
    company: Optional[str] = None
    customer_type: Optional[str] = None
    legal_form: Optional[str] = None
    phone: Optional[str] = None
    telegram: Optional[str] = None
    instagram: Optional[str] = None
    doc_number: Optional[str] = None
    email: Optional[str] = None
    bin_iin: Optional[str] = None
    bank_account: Optional[str] = None
    kbe: Optional[str] = None
    bank_name: Optional[str] = None
    bik: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    source: Optional[str] = None
    signer_name: Optional[str] = None
    signer_position: Optional[str] = None
    default_contract: Optional[str] = None
    notes: Optional[str] = None
    contact_persons: Optional[List[ContactPerson]] = None

class CustomerResponse(CustomerBase):
    id: int
    projects_count: Optional[int] = 0
    total_spent: Optional[float] = 0.0
    debt_amount: Optional[float] = 0.0
    projects: Optional[List[CustomerProjectSummary]] = []
    contact_persons: Optional[List[ContactPerson]] = []
    created_at: datetime

    @field_validator("contact_persons", mode="before")
    @classmethod
    def _parse_contacts_json(cls, v):
        if isinstance(v, str):
            try:
                v = json.loads(v)
            except Exception:
                return []
        return v if isinstance(v, list) else []

    class Config:
        from_attributes = True


# Lead Sources
class LeadSourceBase(BaseModel):
    name: str

class LeadSourceCreate(LeadSourceBase, _InputGuard):
    pass

class LeadSourceResponse(LeadSourceBase):
    id: int

    class Config:
        from_attributes = True


# Leads
class LeadBase(BaseModel):
    client_name: str
    phone: Optional[str] = None
    company: Optional[str] = None
    description: Optional[str] = None
    service_type: Optional[str] = "фото и видео"
    status: Optional[str] = "new"
    source: Optional[str] = "WhatsApp"
    client_website: Optional[str] = None
    estimated_budget: Optional[float] = 0.0
    rejection_reason: Optional[str] = None
    notes: Optional[str] = None
    kp_document_name: Optional[str] = None
    kp_text: Optional[str] = None
    kp_file_url: Optional[str] = None
    result_link: Optional[str] = None
    customer_id: Optional[int] = None

class LeadCreate(LeadBase, _UrlGuard, _InputGuard):
    pass

class LeadUpdate(_UrlGuard, _InputGuard):
    client_name: Optional[str] = None
    phone: Optional[str] = None
    company: Optional[str] = None
    description: Optional[str] = None
    service_type: Optional[str] = None
    status: Optional[str] = None
    source: Optional[str] = None
    client_website: Optional[str] = None
    estimated_budget: Optional[float] = None
    rejection_reason: Optional[str] = None
    notes: Optional[str] = None
    kp_document_name: Optional[str] = None
    kp_text: Optional[str] = None
    kp_file_url: Optional[str] = None
    result_link: Optional[str] = None
    customer_id: Optional[int] = None

class LeadMergeRequest(BaseModel):
    target_id: int
    source_id: int

class LeadResponse(LeadBase):
    id: int
    previous_leads_count: Optional[int] = 0
    created_at: datetime
    updated_at: datetime
    status_changed_at: Optional[datetime] = None

    class Config:
        from_attributes = True


# Outsourcer Roles
class OutsourcerRoleBase(BaseModel):
    name: str

class OutsourcerRoleCreate(OutsourcerRoleBase, _InputGuard):
    pass

class OutsourcerRoleResponse(OutsourcerRoleBase):
    id: int

    class Config:
        from_attributes = True


# Outsourcers & their projects
class OutsourcerProjectItem(BaseModel):
    project_id: int
    project_number: Optional[str] = None
    client_name: str
    client_company: Optional[str] = None
    work_date: Optional[date] = None
    role: Optional[str] = None
    project_status: str
    agreed_amount: Optional[float] = None  # None — скрыто от сотрудника
    paid_amount: Optional[float] = None
    debt_amount: Optional[float] = None
    work_owed: bool

class OutsourcerBase(BaseModel):
    name: str
    phone: Optional[str] = None
    telegram: Optional[str] = None
    role: str
    extra_roles: Optional[str] = None
    rate_type: Optional[str] = "час"
    default_rate: Optional[float] = 0.0
    agreement_terms: Optional[str] = None
    portfolio_url: Optional[str] = None
    website_url: Optional[str] = None
    instagram_url: Optional[str] = None
    extra_links: Optional[str] = None
    notes: Optional[str] = None
    is_active: Optional[bool] = True
    email: Optional[str] = None

class OutsourcerCreate(OutsourcerBase, _UrlGuard, _InputGuard):
    pass

class OutsourcerUpdate(_UrlGuard, _InputGuard):
    name: Optional[str] = None
    phone: Optional[str] = None
    telegram: Optional[str] = None
    role: Optional[str] = None
    extra_roles: Optional[str] = None
    rate_type: Optional[str] = None
    default_rate: Optional[float] = None
    agreement_terms: Optional[str] = None
    portfolio_url: Optional[str] = None
    website_url: Optional[str] = None
    instagram_url: Optional[str] = None
    extra_links: Optional[str] = None
    notes: Optional[str] = None
    is_active: Optional[bool] = None
    email: Optional[str] = None

class OutsourcerResponse(OutsourcerBase):
    id: int
    total_assigned: Optional[float] = 0.0
    total_paid: Optional[float] = 0.0
    balance_due: Optional[float] = 0.0
    projects_count: Optional[int] = 0
    active_projects_count: Optional[int] = 0
    projects_history: Optional[List[OutsourcerProjectItem]] = []
    created_at: datetime

    class Config:
        from_attributes = True


# Project Outsourcers
class ProjectOutsourcerCreate(_InputGuard):
    outsourcer_id: int
    role: Optional[str] = None
    # Сотруднику суммы приходят null — при сохранении это не ошибка: null → 0, а keep_costs_for_staff подставит прежние
    agreed_amount: Optional[float] = 0.0
    paid_amount: Optional[float] = 0.0
    status: Optional[str] = "assigned"
    notes: Optional[str] = None

class ProjectOutsourcerResponse(BaseModel):
    id: int
    project_id: int
    outsourcer_id: int
    outsourcer_name: Optional[str] = None
    role: Optional[str] = None
    agreed_amount: Optional[float] = None  # None — скрыто от сотрудника
    paid_amount: Optional[float] = None
    debt_amount: Optional[float] = 0.0
    status: str
    notes: Optional[str] = None

    class Config:
        from_attributes = True


# Projects
class ProjectExpenseIn(_InputGuard):
    category: str
    amount: float = 0.0
    notes: Optional[str] = None


class ProjectBase(BaseModel):
    project_number: Optional[str] = None
    client_name: str
    client_contact: Optional[str] = None
    client_company: Optional[str] = None
    description: Optional[str] = None
    service_type: Optional[str] = "фотосъемка"
    status: Optional[str] = "in_progress"
    work_date: Optional[date] = None
    deadline: Optional[date] = None
    location: Optional[str] = None
    work_time_start: Optional[str] = None
    work_time_end: Optional[str] = None
    total_price: Optional[float] = 0.0
    total_paid: Optional[float] = 0.0
    payment_status: Optional[str] = "pending"
    payment_method: Optional[str] = "РС"
    payment_date: Optional[date] = None
    outsource_cost: Optional[float] = 0.0
    org_cost: Optional[float] = 0.0
    transfer_cost: Optional[float] = 0.0
    transfer_extra: Optional[float] = 0.0
    kp_document_name: Optional[str] = None
    result_link: Optional[str] = None
    customer_id: Optional[int] = None
    lead_id: Optional[int] = None

class ProjectCreate(ProjectBase, _UrlGuard, _InputGuard):
    outsourcers_data: Optional[List[ProjectOutsourcerCreate]] = []
    project_expenses: Optional[List[ProjectExpenseIn]] = None

class ProjectUpdate(_UrlGuard, _InputGuard):
    project_number: Optional[str] = None
    client_name: Optional[str] = None
    client_contact: Optional[str] = None
    client_company: Optional[str] = None
    description: Optional[str] = None
    service_type: Optional[str] = None
    status: Optional[str] = None
    work_date: Optional[date] = None
    deadline: Optional[date] = None
    location: Optional[str] = None
    work_time_start: Optional[str] = None
    work_time_end: Optional[str] = None
    total_price: Optional[float] = None
    total_paid: Optional[float] = None
    payment_status: Optional[str] = None
    payment_method: Optional[str] = None
    payment_date: Optional[date] = None
    outsource_cost: Optional[float] = None
    org_cost: Optional[float] = None
    transfer_cost: Optional[float] = None
    transfer_extra: Optional[float] = None
    kp_document_name: Optional[str] = None
    result_link: Optional[str] = None
    customer_id: Optional[int] = None
    outsourcers_data: Optional[List[ProjectOutsourcerCreate]] = None
    project_expenses: Optional[List[ProjectExpenseIn]] = None

class ProjectResponse(ProjectBase):
    id: int
    debt_amount: Optional[float] = 0.0
    outsourcers: List[ProjectOutsourcerResponse] = []
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


# Expense Categories
class ExpenseCategoryBase(BaseModel):
    name: str

class ExpenseCategoryCreate(ExpenseCategoryBase, _InputGuard):
    pass

class ExpenseCategoryResponse(ExpenseCategoryBase):
    id: int

    class Config:
        from_attributes = True


# Expenses
class ExpenseBase(BaseModel):
    category: str
    is_constant: Optional[bool] = False
    title: str
    amount: float
    expense_date: Optional[date] = None
    project_id: Optional[int] = None
    notes: Optional[str] = None

class ExpenseCreate(ExpenseBase, _InputGuard):
    pass

class ExpenseResponse(ExpenseBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


# Dashboard Debtor and Creditor Item schemas
class DebtorItem(BaseModel):
    project_id: int
    project_number: Optional[str] = None
    client_name: str
    client_company: Optional[str] = None
    client_contact: Optional[str] = None
    total_price: float
    total_paid: float
    debt_amount: float
    work_date: Optional[date] = None
    status: str

class CreditorItem(BaseModel):
    project_id: int
    project_number: Optional[str] = None
    outsourcer_id: int
    outsourcer_name: str
    outsourcer_role: Optional[str] = None
    outsourcer_phone: Optional[str] = None
    outsourcer_telegram: Optional[str] = None
    client_name: str
    agreed_amount: float
    paid_amount: float
    debt_amount: float
    work_date: Optional[date] = None
    project_status: str

# Dashboard Metrics
class DashboardMetrics(BaseModel):
    total_revenue: float
    net_profit: Optional[float] = None  # None — скрыто от сотрудника
    accounts_receivable: float
    accounts_payable: Optional[float] = None
    total_projects: int
    in_progress_projects: int
    shooting_projects: int
    editing_projects: int
    delivered_projects: int
    completed_projects: int
    total_leads: int
    new_leads: int
    kp_sent_leads: int
    in_progress_leads: Optional[int] = 0
    review_leads: Optional[int] = 0
    completed_leads: Optional[int] = 0
    total_costs: Optional[float] = 0.0
    outsource_costs: Optional[float] = 0.0
    operating_expenses: Optional[float] = 0.0
    conversion_rate: float
    total_customers: Optional[int] = 0
    repeating_customers: Optional[int] = 0
    period_label: str
    monthly_chart: List[dict]
    cost_breakdown: List[dict] = []
    cash_received: Optional[float] = None
    cash_spent: Optional[float] = None
    cash_in_hand: Optional[float] = None
    cash_expected: Optional[float] = None
    debtors: List[DebtorItem] = []
    creditors: List[CreditorItem] = []
