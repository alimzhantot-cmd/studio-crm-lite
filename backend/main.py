import os
import re
import json
import math
from urllib.parse import urlsplit
from datetime import datetime, date, timedelta
from typing import List, Optional, Union
from fastapi import FastAPI, Depends, HTTPException, Query, Request, Body
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.encoders import jsonable_encoder
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, or_

from database import engine, get_db, Base
import models
import schemas
import auth as auth_mod
from clock import local_today

Base.metadata.create_all(bind=engine)

def parse_contacts(contact_str: Optional[str]) -> List[schemas.ContactPerson]:
    if not contact_str:
        return []
    try:
        data = json.loads(contact_str)
        if isinstance(data, list):
            return [schemas.ContactPerson(**it) for it in data]
        return []
    except Exception:
        return []

def dump_contacts(contacts: Optional[List[Union[schemas.ContactPerson, dict]]]) -> Optional[str]:
    if not contacts:
        return None
    res = []
    for c in contacts:
        if isinstance(c, dict):
            res.append(c)
        elif hasattr(c, "dict"):
            res.append(c.dict())
    return json.dumps(res, ensure_ascii=False)

def map_project_status_to_lead_status(proj_status: str) -> str:
    if proj_status == 'new':
        return 'new'
    elif proj_status == 'kp_sent':
        return 'kp_sent'
    elif proj_status in ('in_progress', 'shooting', 'editing'):
        return 'in_progress'
    elif proj_status == 'delivered':
        return 'review'
    elif proj_status == 'completed':
        return 'completed'
    elif proj_status == 'cancelled':
        return 'rejected'
    return 'in_progress'

def map_lead_status_to_project_status(lead_status: str) -> str:
    if lead_status == 'new':
        return 'new'
    elif lead_status == 'kp_sent':
        return 'kp_sent'
    elif lead_status == 'in_progress':
        return 'in_progress'
    elif lead_status == 'review':
        return 'delivered'
    elif lead_status == 'completed':
        return 'completed'
    elif lead_status == 'rejected':
        return 'cancelled'
    return 'in_progress'


def sync_project_from_lead_status(project, lead_status: str):
    """Статус заявки изменился → проект. Если проект уже в равнозначном этапе (съёмка/монтаж ↔ «в работе»), не трогаем."""
    if map_project_status_to_lead_status(project.status) != lead_status:
        project.status = map_lead_status_to_project_status(lead_status)


def sync_lead_from_project_status(lead, project_status: str):
    """Статус проекта изменился → заявка (тот же принцип: только если этап реально другой)."""
    target = map_project_status_to_lead_status(project_status)
    if lead.status != target and not (lead.status == "delivered" and target == "review"):
        lead.status = target


def norm_person_name(name: Optional[str]) -> str:
    """Имя/название для точного сравнения: без регистра, кавычек, лишних пробелов и формы (ТОО, ИП…)."""
    s = (name or "").strip().lower().replace("ё", "е")
    s = re.sub(r'["\'«»„“”]', "", s)
    s = re.sub(r"^(тоо|ип|ао|ооо|кх|чк|фл)\s+", "", s)
    return re.sub(r"\s+", " ", s).strip()


def find_customer_exact(db: Session, name: Optional[str], phone: Optional[str] = None):
    """Заказчик для автопривязки: точное совпадение имени (после нормализации) и/или телефона, без подстрок.
    Несколько кандидатов по имени — берётся тот, у кого совпал телефон; иначе не привязываем (лучше без привязки, чем к чужому)."""
    n = norm_person_name(name)
    p = normalize_phone(phone)
    p = p if len(p) >= 10 else ""
    if not n and not p:
        return None
    by_name, by_phone = [], []
    for c in db.query(models.Customer).all():
        if n and n in (norm_person_name(c.name), norm_person_name(c.company)):
            by_name.append(c)
        if p:
            phones = {normalize_phone(c.phone)} | {normalize_phone(cp.phone) for cp in parse_contacts(c.contact_persons)}
            if p in phones:
                by_phone.append(c)
    if len(by_name) == 1:
        return by_name[0]
    if len(by_name) > 1:
        both = [c for c in by_name if c in by_phone]
        return both[0] if len(both) == 1 else None
    return by_phone[0] if len(by_phone) == 1 else None


def next_project_number(db: Session, year: int) -> str:
    """PR-<год>-NNN: следующий за наибольшим номером года, а не «количество + 1»."""
    prefix = f"PR-{year}-"
    mx = 0
    rows = db.query(models.Project.project_number) \
        .filter(models.Project.project_number.like(prefix + "%")).all()
    for (num,) in rows:
        m = re.match(rf"^PR-{year}-(\d+)$", (num or "").strip())
        if m:
            mx = max(mx, int(m.group(1)))
    return f"{prefix}{mx + 1:03d}"


def parse_query_date(val: Optional[str], label: str = "Дата") -> Optional[date]:
    """Дата из параметра запроса ГГГГ-ММ-ДД; неверная — 400, а не 500."""
    if not val:
        return None
    try:
        return datetime.strptime(val, "%Y-%m-%d").date()
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail=f"{label}: неверный формат, нужна дата ГГГГ-ММ-ДД")

def register_contact_if_needed(db: Session, customer_id: Optional[int], contact_name: Optional[str], contact_phone: Optional[str]):
    if not customer_id or not contact_name or not contact_name.strip():
        return
    cust = db.query(models.Customer).filter(models.Customer.id == customer_id).first()
    if not cust:
        return
    contacts = parse_contacts(cust.contact_persons)
    clean_name = contact_name.strip()
    clean_phone = (contact_phone or "").strip()
    
    # Check if contact already exists
    exists = any(c.name.strip().lower() == clean_name.lower() for c in contacts)
    if not exists:
        contacts.append(schemas.ContactPerson(
            id=str(int(datetime.utcnow().timestamp() * 1000)),
            name=clean_name,
            phone=clean_phone if clean_phone else None,
            role="Представитель заказчика",
            is_primary=(len(contacts) == 0)
        ))
        cust.contact_persons = dump_contacts(contacts)
        db.commit()

# Initialize defaults
def init_system_defaults():
    db = Session(bind=engine)
    try:
        # Default expense categories
        if db.query(models.ExpenseCategory).count() == 0:
            for cat in ["Маркетинг", "Трансфер", "Аутсорсеры", "Аренда офиса", "Интернет", "Прочее"]:
                db.add(models.ExpenseCategory(name=cat))
            db.commit()

        # Default outsourcer roles
        if db.query(models.OutsourcerRole).count() == 0:
            for role in ["видеограф", "фотограф", "мобилограф", "монтажер", "пилот дрона", "диктор", "модель", "звукорежиссер"]:
                db.add(models.OutsourcerRole(name=role))
            db.commit()

        # Default lead sources
        if db.query(models.LeadSource).count() == 0:
            for src in ["WhatsApp", "Звонок", "Сайт", "Рекомендации / Сарафан", "Instagram", "Другое"]:
                db.add(models.LeadSource(name=src))
            db.commit()
    except Exception as e:
        print("Init defaults warning:", e)
    finally:
        db.close()

init_system_defaults()

app = FastAPI(title="Studio CRM", version="1.0.0", dependencies=[Depends(auth_mod.require_user)],
              docs_url=None, redoc_url=None, openapi_url=None)

MAX_BODY_BYTES = 30 * 1024 * 1024  # base64-загрузка 15 МБ ≈ 20 МБ JSON; больше — 413 до чтения тела


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    """Небезопасная ссылка (javascript:, data: и т. п.) — 400 с понятным текстом, остальное — как обычно 422."""
    errs = exc.errors()
    for e in errs:
        if e.get("type") == "unsafe_url":
            return JSONResponse({"detail": e.get("msg") or "Недопустимая ссылка"}, status_code=400)
        if e.get("type") in ("bad_money", "too_long"):  # суммы и длина строк (schemas._InputGuard) — понятный текст
            return JSONResponse({"detail": e.get("msg") or "Неверное значение"}, status_code=400)
    return JSONResponse({"detail": jsonable_encoder(errs)}, status_code=422)


CSRF_SAFE_METHODS = ("GET", "HEAD", "OPTIONS")


def csrf_reject_reason(request: Request) -> Optional[str]:
    """Запасная защита от CSRF (основная — cookie SameSite=Lax). Для изменяющих запросов к /api/*:
    Sec-Fetch-Site=cross-site → отказ; same-origin → можно (заголовок ставит сам браузер, JS его не подделает,
    так работает и dev-прокси Vite); иначе, если есть Origin, его хост должен совпадать с Host.
    Запросы без обоих заголовков (скрипты, тесты, curl) пропускаются."""
    if request.method in CSRF_SAFE_METHODS:
        return None
    path = request.url.path
    if not path.startswith("/api/"):
        return None
    sfs = (request.headers.get("sec-fetch-site") or "").strip().lower()
    if sfs == "cross-site":
        return "cross-site"
    if sfs == "same-origin":
        return None
    origin = request.headers.get("origin")
    if origin is not None:
        host = (request.headers.get("host") or "").strip().lower()
        try:
            o_host = (urlsplit(origin.strip()).netloc or "").lower()
        except ValueError:
            o_host = ""
        if not o_host or o_host != host:
            return "origin"
    return None


@app.middleware("http")
async def security_headers(request: Request, call_next):
    """Заголовки безопасности на все ответы; HSTS — только при https (за nginx с X-Forwarded-Proto)."""
    try:
        if int(request.headers.get("content-length") or 0) > MAX_BODY_BYTES:
            return JSONResponse({"detail": "Слишком большой запрос"}, status_code=413)
    except ValueError:
        return JSONResponse({"detail": "Неверный Content-Length"}, status_code=400)
    if csrf_reject_reason(request):
        return JSONResponse({"detail": "Запрос с чужого сайта отклонён"}, status_code=403)
    response = await call_next(request)
    h = response.headers
    h.setdefault("X-Content-Type-Options", "nosniff")
    h.setdefault("X-Frame-Options", "DENY")
    h.setdefault("Referrer-Policy", "same-origin")
    h.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.url.scheme == "https":
        h.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


PROJECT_COST_FIELDS = ("outsource_cost", "org_cost", "transfer_cost", "transfer_extra")


RESULT_LINK_REQUIRED_MSG = "Нельзя перевести в «Сдано на согласование» или «Закрыто» без ссылки на выполненную работу. Добавьте ссылку на результат."


def has_result_link(raw) -> bool:
    """Есть ли хотя бы одна ссылка на результат (строка или JSON-список [{label,url}])."""
    raw = (raw or "").strip()
    if not raw:
        return False
    if raw.startswith("["):
        try:
            items = json.loads(raw)
            return any(isinstance(i, dict) and str(i.get("url") or "").strip() for i in items)
        except Exception:
            return True
    return True


def sync_project_expenses(db: Session, project, items, request: Request):
    """Затраты проекта (категории из «Расходов») хранятся как записи расходов с project_id.
    Только руководитель; список заменяет прежние записи проекта целиком."""
    if items is None or not auth_mod.is_owner(request):
        return
    db.query(models.Expense).filter(models.Expense.project_id == project.id).delete()
    for it in items:
        amount = float(it.amount or 0)
        cat = (it.category or "").strip()
        if amount <= 0 or not cat:
            continue
        db.add(models.Expense(
            category=cat,
            title=f"{cat} — {project.project_number or 'проект'}",
            amount=amount,
            expense_date=project.work_date or local_today(),
            project_id=project.id,
            notes=(it.notes or None),
        ))
    db.commit()


def hide_project_costs(resp, request: Request):
    """Сотруднику не отдаём расходы проекта и суммы аутсорсерам (из них считается прибыль)."""
    if not auth_mod.is_owner(request):
        for f in PROJECT_COST_FIELDS:
            setattr(resp, f, None)
        for po in resp.outsourcers or []:
            po.agreed_amount = po.paid_amount = po.debt_amount = None
    return resp


def keep_costs_for_staff(project, outsourcers_data, request: Request):
    """Сотрудник не может менять суммы: берём прежние у того же аутсорсера, новым — 0.
    Для всех ролей: повтор одного и того же исполнителя в списке убирается (остаётся первая строка)."""
    if outsourcers_data is None:
        return outsourcers_data
    _seen = set()
    _uniq = []
    for d in outsourcers_data:
        if d.outsourcer_id in _seen:
            continue
        _seen.add(d.outsourcer_id)
        _uniq.append(d)
    outsourcers_data[:] = _uniq  # тот же список: вызывающий читает data.outsourcers_data
    if auth_mod.is_owner(request):
        return outsourcers_data
    old = {po.outsourcer_id: po for po in (project.outsourcers if project else [])}
    for d in outsourcers_data:
        prev = old.get(d.outsourcer_id)
        d.agreed_amount = prev.agreed_amount if prev else 0.0
        d.paid_amount = prev.paid_amount if prev else 0.0
    # Сотрудник не может стереть назначение, по которому уже есть суммы (договорённость или выплата)
    sent = {d.outsourcer_id for d in outsourcers_data}
    for po in (project.outsourcers if project else []):
        if po.outsourcer_id not in sent and ((po.agreed_amount or 0) > 0 or (po.paid_amount or 0) > 0):
            outsourcers_data.append(schemas.ProjectOutsourcerCreate(
                outsourcer_id=po.outsourcer_id, role=po.role, agreed_amount=po.agreed_amount or 0.0,
                paid_amount=po.paid_amount or 0.0, status=po.status or "assigned", notes=po.notes))
            sent.add(po.outsourcer_id)
    return outsourcers_data


def project_has_money(db: Session, project) -> bool:
    """Есть оплаты заказчика или назначения исполнителей с суммами — цену проекта меняет только руководитель."""
    if (project.total_paid or 0) > 0:
        return True
    if db.query(models.ProjectPayment).filter(models.ProjectPayment.project_id == project.id).first():
        return True
    return any((po.agreed_amount or 0) > 0 or (po.paid_amount or 0) > 0 for po in project.outsourcers)

# CORS не нужен: фронтенд отдаётся этим же сервером (тот же адрес), dev-сервер Vite ходит через прокси.

app.include_router(auth_mod.router)


# --- DASHBOARD API (With Date Range date_from & date_to) ---
@app.get("/api/dashboard", response_model=schemas.DashboardMetrics)
def get_dashboard(
    request: Request,
    period: str = Query("all", description="all, month, year, today, week, range"),
    date_from: Optional[str] = Query(None), # YYYY-MM-DD
    date_to: Optional[str] = Query(None),   # YYYY-MM-DD
    month: Optional[int] = Query(None),
    year: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    query = db.query(models.Project)
    expense_query = db.query(models.Expense)

    today = local_today()
    period_label = "За всё время"
    range_year = None
    lead_from = lead_to = None  # те же границы периода — для цифр заявок (правило периода как в get_leads)

    if date_from or date_to:
        period = "range"
        d_from = parse_query_date(date_from, "Дата «с»") or date(2020, 1, 1)
        d_to = parse_query_date(date_to, "Дата «по»") or today
        lead_from, lead_to = d_from, d_to
        query = query.filter(models.Project.work_date >= d_from, models.Project.work_date <= d_to)
        expense_query = expense_query.filter(models.Expense.expense_date >= d_from, models.Expense.expense_date <= d_to)
        period_label = f"С {d_from.strftime('%d.%m.%Y')} по {d_to.strftime('%d.%m.%Y')}"
        _mn = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"]
        _last = (date(d_from.year + (d_from.month == 12), d_from.month % 12 + 1, 1) - timedelta(days=1))
        if d_from.day == 1 and d_to == _last:
            period_label = f"{_mn[d_from.month - 1].capitalize()} {d_from.year}"
        range_year = d_from.year
    elif period == "today":
        lead_from = lead_to = today
        query = query.filter(models.Project.work_date == today)
        expense_query = expense_query.filter(models.Expense.expense_date == today)
        period_label = f"Сегодня ({today.strftime('%d.%m.%Y')})"
    elif period == "week":
        week_start = today - timedelta(days=today.weekday())
        lead_from, lead_to = week_start, today
        query = query.filter(models.Project.work_date >= week_start, models.Project.work_date <= today)
        expense_query = expense_query.filter(models.Expense.expense_date >= week_start, models.Expense.expense_date <= today)
        period_label = f"Эта неделя ({week_start.strftime('%d.%m')} - {today.strftime('%d.%m')})"
    elif period == "month":
        current_year = year or today.year
        current_month = month or today.month
        if not 1 <= current_month <= 12 or not 2000 <= current_year <= 2100:
            raise HTTPException(status_code=400, detail="Неверный месяц или год")
        lead_from = date(current_year, current_month, 1)
        lead_to = date(current_year + (current_month == 12), current_month % 12 + 1, 1) - timedelta(days=1)
        query = query.filter(
            func.strftime('%Y', models.Project.work_date) == str(current_year),
            func.strftime('%m', models.Project.work_date) == f"{current_month:02d}"
        )
        expense_query = expense_query.filter(
            func.strftime('%Y', models.Expense.expense_date) == str(current_year),
            func.strftime('%m', models.Expense.expense_date) == f"{current_month:02d}"
        )
        period_label = f"Месяц {current_month:02d}.{current_year}"
    elif period == "year":
        current_year = year or today.year
        if not 2000 <= current_year <= 2100:
            raise HTTPException(status_code=400, detail="Неверный год")
        y_from = date(current_year, 1, 1)
        y_to = today if current_year == today.year else date(current_year, 12, 31)
        lead_from, lead_to = y_from, y_to
        query = query.filter(models.Project.work_date >= y_from, models.Project.work_date <= y_to)
        expense_query = expense_query.filter(models.Expense.expense_date >= y_from, models.Expense.expense_date <= y_to)
        period_label = f"Год {current_year} (с {y_from.strftime('%d.%m')} по {y_to.strftime('%d.%m')})"

    projects = query.all()
    expenses = expense_query.all()
    _n = lambda v: float(v or 0)  # старые записи могут хранить NULL в суммах
    _pcost = lambda p: _n(p.outsource_cost) + _n(p.org_cost) + _n(p.transfer_cost) + _n(p.transfer_extra)

    # Отменённые проекты не дают ни выручки, ни затрат, ни прибыли (как уже было с долгами и «в кассе»)
    _live = [p for p in projects if p.status != 'cancelled']
    _live_ids = {p.id for p in _live}

    total_revenue = sum(_n(p.total_price) for p in _live)
    accounts_receivable = sum(max(0.0, _n(p.total_price) - _n(p.total_paid)) for p in _live)
    project_costs = sum(_pcost(p) for p in _live)
    other_expenses = sum(_n(e.amount) for e in expenses)

    all_po = db.query(models.ProjectOutsourcer).all()
    accounts_payable = sum(max(0.0, _n(po.agreed_amount) - _n(po.paid_amount)) for po in all_po)
    net_profit = total_revenue - project_costs - other_expenses

    # Деньги: что уже в кассе и что ещё придёт (по проектам выбранного периода)
    cash_received = sum(_n(p.total_paid) for p in _live)
    paid_to_outsourcers = sum(_n(po.paid_amount) for po in all_po if po.project_id in _live_ids)
    cash_spent = paid_to_outsourcers + other_expenses + sum((p.org_cost or 0) + (p.transfer_cost or 0) + (p.transfer_extra or 0) for p in _live)
    cash_in_hand = cash_received - cash_spent
    cash_expected = net_profit - cash_in_hand

    total_projects = len(projects)
    in_progress_projects = sum(1 for p in projects if p.status == 'in_progress')
    shooting_projects = sum(1 for p in projects if p.status == 'shooting')
    editing_projects = sum(1 for p in projects if p.status == 'editing')
    delivered_projects = sum(1 for p in projects if p.status == 'delivered')
    completed_projects = sum(1 for p in projects if p.status == 'completed')

    # Заявки: без слитых (merged_into_id) и по тому же правилу периода, что список заявок (get_leads)
    leads = db.query(models.Lead).filter(models.Lead.merged_into_id == None).all()
    if lead_from is not None:
        _pd = lead_period_dates(db)
        leads = [l for l in leads if lead_from <= lead_period_date(l, _pd, today) <= lead_to]
    total_leads = len(leads)
    new_leads = sum(1 for l in leads if l.status == 'new')
    kp_sent_leads = sum(1 for l in leads if l.status == 'kp_sent')
    in_progress_leads = sum(1 for l in leads if l.status == 'in_progress')
    review_leads = sum(1 for l in leads if l.status in ['review', 'delivered'])
    completed_leads = sum(1 for l in leads if l.status == 'completed')
    converted_leads = in_progress_leads + review_leads + completed_leads
    conversion_rate = round((converted_leads / total_leads * 100), 1) if total_leads > 0 else 0.0

    total_costs = project_costs + other_expenses
    outsource_costs = project_costs
    operating_expenses = other_expenses

    monthly_chart = []
    month_names = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"]
    # График не зависит от выбранного периода: все проекты года, чтобы рядом с текущим месяцем был прошлый
    chart_year = year or range_year or today.year
    chart_projects = [p for p in db.query(models.Project).all()
                      if p.work_date and p.work_date.year == chart_year and p.status != 'cancelled']
    linked_exp = {}
    for e in db.query(models.Expense).filter(models.Expense.project_id.isnot(None)).all():
        linked_exp[e.project_id] = linked_exp.get(e.project_id, 0.0) + _n(e.amount)
    prev_month = 12 if today.month == 1 else today.month - 1
    always_show = {today.month, prev_month} if chart_year == today.year else set()
    for m in range(1, 13):
        m_projs = [p for p in chart_projects if p.work_date.month == m]
        m_rev = sum(_n(p.total_price) for p in m_projs)
        m_cost = sum(_pcost(p) for p in m_projs)
        m_cost += sum(linked_exp.get(p.id, 0.0) for p in m_projs)
        m_net = m_rev - m_cost
        if m_rev > 0 or m_projs or m in always_show:
            monthly_chart.append({
                "month": month_names[m - 1],
                "month_num": m,
                "year": chart_year,
                "revenue": m_rev,
                "profit": max(0, m_net),
                "costs": m_cost,
                "projects": len(m_projs)
            })

    debtors = []
    for p in sorted(_live, key=lambda x: max(0.0, _n(x.total_price) - _n(x.total_paid)), reverse=True):
        debt = max(0.0, _n(p.total_price) - _n(p.total_paid))
        if debt > 0:
            debtors.append(schemas.DebtorItem(
                project_id=p.id,
                project_number=p.project_number,
                client_name=p.client_name or "",
                client_company=p.client_company,
                client_contact=p.client_contact,
                total_price=_n(p.total_price),
                total_paid=_n(p.total_paid),
                debt_amount=debt,
                work_date=p.work_date,
                status=p.status
            ))

    creditors = []
    for po in all_po:
        debt = max(0.0, _n(po.agreed_amount) - _n(po.paid_amount))
        if debt > 0:
            creditors.append(schemas.CreditorItem(
                project_id=po.project.id if po.project else 0,
                project_number=po.project.project_number if po.project else "",
                outsourcer_id=po.outsourcer_id,
                outsourcer_name=po.outsourcer.name if po.outsourcer else "",
                outsourcer_role=po.role or (po.outsourcer.role if po.outsourcer else ""),
                outsourcer_phone=po.outsourcer.phone if po.outsourcer else "",
                outsourcer_telegram=po.outsourcer.telegram if po.outsourcer else "",
                client_name=po.project.client_name if po.project else "",
                agreed_amount=_n(po.agreed_amount),
                paid_amount=_n(po.paid_amount),
                debt_amount=debt,
                work_date=po.project.work_date if po.project else None,
                project_status=po.project.status if po.project else ""
            ))
    creditors.sort(key=lambda x: x.debt_amount, reverse=True)

    all_customers = db.query(models.Customer).all()
    total_customers = len(all_customers)
    repeating_customers = sum(1 for c in all_customers if len(c.projects) > 1)

    # Структура затрат: аутсорсеры + категории из «Расходов» (только где есть суммы)
    cb = {}
    def _add_cost(name, amt):
        if amt and amt > 0:
            cb[name] = cb.get(name, 0.0) + amt
    _add_cost("Оплата аутсорсерам", sum(_n(p.outsource_cost) for p in _live))
    _add_cost("Трансфер", sum(_n(p.transfer_cost) + _n(p.transfer_extra) for p in _live))
    _add_cost("Прочее", sum(_n(p.org_cost) for p in _live))
    for e in expenses:
        name = "Оплата аутсорсерам" if (e.category or "").strip().lower() == "аутсорсеры" else (e.category or "Прочее")
        _add_cost(name, e.amount)
    cost_breakdown = [{"name": k, "amount": v} for k, v in sorted(cb.items(), key=lambda kv: -kv[1])]

    if not auth_mod.is_owner(request):
        # Сотруднику — без прибыли, расходов и долгов аутсорсерам (по ним вычисляется прибыль).
        net_profit = accounts_payable = total_costs = outsource_costs = operating_expenses = None
        cash_received = cash_spent = cash_in_hand = cash_expected = None
        creditors = []
        cost_breakdown = []
        for row in monthly_chart:
            row.pop("profit", None)
            row.pop("costs", None)

    return schemas.DashboardMetrics(
        total_revenue=total_revenue,
        net_profit=net_profit,
        accounts_receivable=accounts_receivable,
        accounts_payable=accounts_payable,
        total_projects=total_projects,
        in_progress_projects=in_progress_projects,
        shooting_projects=shooting_projects,
        editing_projects=editing_projects,
        delivered_projects=delivered_projects,
        completed_projects=completed_projects,
        total_leads=total_leads,
        new_leads=new_leads,
        kp_sent_leads=kp_sent_leads,
        in_progress_leads=in_progress_leads,
        review_leads=review_leads,
        completed_leads=completed_leads,
        total_costs=total_costs,
        outsource_costs=outsource_costs,
        operating_expenses=operating_expenses,
        conversion_rate=conversion_rate,
        total_customers=total_customers,
        repeating_customers=repeating_customers,
        period_label=period_label,
        monthly_chart=monthly_chart,
        cost_breakdown=cost_breakdown,
        cash_received=cash_received,
        cash_spent=cash_spent,
        cash_in_hand=cash_in_hand,
        cash_expected=cash_expected,
        debtors=debtors,
        creditors=creditors
    )


# --- CUSTOMERS API ---
@app.get("/api/customers", response_model=List[schemas.CustomerResponse])
def get_customers(search: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(models.Customer)
    if search:
        s = f"%{search}%"
        query = query.filter(or_(
            models.Customer.name.ilike(s),
            models.Customer.company.ilike(s),
            models.Customer.phone.ilike(s)
        ))
    customers = query.order_by(models.Customer.name).all()

    result = []
    for c in customers:
        p_summaries = [
            schemas.CustomerProjectSummary(
                id=p.id,
                project_number=p.project_number,
                description=p.description,
                work_date=p.work_date,
                total_price=p.total_price,
                total_paid=p.total_paid,
                debt_amount=max(0.0, (p.total_price or 0) - (p.total_paid or 0)),
                status=p.status
            )
            for p in c.projects
        ]
        total_spent = sum((p.total_price or 0) for p in c.projects)
        debt_amount = sum(max(0.0, (p.total_price or 0) - (p.total_paid or 0)) for p in c.projects)

        resp = schemas.CustomerResponse.from_orm(c)
        resp.projects_count = len(c.projects)
        resp.total_spent = total_spent
        resp.debt_amount = debt_amount
        resp.projects = p_summaries
        resp.contact_persons = parse_contacts(c.contact_persons)
        result.append(resp)

    result.sort(key=lambda x: x.total_spent, reverse=True)
    return result

def normalize_phone(phone: Optional[str]) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 11 and digits.startswith("8"):
        digits = "7" + digits[1:]
    elif len(digits) == 10 and digits.startswith("7"):
        digits = "7" + digits
    return digits


def normalize_digits(val: Optional[str]) -> str:
    return re.sub(r"\D", "", val or "")


def normalize_company_name(name: Optional[str]) -> str:
    s = (name or "").strip().lower()
    s = re.sub(r'["\'«»„“]', "", s)
    s = re.sub(r"^(тоо|ип|ао|ооо|кх|чк|фл)\s+", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def check_customer_duplicates(
    db: Session,
    phone: Optional[str] = None,
    company: Optional[str] = None,
    bin_iin: Optional[str] = None,
    contacts: Optional[List[schemas.ContactPerson]] = None,
    exclude_id: Optional[int] = None,
):
    candidate_phones = set()
    p_norm = normalize_phone(phone)
    if len(p_norm) >= 7:
        candidate_phones.add(p_norm)
    if contacts:
        for cp in contacts:
            cp_norm = normalize_phone(cp.phone)
            if len(cp_norm) >= 7:
                candidate_phones.add(cp_norm)

    cand_bin = normalize_digits(bin_iin)
    cand_comp = normalize_company_name(company)

    q = db.query(models.Customer)
    if exclude_id is not None:
        q = q.filter(models.Customer.id != exclude_id)

    for existing in q.all():
        ex_label = existing.company or existing.name

        # 1. Проверка БИН/ИИН
        if len(cand_bin) >= 9:
            ex_bin = normalize_digits(existing.bin_iin)
            if ex_bin and ex_bin == cand_bin:
                raise HTTPException(
                    status_code=409,
                    detail=f"Компания с БИН/ИИН {bin_iin} уже есть в базе: «{ex_label}». Добавьте нового сотрудника в её «Контактные лица», чтобы не дублировать реквизиты."
                )

        # 2. Проверка названия компании
        if cand_comp:
            ex_comp = normalize_company_name(existing.company)
            if ex_comp and ex_comp == cand_comp:
                raise HTTPException(
                    status_code=409,
                    detail=f"Компания «{existing.company}» уже есть в базе заказчиков. Добавьте нового представителя в её «Контактные лица», чтобы не дублировать реквизиты."
                )

        # 3. Проверка телефонов (основного и всех контактных лиц)
        if candidate_phones:
            ex_phones = set()
            ex_p = normalize_phone(existing.phone)
            if len(ex_p) >= 7:
                ex_phones.add(ex_p)
            for cp in parse_contacts(existing.contact_persons):
                ex_cp = normalize_phone(cp.phone)
                if len(ex_cp) >= 7:
                    ex_phones.add(ex_cp)
            if candidate_phones & ex_phones:
                raise HTTPException(
                    status_code=409,
                    detail=f"Этот номер телефона уже записан в базе заказчиков у «{ex_label}». Откройте существующую карточку вместо создания дубля."
                )


def check_outsourcer_duplicates(db: Session, phone: Optional[str], exclude_id: Optional[int] = None):
    p_norm = normalize_phone(phone)
    if len(p_norm) < 7:
        return
    q = db.query(models.Outsourcer)
    if exclude_id is not None:
        q = q.filter(models.Outsourcer.id != exclude_id)
    for existing in q.all():
        ex_p = normalize_phone(existing.phone)
        if ex_p and ex_p == p_norm:
            role_part = f" ({existing.role})" if existing.role else ""
            raise HTTPException(
                status_code=409,
                detail=f"Этот номер телефона уже есть в базе аутсорсеров: {existing.name}{role_part}."
            )


@app.post("/api/customers", response_model=schemas.CustomerResponse)
def create_customer(data: schemas.CustomerCreate, db: Session = Depends(get_db)):
    check_customer_duplicates(
        db,
        phone=data.phone,
        company=data.company,
        bin_iin=data.bin_iin,
        contacts=data.contact_persons,
    )
    cust_data = data.dict(exclude={"contact_persons"})
    cust = models.Customer(**cust_data)
    if data.contact_persons is not None:
        cust.contact_persons = dump_contacts(data.contact_persons)
    elif cust.name:
        # initialize first contact person from name and phone
        cust.contact_persons = dump_contacts([
            schemas.ContactPerson(
                id=str(int(datetime.utcnow().timestamp() * 1000)),
                name=cust.name.strip(),
                phone=cust.phone,
                role="Основной контакт",
                is_primary=True
            )
        ])
    db.add(cust)
    db.commit()
    db.refresh(cust)

    # Непривязанные проекты и заявки этого клиента: точное совпадение имени (после нормализации) или телефона,
    # без поиска подстроки (раньше «Ана» привязывала «Анастасию»)
    c_names = {x for x in (norm_person_name(cust.name), norm_person_name(cust.company)) if x}
    c_phones = {normalize_phone(cust.phone)} | {normalize_phone(cp.phone) for cp in parse_contacts(cust.contact_persons)}
    c_phones = {x for x in c_phones if len(x) >= 10}

    def _same_client(name, phone):
        return norm_person_name(name) in c_names or normalize_phone(phone) in c_phones

    if c_names or c_phones:
        matching_projs = [mp for mp in db.query(models.Project).filter(models.Project.customer_id == None).all()
                          if _same_client(mp.client_name, mp.client_contact)]
        for mp in matching_projs:
            mp.customer_id = cust.id

        matching_leads = [ml for ml in db.query(models.Lead).filter(models.Lead.customer_id == None).all()
                          if _same_client(ml.client_name, ml.phone)]
        for ml in matching_leads:
            ml.customer_id = cust.id

        if matching_projs or matching_leads:
            db.commit()
            db.refresh(cust)

    p_summaries = [
        schemas.CustomerProjectSummary(
            id=p.id,
            project_number=p.project_number,
            description=p.description,
            work_date=p.work_date,
            total_price=p.total_price or 0,
            total_paid=p.total_paid or 0,
            debt_amount=max(0.0, (p.total_price or 0) - (p.total_paid or 0)),
            status=p.status
        )
        for p in cust.projects
    ]
    resp = schemas.CustomerResponse.from_orm(cust)
    resp.projects_count = len(cust.projects)
    resp.total_spent = sum((p.total_price or 0) for p in cust.projects)
    resp.debt_amount = sum(max(0.0, (p.total_price or 0) - (p.total_paid or 0)) for p in cust.projects)
    resp.projects = p_summaries
    resp.contact_persons = parse_contacts(cust.contact_persons)
    return resp

@app.put("/api/customers/{customer_id}", response_model=schemas.CustomerResponse)
def update_customer(customer_id: int, data: schemas.CustomerUpdate, db: Session = Depends(get_db)):
    cust = db.query(models.Customer).filter(models.Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Заказчик не найден")
    update_data = data.dict(exclude={"contact_persons"}, exclude_unset=True)
    check_customer_duplicates(
        db,
        phone=update_data.get("phone", cust.phone),
        company=update_data.get("company", cust.company),
        bin_iin=update_data.get("bin_iin", cust.bin_iin),
        contacts=data.contact_persons if data.contact_persons is not None else parse_contacts(cust.contact_persons),
        exclude_id=customer_id,
    )
    for key, value in update_data.items():
        setattr(cust, key, value)
    if data.contact_persons is not None:
        cust.contact_persons = dump_contacts(data.contact_persons)
    db.commit()
    db.refresh(cust)

    resp = schemas.CustomerResponse.from_orm(cust)
    resp.projects_count = len(cust.projects)
    resp.total_spent = sum((p.total_price or 0) for p in cust.projects)
    resp.debt_amount = sum(max(0.0, (p.total_price or 0) - (p.total_paid or 0)) for p in cust.projects)
    resp.projects = [
        schemas.CustomerProjectSummary(
            id=p.id,
            project_number=p.project_number,
            description=p.description,
            work_date=p.work_date,
            total_price=p.total_price or 0,
            total_paid=p.total_paid or 0,
            debt_amount=max(0.0, (p.total_price or 0) - (p.total_paid or 0)),
            status=p.status
        )
        for p in cust.projects
    ]
    resp.contact_persons = parse_contacts(cust.contact_persons)
    return resp

@app.post("/api/customers/{customer_id}/contacts", response_model=List[schemas.ContactPerson])
def add_customer_contact(customer_id: int, contact: schemas.ContactPerson, db: Session = Depends(get_db)):
    cust = db.query(models.Customer).filter(models.Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Заказчик не найден")
    contacts = parse_contacts(cust.contact_persons)
    new_p = normalize_phone(contact.phone)
    if len(new_p) >= 7:
        # Проверка внутри этой же карточки
        for existing_cp in contacts:
            if normalize_phone(existing_cp.phone) == new_p:
                raise HTTPException(
                    status_code=409,
                    detail=f"Номер {contact.phone} уже указан у представителя {existing_cp.name} в этой компании."
                )
        # Проверка среди остальных заказчиков
        check_customer_duplicates(db, phone=contact.phone, exclude_id=customer_id)
    if not contact.id:
        contact.id = str(int(datetime.utcnow().timestamp() * 1000))
    contacts.append(contact)
    cust.contact_persons = dump_contacts(contacts)
    db.commit()
    return contacts

@app.delete("/api/customers/{customer_id}/contacts/{contact_id}", response_model=List[schemas.ContactPerson], dependencies=[Depends(auth_mod.require_owner)])
def delete_customer_contact(customer_id: int, contact_id: str, db: Session = Depends(get_db)):
    cust = db.query(models.Customer).filter(models.Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Заказчик не найден")
    contacts = [c for c in parse_contacts(cust.contact_persons) if c.id != contact_id]
    cust.contact_persons = dump_contacts(contacts)
    db.commit()
    return contacts

@app.delete("/api/customers/{customer_id}", dependencies=[Depends(auth_mod.require_owner)])
def delete_customer(customer_id: int, request: Request, db: Session = Depends(get_db)):
    cust = db.query(models.Customer).filter(models.Customer.id == customer_id).first()
    if not cust:
        raise HTTPException(status_code=404, detail="Заказчик не найден")
    # Проекты и заявки остаются, просто без привязки к заказчику
    db.query(models.Project).filter(models.Project.customer_id == cust.id).update({"customer_id": None})
    db.query(models.Lead).filter(models.Lead.customer_id == cust.id).update({"customer_id": None})
    db.delete(cust)
    db.commit()
    return {"ok": True}


# --- LEAD SOURCES API ---
@app.get("/api/lead-sources", response_model=List[schemas.LeadSourceResponse])
def get_lead_sources(db: Session = Depends(get_db)):
    return db.query(models.LeadSource).order_by(models.LeadSource.id).all()

@app.post("/api/lead-sources", response_model=schemas.LeadSourceResponse)
def create_lead_source(data: schemas.LeadSourceCreate, db: Session = Depends(get_db)):
    clean_name = data.name.strip()
    existing = db.query(models.LeadSource).filter(models.LeadSource.name.ilike(clean_name)).first()
    if existing:
        return existing
    src = models.LeadSource(name=clean_name)
    db.add(src)
    db.commit()
    db.refresh(src)
    return src

@app.delete("/api/lead-sources/{source_id}", dependencies=[Depends(auth_mod.require_owner)])
def delete_lead_source(source_id: int, request: Request, db: Session = Depends(get_db)):
    src = db.query(models.LeadSource).filter(models.LeadSource.id == source_id).first()
    if not src:
        raise HTTPException(status_code=404, detail="Источник не найден")
    db.delete(src)
    db.commit()
    return {"ok": True}


def _fmt_dt(dt) -> str:
    return dt.strftime("%d.%m.%Y %H:%M") if dt else ""


# --- LEADS API ---
def lead_period_dates(db: Session) -> dict:
    """lead_id → дата съёмки связанного проекта (для правила периода заявок)."""
    return {pr.lead_id: pr.work_date for pr in db.query(models.Project).filter(models.Project.lead_id.isnot(None)).all() if pr.work_date}


def lead_period_date(l, proj_dates: dict, today: date) -> date:
    """Дата заявки для периода: новые/КП/отказ — дата обращения; в работе, на проверке и закрыто — дата съёмки
    проекта (если есть), для закрытых без проекта — дата закрытия. Так закрытое прошлого месяца не попадает в этот.
    Общая для списка заявок и дашборда."""
    created = l.created_at.date() if l.created_at else today
    if l.status in ("in_progress", "review", "completed"):
        if l.id in proj_dates:
            return proj_dates[l.id]
        if l.status == "completed" and l.updated_at:
            return l.updated_at.date()
    return created


@app.get("/api/leads", response_model=List[schemas.LeadResponse])
def get_leads(
    status: Optional[str] = None, 
    period: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(models.Lead).filter(models.Lead.merged_into_id == None)
    if status:
        query = query.filter(models.Lead.status == status)

    today = local_today()
    d_from = d_to = None
    if date_from or date_to:
        d_from = parse_query_date(date_from, "Дата «с»") or date(2020, 1, 1)
        d_to = parse_query_date(date_to, "Дата «по»") or today
    elif period == "today":
        d_from = d_to = today
    elif period == "month":
        d_from = today.replace(day=1)
        d_to = date(today.year + (today.month == 12), today.month % 12 + 1, 1) - timedelta(days=1)
    elif period == "year":
        d_from, d_to = date(today.year, 1, 1), date(today.year, 12, 31)

    leads_list = query.order_by(desc(models.Lead.created_at)).all()
    if d_from is not None:
        proj_dates = lead_period_dates(db)
        leads_list = [l for l in leads_list if d_from <= lead_period_date(l, proj_dates, today) <= d_to]

    # Считаем историю обращений по всей базе (включая отказы и прошлые периоды)
    all_leads_min = db.query(models.Lead.id, models.Lead.phone, models.Lead.customer_id).filter(models.Lead.merged_into_id == None).all()
    phone_to_ids = {}
    cust_to_ids = {}
    for lid, lphone, lcust in all_leads_min:
        p = normalize_phone(lphone)
        if len(p) >= 7:
            phone_to_ids.setdefault(p, set()).add(lid)
        if lcust:
            cust_to_ids.setdefault(lcust, set()).add(lid)

    result = []
    for l in leads_list:
        related = set()
        p = normalize_phone(l.phone)
        if len(p) >= 7:
            related |= phone_to_ids.get(p, set())
        if l.customer_id:
            related |= cust_to_ids.get(l.customer_id, set())
        related.discard(l.id)
        item = schemas.LeadResponse.from_orm(l)
        item.previous_leads_count = len(related)
        result.append(item)
    return result


@app.post("/api/leads/merge", response_model=schemas.LeadResponse)
def merge_leads(data: schemas.LeadMergeRequest, db: Session = Depends(get_db)):
    """Объединить две заявки: source вливается в target. Source не удаляется, а скрывается (merged_into_id)."""
    if data.target_id == data.source_id:
        raise HTTPException(status_code=400, detail="Нельзя объединить заявку саму с собой")
    t = db.query(models.Lead).filter(models.Lead.id == data.target_id).first()
    s = db.query(models.Lead).filter(models.Lead.id == data.source_id).first()
    if not t or not s:
        raise HTTPException(status_code=404, detail="Заявка не найдена")
    if t.merged_into_id or s.merged_into_id:
        raise HTTPException(status_code=400, detail="Одна из заявок уже объединена с другой")
    head = f"— Объединено с заявкой от {_fmt_dt(s.created_at)} ({s.client_name}"
    head += f", {s.phone})" if s.phone else ")"
    parts = [(s.description or "").strip()]
    if s.service_type and s.service_type != t.service_type:
        parts.append(f"Услуга: {s.service_type}")
    t.description = ((t.description or "").rstrip() + "\n\n" + head + ":\n" + "\n".join(p for p in parts if p)).strip()
    if (s.notes or "").strip():
        t.notes = ((t.notes or "").rstrip() + "\n\n" + head + ":\n" + s.notes.strip()).strip()
    t.estimated_budget = max(t.estimated_budget or 0.0, s.estimated_budget or 0.0)
    for f in ("phone", "company", "customer_id", "client_website", "kp_document_name", "kp_text", "kp_file_url", "result_link"):
        if not getattr(t, f) and getattr(s, f):
            setattr(t, f, getattr(s, f))
    for p in db.query(models.Project).filter(models.Project.lead_id == s.id).all():
        p.lead_id = t.id
    s.merged_into_id = t.id
    t.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(t)
    return t


@app.get("/api/leads/{lead_id}/history", response_model=List[schemas.LeadResponse])
def get_lead_history(lead_id: int, db: Session = Depends(get_db)):
    """Все остальные обращения этого же клиента (по номеру телефона или customer_id), включая отказы."""
    current = db.query(models.Lead).filter(models.Lead.id == lead_id).first()
    if not current:
        raise HTTPException(status_code=404, detail="Заявка не найдена")

    curr_phone = normalize_phone(current.phone)
    curr_cust = current.customer_id
    if len(curr_phone) < 7 and not curr_cust:
        return []

    others = db.query(models.Lead).filter(models.Lead.id != lead_id, models.Lead.merged_into_id == None).order_by(desc(models.Lead.created_at)).all()
    history = []
    for l in others:
        same_phone = len(curr_phone) >= 7 and normalize_phone(l.phone) == curr_phone
        same_cust = bool(curr_cust and l.customer_id == curr_cust)
        if same_phone or same_cust:
            history.append(schemas.LeadResponse.from_orm(l))
    return history

@app.post("/api/leads", response_model=schemas.LeadResponse)
def create_lead(lead: schemas.LeadCreate, db: Session = Depends(get_db)):
    lead_dict = lead.dict()
    if not lead_dict.get("customer_id") and (lead_dict.get("client_name") or lead_dict.get("phone")):
        existing_cust = find_customer_exact(db, lead_dict.get("client_name"), lead_dict.get("phone"))
        if existing_cust:
            lead_dict["customer_id"] = existing_cust.id

    db_lead = models.Lead(**lead_dict)
    db.add(db_lead)
    db.commit()
    db.refresh(db_lead)
    return db_lead

@app.put("/api/leads/{lead_id}", response_model=schemas.LeadResponse)
def update_lead(lead_id: int, lead_data: schemas.LeadUpdate, db: Session = Depends(get_db)):
    db_lead = db.query(models.Lead).filter(models.Lead.id == lead_id).first()
    if not db_lead:
        raise HTTPException(status_code=404, detail="Заявка не найдена")
    old_lead_status = db_lead.status
    for key, value in lead_data.dict(exclude_unset=True).items():
        setattr(db_lead, key, value)
    if db_lead.status in ("review", "completed") and db_lead.status != old_lead_status:
        linked = db.query(models.Project).filter(models.Project.lead_id == db_lead.id).first()
        if not (has_result_link(db_lead.result_link) or (linked and has_result_link(linked.result_link))):
            db.rollback()
            raise HTTPException(status_code=400, detail=RESULT_LINK_REQUIRED_MSG)

    if not db_lead.customer_id and (db_lead.client_name or db_lead.phone):
        existing_cust = find_customer_exact(db, db_lead.client_name, db_lead.phone)
        if existing_cust:
            db_lead.customer_id = existing_cust.id

    # Связанный проект: статус меняем только если статус заявки реально изменился в этом запросе
    # (сохранение карточки без смены статуса не сбрасывает «Монтаж» в «В работе»); отказ ↔ отменён.
    if db_lead.status:
        linked_project = db.query(models.Project).filter(models.Project.lead_id == db_lead.id).first()
        if linked_project:
            if db_lead.status != old_lead_status:
                sync_project_from_lead_status(linked_project, db_lead.status)
            if db_lead.customer_id and not linked_project.customer_id:
                linked_project.customer_id = db_lead.customer_id
            if db_lead.result_link is not None:
                linked_project.result_link = db_lead.result_link
            if db_lead.kp_document_name:
                linked_project.kp_document_name = db_lead.kp_document_name

    # Register contact person in customer if linked
    if db_lead.customer_id and db_lead.client_name:
        register_contact_if_needed(db, db_lead.customer_id, db_lead.client_name, db_lead.phone)

    db.commit()
    db.refresh(db_lead)
    return db_lead

@app.post("/api/leads/{lead_id}/convert", response_model=schemas.ProjectResponse)
def convert_lead_to_project(
    lead_id: int,
    request: Request,
    payload: Optional[dict] = Body(default=None),
    db: Session = Depends(get_db)
):
    db_lead = db.query(models.Lead).filter(models.Lead.id == lead_id).first()
    if not db_lead:
        raise HTTPException(status_code=404, detail="Заявка не найдена")
    existing_proj = db.query(models.Project) \
        .filter(models.Project.lead_id == db_lead.id).first()
    if existing_proj:
        raise HTTPException(status_code=409, detail=f"По этой заявке уже есть проект {existing_proj.project_number or ''}: откройте его в разделе «Проекты».".replace("  ", " "))

    payload = payload or {}
    final_price = payload.get("total_price")
    if final_price is not None and final_price != "":
        try:
            fp = float(final_price)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Цена проекта: нужно число")
        if not math.isfinite(fp) or fp < 0:
            raise HTTPException(status_code=400, detail="Цена проекта: нужно конечное число от 0")
        db_lead.estimated_budget = fp
    db_lead.status = "in_progress"

    proj_num = next_project_number(db, local_today().year)

    cust_id = db_lead.customer_id
    if not cust_id:
        existing_cust = find_customer_exact(db, db_lead.client_name, db_lead.phone)
        if existing_cust:
            cust_id = existing_cust.id

    project = models.Project(
        project_number=proj_num,
        client_name=db_lead.client_name,
        client_contact=db_lead.phone,
        client_company=db_lead.company,
        description=db_lead.description,
        service_type=db_lead.service_type,
        status="in_progress",
        work_date=local_today(),
        total_price=db_lead.estimated_budget or 0.0,
        total_paid=0.0,
        payment_status="pending",
        payment_method="РС",
        outsource_cost=0.0,
        kp_document_name=db_lead.kp_document_name,
        result_link=db_lead.result_link,
        customer_id=cust_id,
        lead_id=db_lead.id
    )
    db.add(project)
    db.commit()
    db.refresh(project)

    resp = schemas.ProjectResponse.from_orm(project)
    resp.debt_amount = max(0.0, (project.total_price or 0) - (project.total_paid or 0))
    return hide_project_costs(resp, request)


# --- PROJECTS API ---
@app.get("/api/projects", response_model=List[schemas.ProjectResponse])
def get_projects(
    request: Request,
    search: Optional[str] = None,
    status: Optional[str] = None,
    payment_status: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(models.Project)
    if search:
        s = f"%{search}%"
        query = query.filter(or_(
            models.Project.client_name.ilike(s),
            models.Project.description.ilike(s),
            models.Project.project_number.ilike(s)
        ))
    if status:
        query = query.filter(models.Project.status == status)
    if payment_status:
        query = query.filter(models.Project.payment_status == payment_status)

    projects = query.order_by(desc(models.Project.id)).all()
    
    result = []
    for p in projects:
        resp = schemas.ProjectResponse.from_orm(p)
        resp.debt_amount = max(0.0, (p.total_price or 0) - (p.total_paid or 0))
        resp.outsourcers = [
            schemas.ProjectOutsourcerResponse(
                id=po.id,
                project_id=po.project_id,
                outsourcer_id=po.outsourcer_id,
                outsourcer_name=po.outsourcer.name if po.outsourcer else "",
                role=po.role,
                agreed_amount=po.agreed_amount,
                paid_amount=po.paid_amount,
                debt_amount=max(0.0, (po.agreed_amount or 0) - (po.paid_amount or 0)),
                status=po.status,
                notes=po.notes
            )
            for po in p.outsourcers
        ]
        result.append(hide_project_costs(resp, request))
    return result

@app.post("/api/projects", response_model=schemas.ProjectResponse)
def create_project(data: schemas.ProjectCreate, request: Request, db: Session = Depends(get_db)):
    proj_dict = data.dict(exclude={"outsourcers_data", "project_expenses"})
    if not auth_mod.is_owner(request):
        for f in PROJECT_COST_FIELDS:
            proj_dict.pop(f, None)
    keep_costs_for_staff(None, data.outsourcers_data, request)
    if not proj_dict.get("project_number"):
        proj_dict["project_number"] = next_project_number(db, local_today().year)

    if not proj_dict.get("customer_id") and (proj_dict.get("client_name") or proj_dict.get("client_contact")):
        existing_cust = find_customer_exact(db, proj_dict.get("client_name"), proj_dict.get("client_contact"))
        if existing_cust:
            proj_dict["customer_id"] = existing_cust.id

    first_paid = float(proj_dict.pop("total_paid", 0) or 0)
    proj_dict["total_paid"] = 0.0
    # Статус и дата оплаты считаются только по журналу оплат (recalc_paid), из запроса не берутся
    proj_dict["payment_status"] = "pending"
    proj_dict["payment_date"] = None
    proj_dict["total_price"] = proj_dict.get("total_price") or 0.0
    project = models.Project(**proj_dict)
    db.add(project)
    db.commit()
    db.refresh(project)
    if first_paid > 0:
        db.add(models.ProjectPayment(project_id=project.id, paid_at=local_today(), amount=first_paid,
                                     method=project.payment_method, comment="Первая оплата при создании",
                                     created_by=auth_mod.current_login(request)))
        db.commit()
        recalc_paid(db, project)

    # 1. Sync / Create linked Lead in Leads funnel
    if not project.lead_id:
        target_lead_status = map_project_status_to_lead_status(project.status)
        new_lead = models.Lead(
            client_name=project.client_name,
            phone=project.client_contact,
            company=project.client_company,
            description=project.description or f"Проект {project.project_number}",
            service_type=project.service_type,
            status=target_lead_status,
            source="Проект (напрямую)",
            estimated_budget=project.total_price,
            customer_id=project.customer_id,
            kp_document_name=project.kp_document_name,
            result_link=project.result_link
        )
        db.add(new_lead)
        db.commit()
        db.refresh(new_lead)
        project.lead_id = new_lead.id
        db.commit()
        db.refresh(project)
    else:
        linked_lead = db.query(models.Lead).filter(models.Lead.id == project.lead_id).first()
        if linked_lead:
            sync_lead_from_project_status(linked_lead, project.status)
            if project.customer_id:
                linked_lead.customer_id = project.customer_id
            db.commit()

    # 2. Register contact person in Customer if customer is selected
    if project.customer_id and project.client_name:
        register_contact_if_needed(db, project.customer_id, project.client_name, project.client_contact)

    if data.outsourcers_data:
        total_out = 0.0
        for po_data in data.outsourcers_data:
            po = models.ProjectOutsourcer(
                project_id=project.id,
                **po_data.dict()
            )
            total_out += po.agreed_amount or 0
            db.add(po)
        project.outsource_cost = total_out
        db.commit()
        db.refresh(project)

    sync_project_expenses(db, project, data.project_expenses, request)

    resp = schemas.ProjectResponse.from_orm(project)
    resp.debt_amount = max(0.0, (project.total_price or 0) - (project.total_paid or 0))
    return hide_project_costs(resp, request)

def recalc_paid(db: Session, project, keep_method: bool = False):
    """total_paid, статус и дата оплаты проекта = по журналу.
    keep_method=True — способ оплаты не перезаписывать (сохранение карточки проекта, где его выбирают вручную)."""
    rows = (db.query(models.ProjectPayment)
            .filter(models.ProjectPayment.project_id == project.id)
            .order_by(models.ProjectPayment.paid_at, models.ProjectPayment.id).all())
    project.total_paid = round(sum(r.amount or 0 for r in rows), 2)
    project.payment_date = rows[-1].paid_at if rows else None
    if rows and rows[-1].method and not keep_method:
        project.payment_method = rows[-1].method
    if project.total_price and project.total_paid >= project.total_price:
        project.payment_status = "paid"
    elif project.total_paid > 0:
        project.payment_status = "prepaid"
    else:
        project.payment_status = "pending"
    db.commit()
    db.refresh(project)


def payments_response(db: Session, project):
    rows = db.query(models.ProjectPayment).filter(models.ProjectPayment.project_id == project.id).order_by(models.ProjectPayment.paid_at, models.ProjectPayment.id).all()
    return {
        "payments": [{"id": r.id, "paid_at": r.paid_at.isoformat() if r.paid_at else None, "amount": r.amount,
                      "method": r.method, "comment": r.comment, "created_by": r.created_by} for r in rows],
        "total_price": project.total_price, "total_paid": project.total_paid,
        "debt_amount": max(0.0, (project.total_price or 0) - (project.total_paid or 0)),
        "payment_status": project.payment_status,
    }


@app.get("/api/projects/{project_id}/payments")
def get_project_payments(project_id: int, request: Request, db: Session = Depends(get_db)):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    return payments_response(db, project)


@app.post("/api/projects/{project_id}/payments")
def add_project_payment(project_id: int, request: Request, payload: dict = Body(...), db: Session = Depends(get_db)):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    try:
        amount = float(payload.get("amount") or 0)
    except (TypeError, ValueError):
        amount = 0
    if not math.isfinite(amount) or amount <= 0:
        raise HTTPException(status_code=400, detail="Сумма оплаты должна быть больше нуля")
    if amount > schemas.MONEY_MAX:
        raise HTTPException(status_code=400, detail="Слишком большая сумма оплаты")
    try:
        paid_at = date.fromisoformat(str(payload.get("paid_at") or "")[:10]) if payload.get("paid_at") else local_today()
    except ValueError:
        raise HTTPException(status_code=400, detail="Неверная дата оплаты")
    method = str(payload.get("method") or project.payment_method or "РС").strip()[:100]
    db.add(models.ProjectPayment(project_id=project.id, paid_at=paid_at, amount=amount, method=method,
                                 comment=(payload.get("comment") or "").strip()[:500] or None,
                                 created_by=auth_mod.current_login(request)))
    db.commit()
    recalc_paid(db, project)
    return payments_response(db, project)


@app.delete("/api/projects/{project_id}/payments/{payment_id}", dependencies=[Depends(auth_mod.require_owner)])
def delete_project_payment(project_id: int, payment_id: int, request: Request, db: Session = Depends(get_db)):
    if not auth_mod.is_owner(request):
        raise HTTPException(status_code=403, detail="Удалять оплаты может только руководитель")
    row = db.query(models.ProjectPayment).filter(models.ProjectPayment.id == payment_id, models.ProjectPayment.project_id == project_id).first()
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not row or not project:
        raise HTTPException(status_code=404, detail="Оплата не найдена")
    db.delete(row)
    db.commit()
    recalc_paid(db, project)
    return payments_response(db, project)


@app.get("/api/projects/{project_id}/close-check")
def project_close_check(project_id: int, request: Request, db: Session = Depends(get_db)):
    """Что осталось перед закрытием проекта: ссылка на результат, оплата заказчика, расчёты с исполнителями (последнее — только руководителю)."""
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    linked = db.query(models.Lead).filter(models.Lead.id == project.lead_id).first() if project.lead_id else None
    link_ok = has_result_link(project.result_link) or bool(linked and has_result_link(linked.result_link))
    debt = max(0.0, (project.total_price or 0) - (project.total_paid or 0))
    debt_text = f"Долг заказчика: {debt:,.0f} ₸".replace(",", " ")
    items = [
        {"key": "result_link", "label": "Ссылка на выполненную работу", "ok": link_ok, "blocking": True,
         "detail": "" if link_ok else "Добавьте ссылку в карточке проекта — без неё закрыть нельзя"},
        {"key": "client_paid", "label": "Заказчик оплатил полностью", "ok": debt <= 0, "blocking": False,
         "detail": "" if debt <= 0 else debt_text},
    ]
    if auth_mod.is_owner(request):
        out_debt = sum(max(0.0, (po.agreed_amount or 0) - (po.paid_amount or 0)) for po in project.outsourcers)
        items.append({"key": "outsourcers_paid", "label": "Исполнителям выплачено", "ok": out_debt <= 0, "blocking": False,
                      "detail": "" if out_debt <= 0 else f"Долг исполнителям: {out_debt:,.0f} ₸".replace(",", " ")})
    return {"can_close": all(i["ok"] for i in items if i["blocking"]), "all_ok": all(i["ok"] for i in items), "items": items}


@app.put("/api/projects/{project_id}", response_model=schemas.ProjectResponse)
def update_project(project_id: int, data: schemas.ProjectUpdate, request: Request, db: Session = Depends(get_db)):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    old_project_status = project.status

    update_dict = data.dict(exclude={"outsourcers_data", "project_expenses"}, exclude_unset=True)
    update_dict.pop("total_paid", None)  # оплаты — только через журнал (/api/projects/{id}/payments)
    update_dict.pop("payment_status", None)  # статус и дата оплаты — всегда пересчёт по журналу (recalc_paid)
    update_dict.pop("payment_date", None)
    if not auth_mod.is_owner(request):
        for f in PROJECT_COST_FIELDS:
            update_dict.pop(f, None)
        if "total_price" in update_dict and float(update_dict["total_price"] or 0) != float(project.total_price or 0) \
                and project_has_money(db, project):
            raise HTTPException(status_code=403, detail="Цену проекта с оплатами или суммами исполнителям меняет только руководитель")
    keep_costs_for_staff(project, data.outsourcers_data, request)
    for key, value in update_dict.items():
        setattr(project, key, value)
    if project.status in ("delivered", "completed") and project.status != old_project_status:
        linked_lead = db.query(models.Lead).filter(models.Lead.id == project.lead_id).first() if project.lead_id else None
        if not (has_result_link(project.result_link) or (linked_lead and has_result_link(linked_lead.result_link))):
            db.rollback()
            raise HTTPException(status_code=400, detail=RESULT_LINK_REQUIRED_MSG)

    if not project.customer_id and (project.client_name or project.client_contact):
        existing_cust = find_customer_exact(db, project.client_name, project.client_contact)
        if existing_cust:
            project.customer_id = existing_cust.id

    # Sync with linked lead in Leads Funnel (статус заявки — только если статус проекта изменился в этом запросе)
    if project.lead_id:
        linked_lead = db.query(models.Lead).filter(models.Lead.id == project.lead_id).first()
        if linked_lead:
            if project.status != old_project_status:
                sync_lead_from_project_status(linked_lead, project.status)
            if project.result_link and not has_result_link(linked_lead.result_link):
                linked_lead.result_link = project.result_link
            if project.total_price:
                linked_lead.estimated_budget = project.total_price
            if project.customer_id:
                linked_lead.customer_id = project.customer_id
            if project.client_name:
                linked_lead.client_name = project.client_name
            if project.client_contact:
                linked_lead.phone = project.client_contact
            if project.client_company:
                linked_lead.company = project.client_company
    else:
        # Create linked lead so project is tracked in leads funnel
        target_lead_status = map_project_status_to_lead_status(project.status)
        new_lead = models.Lead(
            client_name=project.client_name,
            phone=project.client_contact,
            company=project.client_company,
            description=project.description or f"Проект {project.project_number}",
            service_type=project.service_type,
            status=target_lead_status,
            source="Проект (напрямую)",
            estimated_budget=project.total_price,
            customer_id=project.customer_id,
            kp_document_name=project.kp_document_name,
            result_link=project.result_link
        )
        db.add(new_lead)
        db.commit()
        db.refresh(new_lead)
        project.lead_id = new_lead.id

    # Register contact person in Customer if customer is selected
    if project.customer_id and project.client_name:
        register_contact_if_needed(db, project.customer_id, project.client_name, project.client_contact)

    if data.outsourcers_data is not None:
        db.query(models.ProjectOutsourcer).filter(models.ProjectOutsourcer.project_id == project.id).delete()
        total_out = 0.0
        for po_data in data.outsourcers_data:
            po = models.ProjectOutsourcer(
                project_id=project.id,
                **po_data.dict()
            )
            total_out += po.agreed_amount or 0
            db.add(po)
        project.outsource_cost = total_out

    db.commit()
    db.refresh(project)
    recalc_paid(db, project, keep_method=True)  # цена могла измениться — статус оплаты по журналу
    sync_project_expenses(db, project, data.project_expenses, request)

    resp = schemas.ProjectResponse.from_orm(project)
    resp.debt_amount = max(0.0, (project.total_price or 0) - (project.total_paid or 0))
    resp.outsourcers = [
        schemas.ProjectOutsourcerResponse(
            id=po.id,
            project_id=po.project_id,
            outsourcer_id=po.outsourcer_id,
            outsourcer_name=po.outsourcer.name if po.outsourcer else "",
            role=po.role,
            agreed_amount=po.agreed_amount,
            paid_amount=po.paid_amount,
            debt_amount=max(0.0, (po.agreed_amount or 0) - (po.paid_amount or 0)),
            status=po.status,
            notes=po.notes
        )
        for po in project.outsourcers
    ]
    return hide_project_costs(resp, request)

@app.delete("/api/projects/{project_id}", dependencies=[Depends(auth_mod.require_owner)])
def delete_project(project_id: int, request: Request, db: Session = Depends(get_db)):
    project = db.query(models.Project).filter(models.Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Проект не найден")
    # Вместе с оплатами, исполнителями и затратами проекта; заявка остаётся
    db.query(models.Expense).filter(models.Expense.project_id == project.id).delete()
    db.delete(project)
    db.commit()
    return {"ok": True}


# --- OUTSOURCER ROLES API (Специализации аутсорсеров) ---
@app.get("/api/outsourcer-roles", response_model=List[schemas.OutsourcerRoleResponse])
def get_outsourcer_roles(db: Session = Depends(get_db)):
    return db.query(models.OutsourcerRole).order_by(models.OutsourcerRole.id).all()

@app.post("/api/outsourcer-roles", response_model=schemas.OutsourcerRoleResponse)
def create_outsourcer_role(data: schemas.OutsourcerRoleCreate, db: Session = Depends(get_db)):
    clean_name = data.name.strip().lower()
    existing = db.query(models.OutsourcerRole).filter(models.OutsourcerRole.name.ilike(clean_name)).first()
    if existing:
        return existing
    role = models.OutsourcerRole(name=clean_name)
    db.add(role)
    db.commit()
    db.refresh(role)
    return role

@app.put("/api/outsourcer-roles/{role_id}", response_model=schemas.OutsourcerRoleResponse)
def update_outsourcer_role(role_id: int, data: schemas.OutsourcerRoleCreate, db: Session = Depends(get_db)):
    role = db.query(models.OutsourcerRole).filter(models.OutsourcerRole.id == role_id).first()
    if not role:
        raise HTTPException(status_code=404, detail="Роль не найдена")
    role.name = data.name.strip().lower()
    db.commit()
    db.refresh(role)
    return role

@app.delete("/api/outsourcer-roles/{role_id}", dependencies=[Depends(auth_mod.require_owner)])
def delete_outsourcer_role(role_id: int, request: Request, db: Session = Depends(get_db)):
    role = db.query(models.OutsourcerRole).filter(models.OutsourcerRole.id == role_id).first()
    if not role:
        raise HTTPException(status_code=404, detail="Роль не найдена")
    db.delete(role)
    db.commit()
    return {"ok": True}


# --- OUTSOURCERS API ---
def hide_outsourcer_money(resp, request: Request):
    """Сотруднику — без ставки и сумм выплат аутсорсеру."""
    if not auth_mod.is_owner(request):
        resp.default_rate = resp.total_assigned = resp.total_paid = resp.balance_due = None
        for h in resp.projects_history or []:
            h.agreed_amount = h.paid_amount = h.debt_amount = None
    return resp


@app.get("/api/outsourcers", response_model=List[schemas.OutsourcerResponse])
def get_outsourcers(request: Request, role: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(models.Outsourcer)
    if role and role != "all":
        query = query.filter(models.Outsourcer.role.ilike(f"%{role}%"))
    outsourcers = query.order_by(models.Outsourcer.name).all()

    result = []
    for out in outsourcers:
        total_assigned = sum((po.agreed_amount or 0) for po in out.assignments)
        total_paid = sum((po.paid_amount or 0) for po in out.assignments)

        history = []
        active_count = 0
        for po in out.assignments:
            p = po.project
            if not p:
                continue
            is_work_owed = p.status in ['in_progress', 'shooting', 'editing']
            if is_work_owed:
                active_count += 1
            debt = max(0.0, (po.agreed_amount or 0) - (po.paid_amount or 0))
            history.append(schemas.OutsourcerProjectItem(
                project_id=p.id,
                project_number=p.project_number,
                client_name=p.client_name,
                client_company=p.client_company,
                work_date=p.work_date,
                role=po.role or out.role,
                project_status=p.status,
                agreed_amount=po.agreed_amount,
                paid_amount=po.paid_amount,
                debt_amount=debt,
                work_owed=is_work_owed
            ))

        resp = schemas.OutsourcerResponse.from_orm(out)
        resp.total_assigned = total_assigned
        resp.total_paid = total_paid
        resp.balance_due = max(0.0, total_assigned - total_paid)
        resp.projects_count = len(out.assignments)
        resp.active_projects_count = active_count
        resp.projects_history = history
        result.append(hide_outsourcer_money(resp, request))
    return result

@app.post("/api/outsourcers", response_model=schemas.OutsourcerResponse)
def create_outsourcer(data: schemas.OutsourcerCreate, request: Request, db: Session = Depends(get_db)):
    check_outsourcer_duplicates(db, phone=data.phone)
    out = models.Outsourcer(**data.dict())
    if not auth_mod.is_owner(request):
        out.default_rate = 0.0
    db.add(out)
    db.commit()
    db.refresh(out)
    resp = schemas.OutsourcerResponse.from_orm(out)
    resp.total_assigned = 0.0
    resp.total_paid = 0.0
    resp.balance_due = 0.0
    resp.projects_count = 0
    resp.active_projects_count = 0
    resp.projects_history = []
    return hide_outsourcer_money(resp, request)

@app.put("/api/outsourcers/{outsourcer_id}", response_model=schemas.OutsourcerResponse)
def update_outsourcer(outsourcer_id: int, data: schemas.OutsourcerUpdate, request: Request, db: Session = Depends(get_db)):
    out = db.query(models.Outsourcer).filter(models.Outsourcer.id == outsourcer_id).first()
    if not out:
        raise HTTPException(status_code=404, detail="Аутсорсер не найден")
    update_fields = data.dict(exclude_unset=True)
    if not auth_mod.is_owner(request):
        update_fields.pop("default_rate", None)
    if "phone" in update_fields:
        check_outsourcer_duplicates(db, phone=update_fields["phone"], exclude_id=outsourcer_id)
    for key, value in update_fields.items():
        setattr(out, key, value)
    db.commit()
    db.refresh(out)
    
    total_assigned = sum((po.agreed_amount or 0) for po in out.assignments)
    total_paid = sum((po.paid_amount or 0) for po in out.assignments)
    resp = schemas.OutsourcerResponse.from_orm(out)
    resp.total_assigned = total_assigned
    resp.total_paid = total_paid
    resp.balance_due = max(0.0, total_assigned - total_paid)
    resp.projects_count = len(out.assignments)
    return hide_outsourcer_money(resp, request)

@app.delete("/api/outsourcers/{outsourcer_id}", dependencies=[Depends(auth_mod.require_owner)])
def delete_outsourcer(outsourcer_id: int, request: Request, db: Session = Depends(get_db)):
    out = db.query(models.Outsourcer).filter(models.Outsourcer.id == outsourcer_id).first()
    if not out:
        raise HTTPException(status_code=404, detail="Аутсорсер не найден")
    db.delete(out)  # вместе с назначениями в проектах
    db.commit()
    return {"ok": True}


# --- EXPENSE CATEGORIES API ---
@app.get("/api/expense-categories", response_model=List[schemas.ExpenseCategoryResponse], dependencies=[Depends(auth_mod.require_owner)])
def get_expense_categories(db: Session = Depends(get_db)):
    return db.query(models.ExpenseCategory).order_by(models.ExpenseCategory.id).all()

@app.post("/api/expense-categories", response_model=schemas.ExpenseCategoryResponse, dependencies=[Depends(auth_mod.require_owner)])
def create_expense_category(data: schemas.ExpenseCategoryCreate, db: Session = Depends(get_db)):
    clean_name = data.name.strip()
    existing = db.query(models.ExpenseCategory).filter(models.ExpenseCategory.name.ilike(clean_name)).first()
    if existing:
        return existing
    cat = models.ExpenseCategory(name=clean_name)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat

@app.delete("/api/expense-categories/{category_id}", dependencies=[Depends(auth_mod.require_owner)])
def delete_expense_category(category_id: int, request: Request, db: Session = Depends(get_db)):
    cat = db.query(models.ExpenseCategory).filter(models.ExpenseCategory.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail="Категория не найдена")
    db.delete(cat)
    db.commit()
    return {"ok": True}


# --- EXPENSES API ---
@app.get("/api/expenses", response_model=List[schemas.ExpenseResponse], dependencies=[Depends(auth_mod.require_owner)])
def get_expenses(category: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(models.Expense)
    if category:
        query = query.filter(models.Expense.category == category)
    return query.order_by(desc(models.Expense.expense_date)).all()

@app.post("/api/expenses", response_model=schemas.ExpenseResponse, dependencies=[Depends(auth_mod.require_owner)])
def create_expense(data: schemas.ExpenseCreate, db: Session = Depends(get_db)):
    exp = models.Expense(**data.dict())
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return exp

@app.delete("/api/expenses/{expense_id}", dependencies=[Depends(auth_mod.require_owner)])
def delete_expense(expense_id: int, request: Request, db: Session = Depends(get_db)):
    exp = db.query(models.Expense).filter(models.Expense.id == expense_id).first()
    if not exp:
        raise HTTPException(status_code=404, detail="Затрата не найдена")
    db.delete(exp)
    db.commit()
    return {"ok": True}


# Serve React app when built
frontend_dist = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")
if os.path.exists(frontend_dist):
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="static")
