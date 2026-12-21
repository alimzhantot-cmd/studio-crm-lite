"""Вход и сессии Studio CRM.

Один пользователь — руководитель (роль 'owner'). Сессия — случайный токен в httpOnly cookie,
в базе хранится только его sha256. Пароли — pbkdf2-sha256, 200 000 итераций.
"""
import hashlib
import hmac
import os
import secrets
import time
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response
from sqlalchemy import Boolean, Column, DateTime, Integer, String
from sqlalchemy.orm import Session

from database import Base, SessionLocal, engine, get_db

COOKIE = "crm_session"
SESSION_DAYS = 30
# Пути /api, доступные без входа
PUBLIC_API = ("/api/auth/login", "/api/auth/me", "/api/auth/logout")

router = APIRouter(prefix="/api/auth", tags=["auth"])


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    display_name = Column(String(120), nullable=False)
    role = Column(String(32), nullable=False, default="owner")
    password_hash = Column(String(256), nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class UserSession(Base):
    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True)
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    user_id = Column(Integer, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 200_000)
    return f"{salt}$200000${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    parts = stored.split("$")
    if len(parts) == 2:  # старый формат salt$hex, 100 000 итераций
        salt, iters, hex_hash = parts[0], 100_000, parts[1]
    elif len(parts) == 3:
        salt, iters, hex_hash = parts[0], int(parts[1]), parts[2]
    else:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iters)
    return hmac.compare_digest(dk.hex(), hex_hash)


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def user_dict(u: User) -> dict:
    return {"id": u.id, "username": u.username, "display_name": u.display_name,
            "role": u.role, "is_active": bool(u.is_active)}


def user_from_request(request: Request, db: Session) -> Optional[User]:
    # Режим демо без входа: только если задана CRM_NO_LOGIN=1 и запрос идёт с этого же компьютера.
    # По умолчанию выключен. Не включайте на сервере, доступном из интернета.
    if os.environ.get("CRM_NO_LOGIN") == "1" and request.client and request.client.host in ("127.0.0.1", "::1"):
        return db.query(User).filter(User.is_active == True).order_by(User.id).first()  # noqa: E712
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    s = db.query(UserSession).filter(UserSession.token_hash == _token_hash(token)).first()
    if not s or s.expires_at < datetime.utcnow():
        return None
    u = db.query(User).filter(User.id == s.user_id).first()
    return u if u and u.is_active else None


# --- Зависимости FastAPI ---
def require_user(request: Request, db: Session = Depends(get_db)):
    """Вешается на всё приложение: закрывает /api/* кроме входа и вебхука."""
    path = request.url.path
    if not path.startswith("/api/") or path.startswith(PUBLIC_API):
        return
    u = user_from_request(request, db)
    if not u:
        raise HTTPException(status_code=401, detail="Нужно войти")
    request.state.user = user_dict(u)


def is_owner(request: Request) -> bool:
    u = getattr(request.state, "user", None)
    return bool(u and u["role"] == "owner")


def current_login(request: Request) -> Optional[str]:
    u = getattr(request.state, "user", None)
    return (u.get("display_name") or u.get("username")) if u else None


def require_owner(request: Request):
    if not is_owner(request):
        raise HTTPException(status_code=403, detail="Доступно только руководителю")


# --- Лимит попыток входа (в памяти процесса) ---
# Блокировка по связке «логин + адрес» (чужой адрес не может заблокировать вход владельцу) и общий лимит на адрес.
# Адрес — только request.client.host: за nginx его подставляет uvicorn --proxy-headers --forwarded-allow-ips=127.0.0.1,
# заголовку X-Forwarded-For в коде не доверяем.
_FAILS: dict = {}
FAIL_WINDOW = 15 * 60
LIMITS = {"ui": 5, "ip": 20}  # неудач за 15 минут на логин+адрес / на адрес
MAX_FAIL_KEYS = 10_000
# Для несуществующего логина всё равно считаем pbkdf2 — время ответа одинаковое
_DUMMY_HASH = hash_password(secrets.token_hex(16))


def _recent(key: str) -> list:
    now = time.time()
    _FAILS[key] = [t for t in _FAILS.get(key, []) if now - t < FAIL_WINDOW]
    return _FAILS[key]


def _prune():
    """Не даём словарю расти бесконечно: убираем устаревшие записи, при переполнении — самые старые."""
    if len(_FAILS) <= MAX_FAIL_KEYS:
        return
    now = time.time()
    for k in [k for k, v in _FAILS.items() if not v or now - v[-1] >= FAIL_WINDOW]:
        _FAILS.pop(k, None)
    if len(_FAILS) > MAX_FAIL_KEYS:
        for k, _ in sorted(_FAILS.items(), key=lambda kv: kv[1][-1] if kv[1] else 0)[: len(_FAILS) - MAX_FAIL_KEYS]:
            _FAILS.pop(k, None)


def _ui(username: str, ip: str) -> str:
    return f"ui:{username}|{ip}"


def _blocked(username: str, ip: str) -> bool:
    blocked = len(_recent(_ui(username, ip))) >= LIMITS["ui"] or len(_recent(f"ip:{ip}")) >= LIMITS["ip"]
    if not _FAILS.get(_ui(username, ip)):
        _FAILS.pop(_ui(username, ip), None)
    if not _FAILS.get(f"ip:{ip}"):
        _FAILS.pop(f"ip:{ip}", None)
    return blocked


def _fail(username: str, ip: str):
    _recent(_ui(username, ip)).append(time.time())
    _recent(f"ip:{ip}").append(time.time())
    _prune()


# --- Первый запуск ---
def create_owner(username: str = "admin", password: Optional[str] = None) -> str:
    """Создаёт руководителя (или задаёт ему новый пароль, если логин уже есть). Возвращает пароль."""
    pwd = password or secrets.token_urlsafe(9)
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.username == username).first()
        if u:
            u.password_hash = hash_password(pwd)
            u.is_active = True
            db.query(UserSession).filter(UserSession.user_id == u.id).delete()
        else:
            db.add(User(username=username, display_name="Руководитель", role="owner",
                        password_hash=hash_password(pwd), is_active=True))
        db.commit()
    finally:
        db.close()
    return pwd


def init_auth_db():
    """Таблицы входа. Если пользователей ещё нет — создаётся admin со случайным паролем,
    пароль печатается в консоль один раз (в файлы и логи не пишется)."""
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        empty = db.query(User).count() == 0
        db.query(UserSession).filter(UserSession.expires_at < datetime.utcnow()).delete()
        db.commit()
    finally:
        db.close()
    if empty and not os.environ.get("CRM_QUIET_FIRST_RUN"):
        pwd = create_owner("admin")
        print("=" * 60, flush=True)
        print(f"[auth] Создан руководитель: логин admin, пароль {pwd}", flush=True)
        print("[auth] Пароль показан один раз. Сменить: python backend/set_password.py", flush=True)
        print("=" * 60, flush=True)


init_auth_db()


def cookie_secure(request: Request) -> bool:
    """Secure-cookie при https (за nginx схему передаёт --proxy-headers) или CRM_COOKIE_SECURE=1; на http://localhost — нет."""
    return request.url.scheme == "https" or os.environ.get("CRM_COOKIE_SECURE") == "1"


# --- Чистка просроченных сессий: при входе, не чаще раза в сутки ---
_LAST_SESSION_CLEANUP = [0.0]


def cleanup_sessions(db: Session, force: bool = False):
    now = time.time()
    if not force and now - _LAST_SESSION_CLEANUP[0] < 86400:
        return
    _LAST_SESSION_CLEANUP[0] = now
    try:
        db.query(UserSession).filter(UserSession.expires_at < datetime.utcnow()).delete()
        db.commit()
    except Exception as e:
        db.rollback()
        print(f"[auth] чистка сессий: {e!r}", flush=True)


# --- Вход / выход ---
@router.post("/login")
def login(request: Request, response: Response, payload: dict = Body(...), db: Session = Depends(get_db)):
    username = str(payload.get("username") or "").strip().lower()
    password = str(payload.get("password") or "")
    ip = request.client.host if request.client else "?"
    if _blocked(username, ip):
        raise HTTPException(status_code=429, detail="Слишком много попыток. Подождите 15 минут.")
    if len(username) > 64 or len(password) > 256:
        _fail(username[:64], ip)
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")
    user = db.query(User).filter(User.username == username).first()
    ok = verify_password(password, user.password_hash if user else _DUMMY_HASH)
    if not user or not user.is_active or not ok:
        _fail(username, ip)
        raise HTTPException(status_code=401, detail="Неверный логин или пароль")
    _FAILS.pop(_ui(username, ip), None)
    cleanup_sessions(db)
    token = secrets.token_urlsafe(32)
    db.add(UserSession(token_hash=_token_hash(token), user_id=user.id,
                       expires_at=datetime.utcnow() + timedelta(days=SESSION_DAYS)))
    db.commit()
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax", path="/",
                        secure=cookie_secure(request))
    return user_dict(user)


@router.post("/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = request.cookies.get(COOKIE)
    if token:
        db.query(UserSession).filter(UserSession.token_hash == _token_hash(token)).delete()
        db.commit()
    response.delete_cookie(COOKIE, path="/", secure=cookie_secure(request), httponly=True, samesite="lax")
    return {"ok": True}


@router.get("/me")
def get_me(request: Request, db: Session = Depends(get_db)):
    u = user_from_request(request, db)
    if not u:
        raise HTTPException(status_code=401, detail="Нужно войти")
    return user_dict(u)


# --- Смена пароля ---
def _check_password(pwd: str) -> str:
    pwd = str(pwd or "")
    if len(pwd) < 8:
        raise HTTPException(status_code=400, detail="Пароль — не короче 8 символов")
    if len(pwd) > 256:
        raise HTTPException(status_code=400, detail="Пароль — не длиннее 256 символов")
    return pwd


@router.put("/me/password")
def change_my_password(request: Request, payload: dict = Body(...), db: Session = Depends(get_db)):
    """Смена своего пароля: старый + новый (от 8 символов). Остальные сессии пользователя закрываются, текущая остаётся.
    Путь начинается с /api/auth/me (публичный префикс), поэтому вход проверяется здесь."""
    u = user_from_request(request, db)
    if not u:
        raise HTTPException(status_code=401, detail="Нужно войти")
    ip = request.client.host if request.client else "?"
    if _blocked(u.username, ip):
        raise HTTPException(status_code=429, detail="Слишком много попыток. Подождите 15 минут.")
    old = str(payload.get("old_password") or "")
    if len(old) > 256 or not verify_password(old, u.password_hash):
        _fail(u.username, ip)
        raise HTTPException(status_code=400, detail="Текущий пароль указан неверно")
    new = _check_password(payload.get("new_password"))
    if new == old:
        raise HTTPException(status_code=400, detail="Новый пароль совпадает с текущим")
    u.password_hash = hash_password(new)
    current = _token_hash(request.cookies.get(COOKIE) or "")
    db.query(UserSession).filter(UserSession.user_id == u.id, UserSession.token_hash != current).delete()
    db.commit()
    return {"ok": True}
