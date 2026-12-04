"""Traduce formatos productivos y aprovisiona Colbeef-Ops local.

La base productiva se consulta en modo de solo lectura. Sin ``--apply`` no se
modifica WorkColbeef ni la base local de Colbeef-Ops.
"""

from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import os
import sqlite3
import time
from pathlib import Path
from urllib.request import Request, urlopen

import pymysql


ROOT = Path(__file__).resolve().parents[1]
PORTAL_DB = ROOT / "laravel" / "database" / "database.sqlite"
PORTAL_ENV = ROOT / "laravel" / ".env"
CONFIRMATION = "APLICAR-COLBEEF-OPS-FORMATOS-LOCALES"
LOCAL_URL = "http://127.0.0.1:3001/api/internal/workcolbeef/users/sync"


def dotenv(path: Path) -> dict[str, str]:
    result: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            result[key.strip()] = value.strip().strip("'\"")
    return result


def mysql(database: str, *, production: bool):
    user = (
        os.getenv("COLBEEF_OPS_PRODUCTION_DB_USER", "")
        if production
        else "root"
    )
    password = (
        os.getenv("COLBEEF_OPS_PRODUCTION_DB_PASSWORD", "")
        if production
        else "root"
    )
    if production and not user:
        raise RuntimeError("Falta COLBEEF_OPS_PRODUCTION_DB_USER.")
    return pymysql.connect(
        host="192.168.20.205" if production else "127.0.0.1",
        port=3306 if production else 3307,
        user=user,
        password=password,
        database=database,
        cursorclass=pymysql.cursors.DictCursor,
        connect_timeout=5,
        autocommit=False,
    )


def catalogs() -> tuple[dict[str, str], dict[str, str], set[str]]:
    with mysql("colbeef_ops", production=True) as production:
        with production.cursor() as cursor:
            cursor.execute("SET TRANSACTION READ ONLY")
            cursor.execute("START TRANSACTION")
            cursor.execute("SELECT id, code FROM formats WHERE active=1")
            production_by_id = {
                str(row["id"]): str(row["code"]) for row in cursor.fetchall()
            }
            production.rollback()

    with mysql("colbeef_ops_sso_test", production=False) as local:
        with local.cursor() as cursor:
            cursor.execute("SELECT id, code FROM formats WHERE active=1")
            local_by_code = {
                str(row["code"]): str(row["id"]) for row in cursor.fetchall()
            }
            local_ids = set(local_by_code.values())
    return production_by_id, local_by_code, local_ids


def translate_ids(
    source_ids: list[str],
    production_by_id: dict[str, str],
    local_by_code: dict[str, str],
    local_ids: set[str],
) -> tuple[list[str], list[str]]:
    translated: list[str] = []
    missing: list[str] = []
    for source_id in source_ids:
        if source_id in local_ids:
            target = source_id
        else:
            code = production_by_id.get(source_id)
            target = local_by_code.get(code or "")
            if target is None:
                missing.append(code or source_id)
                continue
        if target not in translated:
            translated.append(target)
    return translated, missing


def plan() -> list[dict]:
    production_by_id, local_by_code, local_ids = catalogs()
    portal = sqlite3.connect(PORTAL_DB)
    portal.row_factory = sqlite3.Row
    rows = portal.execute(
        """
        SELECT u.id, u.username, u.name, u.email, u.is_active,
               au.local_permissions
        FROM users u
        JOIN application_user au ON au.user_id=u.id
        JOIN applications a ON a.id=au.application_id
        WHERE a.slug='colbeef-ops' AND au.local_role='OPERARIO'
        ORDER BY u.username
        """
    ).fetchall()
    portal.close()

    result = []
    for row in rows:
        permissions = json.loads(row["local_permissions"] or "{}")
        translated, missing = translate_ids(
            list(permissions.get("format_ids", [])),
            production_by_id,
            local_by_code,
            local_ids,
        )
        if not translated:
            raise RuntimeError(
                f"{row['username']} quedaría sin formatos locales válidos."
            )
        result.append({
            "id": int(row["id"]),
            "username": str(row["username"]),
            "name": str(row["name"]),
            "email": row["email"],
            "active": bool(row["is_active"]),
            "permissions": {
                "format_ids": translated,
                "pcc_access": bool(permissions.get("pcc_access", False)),
            },
            "missing_codes": missing,
        })
    return result


def provision(item: dict, secret: str) -> dict:
    body = json.dumps({
        "workcolbeef_user_id": str(item["id"]),
        "username": item["username"],
        "name": item["name"],
        "email": item["email"],
        "role": "OPERARIO",
        "permissions": item["permissions"],
        "active": item["active"],
    }, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    timestamp = str(int(time.time()))
    signature = hmac.new(
        secret.encode("utf-8"),
        timestamp.encode("ascii") + b"." + body,
        hashlib.sha256,
    ).hexdigest()
    request = Request(
        LOCAL_URL,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-Workcolbeef-Timestamp": timestamp,
            "X-Workcolbeef-Signature": signature,
        },
    )
    with urlopen(request, timeout=8) as response:
        return json.loads(response.read().decode("utf-8"))


def apply(items: list[dict]) -> None:
    secret = dotenv(PORTAL_ENV).get("COLBEEF_OPS_PROVISIONING_SECRET", "")
    if len(secret) < 32:
        raise RuntimeError("Falta COLBEEF_OPS_PROVISIONING_SECRET.")
    portal = sqlite3.connect(PORTAL_DB)
    application_id = portal.execute(
        "SELECT id FROM applications WHERE slug='colbeef-ops'"
    ).fetchone()[0]
    try:
        for item in items:
            response = provision(item, secret)
            portal.execute(
                """
                UPDATE application_user
                SET local_permissions=?, local_user_id=?,
                    provisioning_status='ready', provisioning_error=NULL,
                    provisioned_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP
                WHERE user_id=? AND application_id=?
                """,
                (
                    json.dumps(item["permissions"], ensure_ascii=False),
                    str(response["local_user_id"]),
                    item["id"],
                    application_id,
                ),
            )
            portal.commit()
    finally:
        portal.close()


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--confirm")
    args = parser.parse_args()

    items = plan()
    missing = sorted({
        code for item in items for code in item["missing_codes"]
    })
    print(
        f"OPERARIOS={len(items)} "
        f"CON_FORMATOS={sum(bool(item['permissions']['format_ids']) for item in items)}"
    )
    if missing:
        print("FORMATOS_NO_DISPONIBLES_LOCALMENTE=" + ",".join(missing))
    if not args.apply:
        print("SIMULACIÓN: no se modificaron bases de datos.")
        return 0
    if args.confirm != CONFIRMATION:
        print(f"Apply rechazado. Requiere --confirm {CONFIRMATION}.")
        return 2
    apply(items)
    print(f"APLICADO: {len(items)} operarios aprovisionados con formatos locales.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
