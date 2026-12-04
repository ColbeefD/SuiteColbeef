"""Genera el inventario único de usuarios y su estado de vínculo local."""

from __future__ import annotations

import json
import sqlite3
from pathlib import Path

import pymysql
import psycopg


ROOT = Path(__file__).resolve().parents[1]
PORTAL_DB = ROOT / "laravel" / "database" / "database.sqlite"
OUTPUT = ROOT / "laravel" / "docs" / "USUARIOS_CONSOLIDADOS_WORKCOLBEEF.md"

MYSQL_APPS = {
    "desposte": ("orion_sso_test", "users"),
    "inventarios": ("inventario_subproductos", "usuarios"),
    "app-logistica": ("db_logimeat_sso_test", "User"),
    "contabilidad": ("contabilidad_sso_test", "usuarios"),
    "inv-controller": ("inventarios_sso_test", "usuarios"),
    "colbeef-ops": ("colbeef_ops_sso_test", "users"),
    "pago-proveedores": ("pago_proveedores_sso_test", "usuarios"),
}
POSTGRES_APPS = {
    "canales": "liberacion_canales_sso_test",
    "contratista": "control_contratista_sso_test",
}


def local_links() -> tuple[dict[str, set[int]], dict[str, str]]:
    links: dict[str, set[int]] = {}
    errors: dict[str, str] = {}
    for app, (database, table) in MYSQL_APPS.items():
        try:
            connection = pymysql.connect(
                host="127.0.0.1",
                port=3307,
                user="root",
                password="root",
                database=database,
                connect_timeout=3,
            )
            with connection.cursor() as cursor:
                cursor.execute(
                    f"SELECT workcolbeef_user_id FROM `{table}` "
                    "WHERE workcolbeef_user_id IS NOT NULL"
                )
                links[app] = {
                    int(row[0]) for row in cursor.fetchall() if str(row[0]).isdigit()
                }
            connection.close()
        except Exception as exception:
            errors[app] = type(exception).__name__
    for app, database in POSTGRES_APPS.items():
        try:
            with psycopg.connect(
                host="127.0.0.1",
                port=5432,
                dbname=database,
                user="postgres",
                password="root",
                connect_timeout=3,
            ) as connection:
                with connection.cursor() as cursor:
                    cursor.execute(
                        "SELECT workcolbeef_user_id FROM users "
                        "WHERE workcolbeef_user_id IS NOT NULL"
                    )
                    links[app] = {
                        int(row[0]) for row in cursor.fetchall() if str(row[0]).isdigit()
                    }
        except Exception as exception:
            errors[app] = type(exception).__name__
    return links, errors


def main() -> int:
    links, errors = local_links()
    portal = sqlite3.connect(PORTAL_DB)
    portal.row_factory = sqlite3.Row
    users = portal.execute(
        """
        SELECT id, name, username, email, role, is_active
        FROM users ORDER BY LOWER(name), LOWER(username)
        """
    ).fetchall()
    accesses = portal.execute(
        """
        SELECT au.user_id, a.slug, a.name application_name,
               au.local_role, au.local_permissions
        FROM application_user au
        JOIN applications a ON a.id=au.application_id
        ORDER BY a.sort_order, a.name
        """
    ).fetchall()
    portal.close()

    by_user: dict[int, list[sqlite3.Row]] = {}
    for access in accesses:
        by_user.setdefault(int(access["user_id"]), []).append(access)

    managed = set(MYSQL_APPS) | set(POSTGRES_APPS) | {"juricom"}
    linked_accesses = 0
    local_pending = 0
    lines = [
        "# Usuarios consolidados en WorkColbeef",
        "",
        "Inventario único generado desde la base local de WorkColbeef y las bases",
        "locales de prueba. No contiene contraseñas ni hashes.",
        "",
        "| Nombre | Usuario de ingreso | Estado | Aplicaciones, roles y vínculo local |",
        "|---|---|---|---|",
    ]
    for user in users:
        descriptions = []
        for access in by_user.get(int(user["id"]), []):
            slug = str(access["slug"])
            role = str(access["local_role"] or "sin rol")
            if slug == "juricom":
                state = "pendiente: sin BD local aislada"
                local_pending += 1
            elif slug in managed:
                if int(user["id"]) in links.get(slug, set()):
                    state = "local listo"
                    linked_accesses += 1
                elif slug in errors:
                    state = f"no verificable ({errors[slug]})"
                    local_pending += 1
                else:
                    state = "pendiente local"
                    local_pending += 1
            else:
                state = "sin cuenta local"
            permissions = json.loads(access["local_permissions"] or "{}")
            detail = ""
            if slug == "colbeef-ops" and role == "OPERARIO":
                detail = f", {len(permissions.get('format_ids', []))} formatos"
            descriptions.append(
                f"{access['application_name']} — {role}{detail} — {state}"
            )
        safe_name = str(user["name"]).replace("|", "/")
        safe_username = str(user["username"]).replace("|", "/")
        status = "Activo" if user["is_active"] else "Inactivo"
        lines.append(
            f"| {safe_name} | `{safe_username}` | {status} | "
            + "<br>".join(descriptions)
            + " |"
        )

    header = [
        "",
        "## Resumen",
        "",
        f"- Usuarios únicos: **{len(users)}**.",
        f"- Vinculaciones centrales: **{len(accesses)}**.",
        f"- Vinculaciones verificadas en bases locales: **{linked_accesses}**.",
        f"- Vinculaciones administradas pendientes localmente: **{local_pending}**.",
        "",
    ]
    lines[5:5] = header
    OUTPUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(OUTPUT)
    print(
        f"USUARIOS={len(users)} VINCULOS={len(accesses)} "
        f"LOCALES_LISTOS={linked_accesses} PENDIENTES={local_pending}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
