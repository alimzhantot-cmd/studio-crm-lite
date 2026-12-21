from datetime import datetime, date
from sqlalchemy import Column, Integer, String, Float, Text, Boolean, Date, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from database import Base

class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    company = Column(String(255), nullable=True)
    phone = Column(String(100), nullable=True)
    telegram = Column(String(100), nullable=True)
    email = Column(String(150), nullable=True)
    bin_iin = Column(String(50), nullable=True)
    bank_account = Column(String(100), nullable=True)
    bik = Column(String(50), nullable=True)
    address = Column(Text, nullable=True)
    city = Column(String(100), nullable=True)             # Город
    source = Column(String(100), nullable=True)           # Откуда пришёл (Instagram, WhatsApp, сайт, рекомендации...)
    notes = Column(Text, nullable=True)
    
    # Extended Legal Requisites (Kazakhstan standards)
    customer_type = Column(String(20), default="legal")    # 'legal' (Юрлицо/ИП) или 'physical' (Физлицо)
    legal_form = Column(String(50), nullable=True)         # ТОО, ИП, АО, ОО, без формы
    kbe = Column(String(10), nullable=True)                # Кбе (Код бенефициара: 17, 19)
    bank_name = Column(String(255), nullable=True)         # Банк
    signer_name = Column(String(255), nullable=True)       # Руководитель (для АВР «Принял»)
    signer_position = Column(String(100), default="Директор") # Должность руководителя
    default_contract = Column(String(255), nullable=True)  # Договор по умолчанию (№, дата)

    # Physical person extra fields
    instagram = Column(String(100), nullable=True)         # Instagram физлица
    doc_number = Column(String(100), nullable=True)        # № уд. личности / паспорта (для договоров с физлицами)

    contact_persons = Column(Text, nullable=True) # JSON string: list of contact persons / representatives
    created_at = Column(DateTime, default=datetime.utcnow)

    projects = relationship("Project", back_populates="customer")
    leads = relationship("Lead", back_populates="customer")


class Lead(Base):
    __tablename__ = "leads"

    id = Column(Integer, primary_key=True, index=True)
    client_name = Column(String(255), nullable=False)
    phone = Column(String(100), nullable=True)
    company = Column(String(255), nullable=True)
    description = Column(Text, nullable=True)
    service_type = Column(String(100), nullable=True)
    status = Column(String(50), default="new") # new, kp_sent, in_progress, completed, rejected
    estimated_budget = Column(Float, default=0.0)
    rejection_reason = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    
    # Source & Client website
    source = Column(String(100), default="WhatsApp") # WhatsApp, Звонок, Сайт, Рекомендации, etc.
    client_website = Column(String(255), nullable=True) # Ссылка на сайт заказчика / инстаграм

    # Document & Result links
    kp_document_name = Column(String(255), nullable=True)
    kp_text = Column(Text, nullable=True)
    kp_file_url = Column(String(500), nullable=True)
    result_link = Column(Text, nullable=True)

    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=True)
    merged_into_id = Column(Integer, nullable=True)  # заявка слита в другую (скрыта из списков)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    status_changed_at = Column(DateTime, nullable=True)  # когда сменился статус (любая реальная смена; при создании — момент создания)

    customer = relationship("Customer", back_populates="leads")
    projects = relationship("Project", back_populates="lead")


class LeadSource(Base):
    __tablename__ = "lead_sources"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)


class OutsourcerRole(Base):
    __tablename__ = "outsourcer_roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)


class Outsourcer(Base):
    __tablename__ = "outsourcers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    phone = Column(String(100), nullable=True)
    telegram = Column(String(100), nullable=True)
    role = Column(String(100), nullable=False)
    extra_roles = Column(String(500), nullable=True)  # дополнительные специализации через запятую
    rate_type = Column(String(50), default="час")
    default_rate = Column(Float, default=0.0)
    agreement_terms = Column(Text, nullable=True)
    portfolio_url = Column(Text, nullable=True)
    
    # Additional links for client pitching
    website_url = Column(String(255), nullable=True)
    instagram_url = Column(String(255), nullable=True)
    extra_links = Column(Text, nullable=True)

    notes = Column(Text, nullable=True)
    is_active = Column(Boolean, default=True)
    email = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    assignments = relationship("ProjectOutsourcer", back_populates="outsourcer", cascade="all, delete-orphan")


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    project_number = Column(String(50), nullable=True, index=True)
    client_name = Column(String(255), nullable=False)
    client_contact = Column(String(100), nullable=True)
    client_company = Column(String(255), nullable=True)
    description = Column(Text, nullable=True)
    service_type = Column(String(100), nullable=True)
    
    status = Column(String(50), default="in_progress")
    work_date = Column(Date, nullable=True)
    deadline = Column(Date, nullable=True)
    work_time_start = Column(String(5), nullable=True)  # ЧЧ:ММ
    work_time_end = Column(String(5), nullable=True)
    location = Column(String(500), nullable=True)  # адрес / место проведения работ

    total_price = Column(Float, default=0.0)
    total_paid = Column(Float, default=0.0)
    
    payment_status = Column(String(50), default="pending")
    payment_method = Column(String(100), default="РС")
    payment_date = Column(Date, nullable=True)

    outsource_cost = Column(Float, default=0.0)
    org_cost = Column(Float, default=0.0)
    transfer_cost = Column(Float, default=0.0)
    transfer_extra = Column(Float, default=0.0)

    # Documents used for this project
    kp_document_name = Column(String(255), nullable=True) # Использованное КП

    # Finished files link
    result_link = Column(Text, nullable=True)

    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=True)
    lead_id = Column(Integer, ForeignKey("leads.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    @property
    def debt_amount(self):
        return max(0.0, (self.total_price or 0.0) - (self.total_paid or 0.0))

    customer = relationship("Customer", back_populates="projects")
    lead = relationship("Lead", back_populates="projects")
    outsourcers = relationship("ProjectOutsourcer", back_populates="project", cascade="all, delete-orphan")
    expenses = relationship("Expense", back_populates="project")
    payments = relationship("ProjectPayment", order_by="ProjectPayment.paid_at, ProjectPayment.id", cascade="all, delete-orphan")


class ProjectPayment(Base):
    """Журнал оплат заказчика по проекту. projects.total_paid = сумма журнала."""
    __tablename__ = "project_payments"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False, index=True)
    paid_at = Column(Date, default=date.today)
    amount = Column(Float, default=0.0)
    method = Column(String(100), nullable=True)
    comment = Column(String(500), nullable=True)
    created_by = Column(String(100), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ProjectOutsourcer(Base):
    __tablename__ = "project_outsourcers"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    outsourcer_id = Column(Integer, ForeignKey("outsourcers.id"), nullable=False)
    role = Column(String(100), nullable=True)
    agreed_amount = Column(Float, default=0.0)
    paid_amount = Column(Float, default=0.0)
    status = Column(String(50), default="assigned")
    notes = Column(Text, nullable=True)

    project = relationship("Project", back_populates="outsourcers")
    outsourcer = relationship("Outsourcer", back_populates="assignments")


class ExpenseCategory(Base):
    __tablename__ = "expense_categories"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), unique=True, nullable=False)


class Expense(Base):
    __tablename__ = "expenses"

    id = Column(Integer, primary_key=True, index=True)
    category = Column(String(100), nullable=False)
    is_constant = Column(Boolean, default=False)
    title = Column(String(255), nullable=False)
    amount = Column(Float, default=0.0)
    expense_date = Column(Date, default=date.today)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    project = relationship("Project", back_populates="expenses")


from sqlalchemy import event as _event


from sqlalchemy.orm.base import NO_VALUE as _NO_VALUE, NEVER_SET as _NEVER_SET


@_event.listens_for(Lead.status, "set", active_history=True)
def _lead_status_changed(target, value, oldvalue, initiator):
    """Любая реальная смена статуса — дата смены. active_history — старое значение загружается
    даже у «просроченного» после commit объекта, поэтому повторная запись того же статуса сменой не считается."""
    if oldvalue is None or oldvalue is _NO_VALUE or oldvalue is _NEVER_SET:
        if target.status_changed_at is None:  # новая заявка: точка отсчёта — создание
            target.status_changed_at = datetime.utcnow()
        return
    if value != oldvalue:
        target.status_changed_at = datetime.utcnow()
