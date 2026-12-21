"""Задать новый пароль руководителю (или создать его, если базы ещё нет).

    python backend/set_password.py               — случайный пароль, будет напечатан
    python backend/set_password.py МойПароль123  — свой пароль (не короче 8 символов)
    python backend/set_password.py МойПароль123 --user admin
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["CRM_QUIET_FIRST_RUN"] = "1"

import auth  # noqa: E402

args = [a for a in sys.argv[1:] if not a.startswith("--")]
user = "admin"
if "--user" in sys.argv:
    user = sys.argv[sys.argv.index("--user") + 1].strip().lower()
    args = [a for a in args if a != user]
pwd = args[0] if args else None
if pwd is not None and len(pwd) < 8:
    sys.exit("Пароль — не короче 8 символов")
pwd = auth.create_owner(user, pwd)
print(f"Готово. Логин: {user}, пароль: {pwd}")
print("Все прежние сессии этого пользователя закрыты.")
