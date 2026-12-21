"""«Сегодня» и «сейчас» в часовом поясе студии — для бизнес-логики (даты проектов, оплат, периоды дашборда).

Сервер может работать в UTC, поэтому date.today() может дать вчерашнюю дату.
Часовой пояс задаётся переменной CRM_TZ (например, "Europe/Moscow"); если база часовых поясов
недоступна — фиксированный сдвиг CRM_UTC_OFFSET часов (по умолчанию +5).
"""
import os
from datetime import date, datetime, timedelta, timezone

_OFFSET = timezone(timedelta(hours=float(os.environ.get("CRM_UTC_OFFSET", "5"))))
try:
    from zoneinfo import ZoneInfo
    LOCAL_TZ = ZoneInfo(os.environ["CRM_TZ"]) if os.environ.get("CRM_TZ") else _OFFSET
except Exception:  # нет tzdata или неверное имя пояса
    LOCAL_TZ = _OFFSET


def local_now() -> datetime:
    """Текущее время в поясе студии без tzinfo (как остальные datetime в базе)."""
    return datetime.now(LOCAL_TZ).replace(tzinfo=None)


def local_today() -> date:
    return datetime.now(LOCAL_TZ).date()
