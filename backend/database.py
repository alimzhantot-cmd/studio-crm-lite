import os
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, declarative_base

# CRM_DB_PATH — путь к базе (например, для проверок на отдельной копии); по умолчанию backend/studio_crm.db
DB_PATH = os.environ.get("CRM_DB_PATH") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "studio_crm.db")
DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False, "timeout": 5})


# WAL — читатели не ждут писателя; busy_timeout — при занятой базе ждать до 5 с, а не падать «database is locked».
@event.listens_for(engine, "connect")
def _sqlite_pragmas(dbapi_conn, _rec):
    cur = dbapi_conn.cursor()
    try:
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA busy_timeout=5000")
    except Exception as e:
        print(f"[db] PRAGMA: {e!r}", flush=True)
    finally:
        cur.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
