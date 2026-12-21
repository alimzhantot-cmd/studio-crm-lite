"""Самопроверка API на отдельной временной базе (рабочую не трогает):

    python backend/test_api.py

Поднимает сервер на свободном порту (по умолчанию 8799) с пустой базой, задаёт пароль руководителю
и проверяет: вход, закрытость API без входа, заказчиков, заявки (создание, перевод в проект, отказ),
проекты (журнал оплат, затраты, правило ссылки на результат), расходы, дашборд.
"""
import http.cookiejar
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("CRM_TEST_PORT", "8799"))
BASE = f"http://127.0.0.1:{PORT}"


def client():
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def call(op, method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={"Content-Type": "application/json"})
    try:
        with op.open(req) as r:
            return r.status, json.loads(r.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"null")


def main():
    tmp = tempfile.mkdtemp(prefix="crm_test_")
    db = os.path.join(tmp, "test.db")
    env = dict(os.environ, CRM_DB_PATH=db, CRM_QUIET_FIRST_RUN="1", PYTHONIOENCODING="utf-8")
    subprocess.run([sys.executable, "set_password.py", "test-pass-123"], cwd=HERE, env=env, check=True,
                   stdout=subprocess.DEVNULL)
    srv = subprocess.Popen([sys.executable, "-m", "uvicorn", "main:app", "--port", str(PORT)], cwd=HERE, env=env,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8")
    try:
        anon, c = client(), client()
        for _ in range(60):
            try:
                call(anon, "GET", "/api/auth/me")
                break
            except Exception:
                time.sleep(0.5)

        assert call(anon, "GET", "/api/projects")[0] == 401, "API без входа должно быть закрыто"
        assert call(anon, "POST", "/api/auth/login", {"username": "admin", "password": "wrong-pass"})[0] == 401
        st, me = call(c, "POST", "/api/auth/login", {"username": "admin", "password": "test-pass-123"})
        assert st == 200 and me["role"] == "owner", (st, me)

        # Заказчик и защита от дублей по телефону
        st, cust = call(c, "POST", "/api/customers", {"name": "Тестовый заказчик", "company": "Тест Компания", "phone": "+7 700 000 00 99"})
        assert st == 200, cust
        assert call(c, "POST", "/api/customers", {"name": "Дубль", "phone": "87000000099"})[0] == 409

        # Заявка → проект
        st, lead = call(c, "POST", "/api/leads", {"client_name": "Тестовый заказчик", "phone": "+7 700 000 00 99",
                                                  "service_type": "Видео", "status": "new", "estimated_budget": 100000})
        assert st == 200 and lead["customer_id"] == cust["id"], lead
        st, proj = call(c, "POST", f"/api/leads/{lead['id']}/convert", {"total_price": 120000})
        assert st == 200 and proj["project_number"].startswith("PR-"), proj
        assert call(c, "POST", f"/api/leads/{lead['id']}/convert", {})[0] == 409, "второй проект по заявке не создаётся"

        # Отказ по другой заявке
        st, lead2 = call(c, "POST", "/api/leads", {"client_name": "Отказник", "status": "new"})
        st, r = call(c, "PUT", f"/api/leads/{lead2['id']}", {"status": "rejected", "rejection_reason": "Дорого"})
        assert st == 200 and r["status"] == "rejected", r

        # Журнал оплат
        st, pay = call(c, "POST", f"/api/projects/{proj['id']}/payments", {"amount": 50000, "method": "Наличные"})
        assert st == 200 and pay["total_paid"] == 50000 and pay["payment_status"] == "prepaid", pay
        st, pay = call(c, "POST", f"/api/projects/{proj['id']}/payments", {"amount": 70000})
        assert pay["payment_status"] == "paid", pay
        st, pay = call(c, "DELETE", f"/api/projects/{proj['id']}/payments/{pay['payments'][-1]['id']}")
        assert st == 200 and pay["total_paid"] == 50000, pay

        # Затраты проекта и правило ссылки на результат
        st, p2 = call(c, "PUT", f"/api/projects/{proj['id']}", {"work_date": "2026-11-10",
                      "project_expenses": [{"category": "Трансфер", "amount": 20000}]})
        assert st == 200, p2
        st, exps = call(c, "GET", "/api/expenses")
        assert any(e["project_id"] == proj["id"] and e["amount"] == 20000 for e in exps), exps
        st, r = call(c, "PUT", f"/api/projects/{proj['id']}", {"status": "completed"})
        assert st == 400, "без ссылки на результат закрыть нельзя"
        st, r = call(c, "PUT", f"/api/projects/{proj['id']}", {"status": "completed", "result_link": "https://example.com/result"})
        assert st == 200 and r["status"] == "completed", r
        st, chk = call(c, "GET", f"/api/projects/{proj['id']}/close-check")
        assert st == 200 and chk["can_close"], chk

        # Расходы и дашборд
        st, e = call(c, "POST", "/api/expenses", {"category": "Прочее", "title": "Канцелярия", "amount": 5000, "expense_date": "2026-11-15"})
        assert st == 200, e
        st, d = call(c, "GET", "/api/dashboard?period=range&date_from=2026-11-01&date_to=2026-11-30")
        assert st == 200 and d["total_revenue"] == 120000, d
        assert abs((d["cash_in_hand"] + d["cash_expected"]) - d["net_profit"]) < 0.01, d
        for path in ("/api/customers", "/api/leads", "/api/projects", "/api/outsourcers", "/api/expense-categories",
                     "/api/lead-sources", "/api/outsourcer-roles", "/api/dashboard?period=year"):
            assert call(c, "GET", path)[0] == 200, path

        # Удаление проекта убирает и его затраты
        assert call(c, "DELETE", f"/api/projects/{proj['id']}")[0] == 200
        st, exps = call(c, "GET", "/api/expenses")
        assert not any(e["project_id"] == proj["id"] for e in exps), exps
        print("OK: все проверки пройдены")
    finally:
        srv.terminate()
        try:
            out = srv.communicate(timeout=10)[0]
        except Exception:
            out = ""
        if "Traceback" in (out or ""):
            print(out)
            raise SystemExit("В логе сервера есть трейсбек")
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
