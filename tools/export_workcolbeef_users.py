"""Exporta cuentas corporativas de aplicaciones Colbeef sin modificar sus BD."""

from __future__ import annotations

import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote, urlparse

import mysql.connector
import psycopg


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "laravel" / "storage" / "app" / "private" / "workcolbeef-users.json"
IDENTITY_MERGES = (
    ROOT
    / "laravel"
    / "database"
    / "data"
    / "corporate-identity-merges-2026-11-09.json"
)
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", re.IGNORECASE)
DB_HOST = os.getenv("WORKCOLBEEF_EXPORT_DB_HOST", "192.168.20.205")
GENERIC_IDENTIFIERS = {"admin", "panel", "operario", "gerencia", "controller", "contabilidad", "consulta"}


def dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip("'\"")
    return values


def mysql_config(path: Path, *, database: str | None = None, url_key: str | None = None) -> dict:
    values = dotenv(path)
    if url_key:
        parsed = urlparse(values[url_key].replace("mysql+pymysql://", "mysql://", 1))
        config = {
            "user": unquote(parsed.username or ""),
            "password": unquote(parsed.password or ""),
            "database": database or parsed.path.lstrip("/"),
        }
    else:
        config = {
            "user": values.get("DB_USER", values.get("MYSQL_USER", "root")),
            "password": values.get(
                "DB_PASSWORD",
                values.get("DB_PASS", values.get("MYSQL_PASSWORD", "")),
            ),
            "database": database or values["DB_NAME"],
        }
    if os.getenv("WORKCOLBEEF_EXPORT_MYSQL_USER"):
        config["user"] = os.environ["WORKCOLBEEF_EXPORT_MYSQL_USER"]
        config["password"] = os.getenv("WORKCOLBEEF_EXPORT_MYSQL_PASSWORD", "")
    return config


def mysql_rows(config: dict, query: str):
    connection = mysql.connector.connect(
        host=DB_HOST,
        port=3306,
        **config,
        connection_timeout=5,
    )
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute(query)
        return cursor.fetchall()
    finally:
        connection.close()


def pg_rows(path: Path, query: str, *, database: str | None = None):
    values = dotenv(path)
    connection = psycopg.connect(
        host=DB_HOST,
        port=int(values.get("DB_PORT", "5432")),
        dbname=database or values["DB_DATABASE"],
        user=os.getenv("WORKCOLBEEF_EXPORT_PG_USER", values["DB_USERNAME"]),
        password=os.getenv("WORKCOLBEEF_EXPORT_PG_PASSWORD", values["DB_PASSWORD"]),
        connect_timeout=5,
        options="-c default_transaction_read_only=on",
    )
    try:
        with connection.cursor() as cursor:
            cursor.execute(query)
            columns = [column.name for column in cursor.description]
            return [dict(zip(columns, row)) for row in cursor.fetchall()]
    finally:
        connection.close()


def text(value) -> str:
    return str(value or "").strip()


def active(value) -> bool:
    return text(value).upper() in {"1", "TRUE", "ACTIVO", "ACTIVE", "SI", "SÍ"}


def normalized(value: str) -> str:
    ascii_value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", ascii_value.lower()).strip()


def identity_aliases() -> dict[str, dict]:
    if not IDENTITY_MERGES.exists():
        return {}
    payload = json.loads(IDENTITY_MERGES.read_text(encoding="utf-8"))
    aliases: dict[str, dict] = {}
    for row in payload.get("merges", []):
        source = text(row.get("source", {}).get("username")).lower()
        target = text(row.get("target", {}).get("username")).lower()
        if not source or not target:
            continue
        value = {
            "username": text(row.get("target", {}).get("username")).lower(),
            "name": text(row.get("name")),
        }
        aliases[source] = value
        aliases[normalized(source)] = value
    return aliases


def account(
    app: str,
    row: dict,
    *,
    identifier: str,
    name: str,
    email: str,
    role: str,
    enabled,
    permissions: dict | None = None,
) -> dict:
    return {
        "application": app,
        "local_id": text(row.get("local_id")),
        "identifier": text(row.get(identifier)).lower(),
        "name": text(row.get(name)),
        "email": text(row.get(email)).lower(),
        "role": text(row.get(role)),
        "active": active(row.get(enabled)),
        "permissions": permissions or {},
    }


def extract() -> tuple[list[dict], list[dict]]:
    accounts: list[dict] = []
    documents = ROOT.parent
    sources = [
        ("juricom", mysql_rows(mysql_config(documents / "Juridica" / "backend" / ".env", database="Juridica"), "SELECT id local_id, username, nombre, email, role, extra_roles, is_active FROM users"), "username", "nombre", "email", "role", "is_active"),
        ("desposte", mysql_rows(mysql_config(documents / "Orion" / ".env", database="orion"), "SELECT id local_id, username, nombre, rol, activo FROM users"), "username", "nombre", "username", "rol", "activo"),
        ("inventarios", mysql_rows(mysql_config(documents / "Inventarios" / ".env", database="inventario_subproductos"), "SELECT id local_id, nombre, correo, rol, 1 activo FROM usuarios"), "nombre", "nombre", "correo", "rol", "activo"),
        ("inv-controller", mysql_rows(mysql_config(documents / "Inventario_Bodegas" / ".env", database="inventarios_bodegas"), "SELECT u.id local_id, u.username, u.nombre, r.codigo rol, u.activo, u.alcance FROM usuarios u JOIN roles r ON r.id=u.rol_id"), "username", "nombre", "", "rol", "activo"),
        ("app-logistica", mysql_rows(mysql_config(documents / "logimeat" / ".env", database="db_logimeat"), "SELECT ID_User local_id, Nombre, Email, Rol, Estado FROM `User`"), "Nombre", "Nombre", "Email", "Rol", "Estado"),
        ("contabilidad", mysql_rows(mysql_config(documents / "Contabilidad" / ".env", database="contabilidad"), "SELECT id local_id, correo, nombre, rol, activo FROM usuarios"), "correo", "nombre", "correo", "rol", "activo"),
        ("pago-proveedores", mysql_rows(mysql_config(documents / "pago_provedores-colbeef" / ".env", database="pago_proveedores", url_key="DATABASE_URL"), "SELECT id local_id, username, nombre_completo, rol, activo FROM usuarios"), "username", "nombre_completo", "", "rol", "activo"),
        ("administracion-gh", mysql_rows(
            mysql_config(documents / "FaceCOL" / "api" / ".env", database="facecol"),
            "SELECT username local_id, username, full_name, role, active FROM facecol_admin_user",
        ), "username", "full_name", "", "role", "active"),
        ("focales-bienestar", mysql_rows(
            mysql_config(
                documents / "Focales_Bienestar" / ".env",
                database="focales_bienestar",
                url_key="DATABASE_URL",
            ),
            """SELECT id local_id, username, full_name, email, role, active
               FROM users
               WHERE username NOT IN ('michel.local', 'prueba.local')""",
        ), "username", "full_name", "email", "role", "active"),
        ("colbeef-ops", mysql_rows(mysql_config(documents / "Colbeef-Ops" / "backend" / ".env", database="colbeef_ops", url_key="DATABASE_URL"), """
            SELECT u.id local_id,
                   CASE WHEN u.email NOT LIKE '%@%' THEN u.email ELSE u.username END login_key,
                   u.email, u.full_name, u.role, u.active,
                   GROUP_CONCAT(DISTINCT ufa.format_id ORDER BY ufa.format_id) format_ids,
                   MAX(CASE WHEN upa.user_id IS NULL THEN 0 ELSE 1 END) pcc_access
            FROM users u
            LEFT JOIN user_format_access ufa ON ufa.user_id=u.id
            LEFT JOIN user_pcc_access upa ON upa.user_id=u.id
            GROUP BY u.id, u.email, u.username, u.full_name, u.role, u.active
        """), "login_key", "full_name", "email", "role", "active"),
        ("canales", pg_rows(
            documents / "Liberacion-de-canales" / ".env",
            """SELECT u.id local_id, u.username, u.name, u.email, u.activo,
                      r.nombre rol, u.puede_verificar_titulacion
               FROM users u LEFT JOIN roles r ON r.id=u.rol_id""",
            database="liberacion_canales",
        ), "username", "name", "email", "rol", "activo"),
        ("contratista", pg_rows(
            documents / "control-contratista" / ".env",
            "SELECT id local_id, username, name, email, activo, rol FROM users",
            database="control_contratista",
        ), "username", "name", "email", "rol", "activo"),
    ]
    for app, rows, identifier, name, email, role, enabled in sources:
        for row in rows:
            permissions = {}
            if app == "app-logistica":
                if normalized(text(row.get(name))) == "analista tic":
                    row[role] = "Super Admin"
                elif text(row.get(role)).casefold() == "auxiliar":
                    row[role] = "Operativo"
            if app == "juricom":
                permissions["extra_roles"] = [
                    value.strip()
                    for value in text(row.get("extra_roles")).split(",")
                    if value.strip() and value.strip() != text(row.get(role))
                ]
            elif app == "inv-controller" and text(row.get("alcance")):
                permissions["scope"] = text(row.get("alcance"))
            elif app == "colbeef-ops":
                permissions = {
                    "format_ids": [value for value in text(row.get("format_ids")).split(",") if value],
                    "pcc_access": bool(row.get("pcc_access")),
                }
            elif app == "canales":
                permissions["puede_verificar_titulacion"] = bool(
                    row.get("puede_verificar_titulacion")
                )
            accounts.append(account(
                app,
                row,
                identifier=identifier,
                name=name,
                email=email,
                role=role,
                enabled=enabled,
                permissions=permissions,
            ))

    active_accounts = [item for item in accounts if item["active"]]
    email_by_localpart: dict[str, set[str]] = defaultdict(set)
    email_by_name: dict[str, set[str]] = defaultdict(set)
    for item in active_accounts:
        email = item["email"]
        if EMAIL_RE.fullmatch(email) and not email.endswith(".local") and not email.startswith("no-responder"):
            email_by_localpart[email.split("@", 1)[0]].add(email)
            if normalized(item["name"]):
                email_by_name[normalized(item["name"])].add(email)

    users: dict[str, dict] = {}
    unmatched: list[dict] = []
    aliases = identity_aliases()
    for item in active_accounts:
        alias = aliases.get(item["identifier"]) or aliases.get(
            normalized(item["identifier"])
        )
        if alias:
            item["identifier"] = alias["username"]
            item["email"] = alias["username"] if EMAIL_RE.fullmatch(alias["username"]) else ""
            item["name"] = alias["name"] or item["name"]
        email = item["email"] if EMAIL_RE.fullmatch(item["email"]) and not item["email"].endswith(".local") else ""
        if not email and EMAIL_RE.fullmatch(item["identifier"]):
            email = item["identifier"]
        if not email:
            matches = email_by_localpart.get(item["identifier"], set())
            if len(matches) == 1:
                email = next(iter(matches))
        if not email:
            matches = email_by_name.get(normalized(item["name"]), set())
            if len(matches) == 1:
                email = next(iter(matches))
        identifier = re.sub(r"[^a-z0-9._-]+", ".", item["identifier"]).strip(".")
        if not email and (identifier in GENERIC_IDENTIFIERS or len(identifier) < 3):
            unmatched.append(item)
            continue

        identity_key = email or f"username:{identifier}"
        username = email or identifier
        user = users.setdefault(identity_key, {
            "email": email or None,
            "username": username,
            "name": item["name"] or username,
            "applications": [],
            "accounts": [],
        })
        if len(item["name"]) > len(user["name"]):
            user["name"] = item["name"]
        if item["application"] not in user["applications"]:
            user["applications"].append(item["application"])
        user["accounts"].append(item)

    result = sorted(users.values(), key=lambda row: row["email"] or row["username"])
    for user in result:
        user["applications"].sort()
    return result, unmatched


def main() -> int:
    users, unmatched = extract()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps({
        "version": 1,
        "users": users,
        "unmatched": unmatched,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Exportados {len(users)} usuarios; {len(unmatched)} cuentas activas requieren revisión.")
    print("Permisos vinculados:", dict(sorted(Counter(
        app for user in users for app in user["applications"]
    ).items())))
    print("Sin correo por aplicación:", dict(sorted(Counter(
        item["application"] for item in unmatched
    ).items())))
    print(OUTPUT)
    return 0


if __name__ == "__main__":
    sys.exit(main())
