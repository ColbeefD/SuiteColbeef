"""Preflight y aplicación de workcolbeef_user_id; no cambia roles ni contraseñas."""

from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

import mysql.connector
import psycopg

from export_workcolbeef_users import DB_HOST, ROOT, dotenv, mysql_config


DOCUMENTS = ROOT.parent
MYSQL = {
    "juricom": (mysql_config(DOCUMENTS / "Juridica" / "backend" / ".env"), "users", "id"),
    "desposte": (mysql_config(DOCUMENTS / "Orion" / ".env"), "users", "id"),
    "inventarios": (mysql_config(DOCUMENTS / "Inventarios" / ".env"), "usuarios", "id"),
    "inv-controller": (mysql_config(DOCUMENTS / "Inventario_Bodegas" / ".env", database="inventarios_bodegas"), "usuarios", "id"),
    "app-logistica": (mysql_config(DOCUMENTS / "logimeat" / ".env"), "User", "ID_User"),
    "contabilidad": (mysql_config(DOCUMENTS / "Contabilidad" / ".env"), "usuarios", "id"),
    "pago-proveedores": (mysql_config(DOCUMENTS / "pago_provedores-colbeef" / ".env", url_key="DATABASE_URL"), "usuarios", "id"),
    "colbeef-ops": (mysql_config(DOCUMENTS / "Colbeef-Ops" / "backend" / ".env", url_key="DATABASE_URL"), "users", "id"),
}
POSTGRES = {
    "canales": (DOCUMENTS / "Liberacion-de-canales" / ".env", "users", "id"),
    "contratista": (DOCUMENTS / "control-contratista" / ".env", "users", "id"),
}


def grouped_links(path: Path) -> dict[str, list[dict]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    grouped: dict[str, list[dict]] = defaultdict(list)
    for link in payload.get("links", []):
        grouped[str(link["application"])].append(link)
    return grouped


def mysql_connection(config: dict):
    return mysql.connector.connect(
        host=DB_HOST, port=3306, connection_timeout=5, **config
    )


def postgres_connection(path: Path):
    values = dotenv(path)
    return psycopg.connect(
        host=DB_HOST,
        port=int(values.get("DB_PORT", "5432")),
        dbname=values["DB_DATABASE"],
        user=values["DB_USERNAME"],
        password=values["DB_PASSWORD"],
        connect_timeout=5,
    )


def preflight(grouped: dict[str, list[dict]]) -> list[str]:
    errors: list[str] = []
    for app, links in grouped.items():
        if app in MYSQL:
            config, table, key = MYSQL[app]
            connection = mysql_connection(config)
            placeholder = "%s"
            quote = "`"
        elif app in POSTGRES:
            path, table, key = POSTGRES[app]
            connection = postgres_connection(path)
            placeholder = "%s"
            quote = '"'
        else:
            errors.append(f"{app}: aplicación sin adaptador")
            continue
        try:
            cursor = connection.cursor()
            for link in links:
                cursor.execute(
                    f"SELECT workcolbeef_user_id FROM {quote}{table}{quote} "
                    f"WHERE {quote}{key}{quote}={placeholder}",
                    (link["local_id"],),
                )
                row = cursor.fetchone()
                if row is None:
                    errors.append(f"{app}:{link['local_id']}: cuenta inexistente")
                elif row[0] not in (None, "", link["workcolbeef_user_id"]):
                    errors.append(f"{app}:{link['local_id']}: ya vinculada a otro usuario")
        except Exception as exception:
            errors.append(f"{app}: {type(exception).__name__}: {exception}")
        finally:
            connection.close()
    return errors


def apply(grouped: dict[str, list[dict]]) -> int:
    updated = 0
    for app, links in grouped.items():
        if app in MYSQL:
            config, table, key = MYSQL[app]
            connection = mysql_connection(config)
            quote = "`"
        else:
            path, table, key = POSTGRES[app]
            connection = postgres_connection(path)
            quote = '"'
        try:
            cursor = connection.cursor()
            for link in links:
                cursor.execute(
                    f"UPDATE {quote}{table}{quote} SET workcolbeef_user_id=%s "
                    f"WHERE {quote}{key}{quote}=%s "
                    "AND (workcolbeef_user_id IS NULL OR workcolbeef_user_id=%s)",
                    (
                        link["workcolbeef_user_id"],
                        link["local_id"],
                        link["workcolbeef_user_id"],
                    ),
                )
                updated += cursor.rowcount
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()
    return updated


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("mapping", type=Path)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    grouped = grouped_links(args.mapping)
    errors = preflight(grouped)
    if errors:
        print("Preflight rechazado:")
        for error in errors:
            print(f"- {error}")
        return 1
    links = sum(map(len, grouped.values()))
    if not args.apply:
        print(f"Preflight correcto: {links} vínculos en {len(grouped)} aplicaciones. No se modificó ninguna BD.")
        return 0
    print(f"Aplicados {apply(grouped)} vínculos en {len(grouped)} aplicaciones.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
