"""Демо-данные для знакомства с CRM: вымышленные заказчики, заявки, проекты, оплаты, исполнители и расходы.

    python backend/seed_demo.py           — заполнить пустую базу
    python backend/seed_demo.py --force   — добавить демо-данные, даже если в базе уже что-то есть

Все имена, компании и телефоны выдуманы (телефоны вида +7 700 000 00 NN).
Если пользователей ещё нет — создаётся руководитель admin со случайным паролем (печатается один раз).
Даты считаются от сегодняшнего дня, поэтому дашборд всегда выглядит «живым».
"""
import datetime as _dt
import os
import random
import sys
from datetime import timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import main  # noqa: E402,F401  — создаёт таблицы, справочники и руководителя (если его нет)
import models  # noqa: E402
from database import SessionLocal  # noqa: E402
from clock import local_today  # noqa: E402

random.seed(42)
TODAY = local_today()


def d(days_ago: int):
    return TODAY - timedelta(days=days_ago)


def phone(n: int) -> str:
    return f"+7 700 000 00 {n:02d}"


CUSTOMERS = [
    # name, company, type, city, source
    ("Анна Сергеева", "ТОО «Северный ветер»", "legal", "Город А", "Instagram"),
    ("Игорь Литвинов", "ТОО «Горный край»", "legal", "Город А", "Рекомендации / Сарафан"),
    ("Мария Ковалёва", "ИП «Ковалёва М.»", "legal", "Город Б", "WhatsApp"),
    ("Дмитрий Орлов", "АО «Пример Групп»", "legal", "Город А", "Сайт"),
    ("Елена Ким", "ТОО «Светлый дом»", "legal", "Город В", "Звонок"),
    ("Тимур Ахметов", "ТОО «Тестовая кофейня»", "legal", "Город А", "Instagram"),
    ("Ольга Белова", None, "physical", "Город Б", "Рекомендации / Сарафан"),
    ("Сергей Миронов", "ТОО «Демо Моторс»", "legal", "Город А", "Сайт"),
    ("Алия Нурланова", "ИП «Студия красоты Лотос»", "legal", "Город В", "WhatsApp"),
    ("Павел Громов", None, "physical", "Город А", "Другое"),
    ("Наталья Фролова", "ТОО «Образец Девелопмент»", "legal", "Город А", "Звонок"),
    ("Руслан Тагиров", "ТОО «Фитнес Плюс»", "legal", "Город Б", "Instagram"),
]

OUTSOURCERS = [
    ("Артём Волков", "видеограф", "смена", 60000),
    ("Карина Ли", "фотограф", "смена", 50000),
    ("Никита Зайцев", "монтажер", "час", 8000),
    ("Глеб Соколов", "пилот дрона", "смена", 45000),
    ("Вера Полякова", "мобилограф", "смена", 35000),
    ("Максим Егоров", "звукорежиссер", "час", 7000),
]

SERVICES = ["Рекламный ролик", "Фотосъёмка", "Съёмка мероприятия", "Контент для соцсетей", "Аэросъёмка", "Интервью"]


def main_seed(force: bool = False):
    db = SessionLocal()
    try:
        if not force and (db.query(models.Customer).count() or db.query(models.Lead).count()):
            print("В базе уже есть данные — демо не добавлено. Запустите с --force, чтобы добавить всё равно.")
            return

        customers = []
        for i, (name, company, ctype, city, source) in enumerate(CUSTOMERS, start=1):
            form, short = (company.split(" ", 1) if company else (None, None))
            c = models.Customer(name=name, company=short.strip("«»") if short else None, phone=phone(i),
                                customer_type=ctype, city=city, source=source, email=f"client{i:02d}@example.com",
                                notes="Демо-заказчик" if i % 3 == 0 else None, legal_form=form)
            db.add(c)
            customers.append(c)
        db.flush()

        outs = []
        for i, (name, role, rate_type, rate) in enumerate(OUTSOURCERS, start=30):
            o = models.Outsourcer(name=name, role=role, rate_type=rate_type, default_rate=rate, phone=phone(i),
                                  portfolio_url="https://example.com/portfolio", is_active=True)
            db.add(o)
            outs.append(o)
        db.flush()

        # --- Проекты (каждый со своей заявкой в воронке) ---
        # (заказчик, услуга, статус проекта, дней назад съёмка, цена, оплачено долей, исполнители [(idx, сумма, выплачено)], затраты [(категория, сумма)])
        projects_plan = [
            (0, "Рекламный ролик", "completed", 40, 850000, 1.0, [(0, 180000, 180000), (2, 90000, 90000)], [("Трансфер", 25000)]),
            (1, "Съёмка мероприятия", "completed", 25, 420000, 1.0, [(0, 120000, 120000), (1, 80000, 80000)], [("Прочее", 15000)]),
            (3, "Аэросъёмка", "delivered", 12, 300000, 0.5, [(3, 90000, 45000)], [("Трансфер", 18000)]),
            (5, "Контент для соцсетей", "editing", 6, 260000, 0.5, [(4, 70000, 0), (2, 40000, 0)], []),
            (7, "Рекламный ролик", "shooting", 2, 1200000, 0.3, [(0, 240000, 0), (3, 90000, 0), (5, 50000, 0)], [("Трансфер", 30000)]),
            (8, "Фотосъёмка", "in_progress", -5, 150000, 0.0, [(1, 50000, 0)], []),
            (10, "Интервью", "in_progress", -10, 380000, 0.5, [(0, 100000, 0), (5, 35000, 0)], []),
        ]
        year_counter = {}
        for ci, service, status, ago, price, paid_share, team, costs in projects_plan:
            c = customers[ci]
            work_date = d(ago)
            lead_status = {"completed": "completed", "delivered": "review"}.get(status, "in_progress")
            lead = models.Lead(client_name=c.name, phone=c.phone, company=c.company, service_type=service,
                               description=f"{service}: демо-заявка", status=lead_status, source=c.source or "WhatsApp",
                               estimated_budget=price, customer_id=c.id,
                               result_link="https://example.com/result" if status in ("completed", "delivered") else None)
            lead.created_at = lead.updated_at = lead.status_changed_at = \
                _dt.datetime.combine(work_date - timedelta(days=10), _dt.time(11, 0))
            db.add(lead)
            db.flush()
            year_counter[work_date.year] = year_counter.get(work_date.year, 0) + 1
            p = models.Project(
                project_number=f"PR-{work_date.year}-{year_counter[work_date.year]:03d}",
                client_name=c.name, client_contact=c.phone, client_company=c.company,
                description=f"{service} для «{c.company or c.name}»", service_type=service, status=status,
                work_date=work_date, deadline=work_date + timedelta(days=10),
                work_time_start="10:00", work_time_end="18:00", location="Город А, ул. Примерная, 1",
                total_price=price, total_paid=0.0, payment_method="Безнал",
                result_link=lead.result_link, customer_id=c.id, lead_id=lead.id,
            )
            db.add(p)
            db.flush()
            out_total = 0.0
            for oi, agreed, paid in team:
                db.add(models.ProjectOutsourcer(project_id=p.id, outsourcer_id=outs[oi].id, role=outs[oi].role,
                                                agreed_amount=agreed, paid_amount=paid,
                                                status="paid" if paid >= agreed else "assigned"))
                out_total += agreed
            p.outsource_cost = out_total
            for cat, amount in costs:
                db.add(models.Expense(category=cat, title=f"{cat} — {p.project_number}", amount=amount,
                                      expense_date=work_date, project_id=p.id))
            # Оплаты: предоплата и (если полностью) остаток
            paid_total = round(price * paid_share)
            if paid_total > 0:
                first = paid_total if paid_share < 1 else round(price * 0.5)
                db.add(models.ProjectPayment(project_id=p.id, paid_at=work_date - timedelta(days=5), amount=first,
                                             method="Безнал", comment="Предоплата", created_by="Руководитель"))
                if paid_total > first:
                    db.add(models.ProjectPayment(project_id=p.id, paid_at=work_date + timedelta(days=3),
                                                 amount=paid_total - first, method="Карта", comment="Остаток",
                                                 created_by="Руководитель"))
            p.total_paid = paid_total
            p.payment_date = work_date if paid_total else None
            p.payment_status = "paid" if paid_total >= price else ("prepaid" if paid_total > 0 else "pending")

        # --- Заявки без проекта: новые, КП, отказы ---
        open_leads = [
            (2, "Фотосъёмка", "new", 1, 120000, None),
            (4, "Контент для соцсетей", "new", 2, 200000, None),
            (6, "Фотосъёмка", "new", 0, 60000, None),
            (9, "Съёмка мероприятия", "kp_sent", 4, 350000, None),
            (11, "Рекламный ролик", "kp_sent", 7, 900000, None),
            (2, "Интервью", "rejected", 20, 150000, "Дорого"),
            (6, "Аэросъёмка", "rejected", 35, 100000, "Не отвечает на связь"),
        ]
        for ci, service, status, ago, budget, reason in open_leads:
            c = customers[ci]
            l = models.Lead(client_name=c.name, phone=c.phone, company=c.company, service_type=service,
                            description=f"Хочет: {service.lower()}. Сроки обсуждаются.", status=status,
                            source=c.source or "WhatsApp", estimated_budget=budget, customer_id=c.id,
                            rejection_reason=reason)
            l.created_at = l.updated_at = l.status_changed_at = _dt.datetime.combine(d(ago), _dt.time(10, 30))
            db.add(l)

        # --- Постоянные и разовые расходы студии за последние месяцы ---
        for m in range(0, 4):
            day = d(m * 30 + 3)
            db.add(models.Expense(category="Аренда офиса", title="Аренда офиса", amount=180000, expense_date=day, is_constant=True))
            db.add(models.Expense(category="Интернет", title="Интернет и связь", amount=15000, expense_date=day, is_constant=True))
            db.add(models.Expense(category="Маркетинг", title="Реклама в соцсетях", amount=random.choice([60000, 80000, 100000]),
                                  expense_date=d(m * 30 + 10)))
        db.add(models.Expense(category="Прочее", title="Карта памяти и аккумуляторы", amount=42000, expense_date=d(8)))

        db.commit()
        print(f"Готово: заказчиков {len(customers)}, исполнителей {len(outs)}, проектов {len(projects_plan)}, "
              f"заявок {len(projects_plan) + len(open_leads)}.")
    finally:
        db.close()


if __name__ == "__main__":
    main_seed(force="--force" in sys.argv)
