"""Preflight, aplicación y reversión de identidades de Canales.

Sin ``--apply`` todas las conexiones son de solo lectura. El script nunca
modifica contraseñas, roles, estado ni IDs locales.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import psycopg


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MAPPING = (
    ROOT
    / "laravel"
    / "database"
    / "data"
    / "canales"
    / "canales-user-mapping.json"
)
DEFAULT_ENV = ROOT.parent / "Liberacion-de-canales" / ".env"
DEFAULT_BACKUP_DIR = ROOT / "laravel" / "storage" / "app" / "private"
APPLY_CONFIRMATION = "APLICAR-CANALES-12"
IDENTITY_ONLY_CONFIRMATION = "APLICAR-CANALES-12-SIN-SSO"
ROLLBACK_CONFIRMATION = "REVERTIR-CANALES-12"


def dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip("'\"")
    return values


def connect(env_path: Path, *, read_only: bool):
    values = dotenv(env_path)
    options = "-c default_transaction_read_only=on" if read_only else None
    return psycopg.connect(
        host=os.getenv("WORKCOLBEEF_EXPORT_DB_HOST", "192.168.20.205"),
        port=int(values.get("DB_PORT", "5432")),
        dbname=values["DB_DATABASE"],
        user=values["DB_USERNAME"],
        password=values["DB_PASSWORD"],
        connect_timeout=5,
        options=options,
    )


def load_mapping(path: Path) -> list[dict]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    rows = payload.get("mappings")
    if not isinstance(rows, list) or len(rows) != 12:
        raise ValueError("El mapeo debe contener exactamente 12 usuarios.")

    ids = [str(row.get("local_id", "")) for row in rows]
    targets = [
        str(row.get("canales_after", {}).get("username", "")).casefold()
        for row in rows
    ]
    if "" in ids or len(ids) != len(set(ids)):
        raise ValueError("El mapeo contiene IDs vacíos o repetidos.")
    if "" in targets or len(targets) != len(set(targets)):
        raise ValueError("El mapeo contiene usuarios destino vacíos o repetidos.")
    return rows


def load_links(path: Path | None) -> dict[str, str]:
    if path is None:
        return {}
    payload = json.loads(path.read_text(encoding="utf-8"))
    links: dict[str, str] = {}
    for link in payload.get("links", []):
        if link.get("application") != "canales":
            continue
        local_id = str(link.get("local_id", ""))
        central_id = str(link.get("workcolbeef_user_id", ""))
        if not local_id or not central_id:
            raise ValueError("El mapa central contiene un vínculo de Canales inválido.")
        if local_id in links and links[local_id] != central_id:
            raise ValueError(f"Canales:{local_id} tiene dos identidades centrales.")
        links[local_id] = central_id
    if len(set(links.values())) != len(links):
        raise ValueError("Una identidad central está asignada a dos usuarios de Canales.")
    return links


def columns(cursor) -> dict[str, dict]:
    cursor.execute(
        """
        SELECT column_name, character_maximum_length, is_nullable
        FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'users'
        """
    )
    return {
        row[0]: {"max_length": row[1], "nullable": row[2] == "YES"}
        for row in cursor.fetchall()
    }


def fetch_users(cursor, *, include_link: bool) -> list[dict]:
    link_column = (
        "u.workcolbeef_user_id" if include_link else "NULL AS workcolbeef_user_id"
    )
    cursor.execute(
        f"""
        SELECT u.id, u.username, u.name, u.email, r.nombre AS role, u.activo,
               {link_column}
        FROM users u
        LEFT JOIN roles r ON r.id = u.rol_id
        ORDER BY u.id
        """
    )
    names = [
        "id",
        "username",
        "name",
        "email",
        "role",
        "active",
        "workcolbeef_user_id",
    ]
    return [dict(zip(names, row)) for row in cursor.fetchall()]


def account_values(row: dict) -> dict:
    return {
        "username": str(row["username"] or ""),
        "name": str(row["name"] or ""),
        "email": str(row["email"] or ""),
        "role": str(row["role"] or ""),
        "active": bool(row["active"]),
    }


def validate(
    cursor,
    mappings: list[dict],
    links: dict[str, str],
    *,
    require_schema: bool,
    require_links: bool,
) -> tuple[list[str], list[str], list[dict], dict[str, dict]]:
    errors: list[str] = []
    warnings: list[str] = []
    schema = columns(cursor)
    required = {"id", "username", "name", "email", "password", "rol_id", "activo"}
    missing = sorted(required - set(schema))
    if missing:
        return [f"Faltan columnas base en users: {', '.join(missing)}"], warnings, [], schema

    has_link = "workcolbeef_user_id" in schema
    if not has_link:
        message = (
            "Falta workcolbeef_user_id; despliega primero la migración SSO de Canales."
        )
        (errors if require_schema else warnings).append(message)

    users = fetch_users(cursor, include_link=has_link)
    users_by_id = {str(row["id"]): row for row in users}
    mapped_ids = {str(row["local_id"]) for row in mappings}
    states: list[dict] = []

    username_owner = {
        str(row["username"] or "").casefold(): str(row["id"]) for row in users
    }
    email_owner = {
        str(row["email"] or "").casefold(): str(row["id"])
        for row in users
        if row["email"]
    }

    for mapping in mappings:
        local_id = str(mapping["local_id"])
        before = mapping["canales_before"]
        after = mapping["canales_after"]
        current = users_by_id.get(local_id)
        if current is None:
            errors.append(f"Canales:{local_id}: usuario inexistente.")
            continue

        target_username = str(after["username"])
        target_email = str(after["email"])
        username_conflict = username_owner.get(target_username.casefold())
        email_conflict = email_owner.get(target_email.casefold())
        if username_conflict not in (None, local_id):
            errors.append(
                f"Canales:{local_id}: username destino pertenece al ID {username_conflict}."
            )
        if target_email and email_conflict not in (None, local_id):
            errors.append(
                f"Canales:{local_id}: email destino pertenece al ID {email_conflict}."
            )

        for field in ("username", "name", "email"):
            maximum = schema[field]["max_length"]
            if maximum and len(str(after[field])) > maximum:
                errors.append(
                    f"Canales:{local_id}: {field} excede {maximum} caracteres."
                )

        current_values = account_values(current)
        before_values = {
            key: before[key] for key in ("username", "name", "email", "role", "active")
        }
        after_values = {
            key: after[key] for key in ("username", "name", "email", "role", "active")
        }
        central_id = links.get(local_id)
        current_link = (
            str(current["workcolbeef_user_id"])
            if current["workcolbeef_user_id"] is not None
            else None
        )

        if current_values == before_values:
            state = "pending"
        elif current_values == after_values and (
            central_id is None or current_link == central_id
        ):
            state = "already_applied"
        else:
            state = "drift"
            errors.append(
                f"Canales:{local_id}: los valores actuales no coinciden con before ni after."
            )

        if current_values["role"] != after_values["role"]:
            errors.append(f"Canales:{local_id}: el mapeo intentaría cambiar el rol.")
        if current_values["active"] != after_values["active"]:
            errors.append(f"Canales:{local_id}: el mapeo intentaría cambiar el estado.")
        if current_link not in (None, "", central_id):
            errors.append(
                f"Canales:{local_id}: ya está vinculado a otra identidad central."
            )
        if require_links and central_id is None:
            errors.append(f"Canales:{local_id}: falta ID central en el mapa de vínculos.")

        states.append(
            {
                "local_id": local_id,
                "state": state,
                "current": current_values,
                "after": after_values,
                "current_link": current_link,
                "central_id": central_id,
            }
        )

    unexpected_links = sorted(set(links) - mapped_ids)
    if unexpected_links:
        errors.append(
            "El mapa central incluye IDs de Canales fuera del lote: "
            + ", ".join(unexpected_links)
        )
    if not links:
        warnings.append(
            "No se cargó mapa de IDs centrales; es válido para preflight, no para apply."
        )

    return errors, warnings, states, schema


def print_report(errors: list[str], warnings: list[str], states: list[dict]) -> None:
    counts = {
        state: sum(item["state"] == state for item in states)
        for state in ("pending", "already_applied", "drift")
    }
    print(
        "Preflight: "
        f"{counts['pending']} pendientes, "
        f"{counts['already_applied']} ya aplicados, "
        f"{counts['drift']} con cambios externos."
    )
    for warning in warnings:
        print(f"ADVERTENCIA: {warning}")
    for error in errors:
        print(f"ERROR: {error}")


def backup_payload(states: list[dict], *, mode: str) -> dict:
    return {
        "version": 1,
        "application": "canales",
        "mode": mode,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "users": [
            {
                "local_id": item["local_id"],
                **item["current"],
                "workcolbeef_user_id": item["current_link"],
                "expected_after": {
                    **item["after"],
                    "workcolbeef_user_id": item["central_id"],
                },
            }
            for item in states
        ],
    }


def apply_changes(
    env_path: Path,
    mappings: list[dict],
    links: dict[str, str],
    backup_dir: Path,
) -> int:
    with connect(env_path, read_only=False) as connection:
        with connection.transaction():
            with connection.cursor() as cursor:
                ids = [int(row["local_id"]) for row in mappings]
                cursor.execute("SELECT id FROM users WHERE id = ANY(%s) FOR UPDATE", (ids,))
                errors, warnings, states, _schema = validate(
                    cursor,
                    mappings,
                    links,
                    require_schema=True,
                    require_links=True,
                )
                print_report(errors, warnings, states)
                if errors:
                    raise RuntimeError("Apply cancelado por errores de preflight.")

                backup_dir.mkdir(parents=True, exist_ok=True)
                stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
                backup = backup_dir / f"canales-user-backup-{stamp}.json"
                backup.write_text(
                    json.dumps(
                        backup_payload(states, mode="identity_and_sso"),
                        ensure_ascii=False,
                        indent=2,
                    ),
                    encoding="utf-8",
                )

                updated = 0
                for mapping in mappings:
                    local_id = str(mapping["local_id"])
                    state = next(
                        item for item in states if item["local_id"] == local_id
                    )
                    if state["state"] == "already_applied":
                        continue
                    after = mapping["canales_after"]
                    cursor.execute(
                        """
                        UPDATE users
                        SET username = %s, name = %s, email = %s,
                            workcolbeef_user_id = %s, updated_at = NOW()
                        WHERE id = %s
                        """,
                        (
                            after["username"],
                            after["name"],
                            after["email"],
                            links[local_id],
                            int(local_id),
                        ),
                    )
                    updated += cursor.rowcount

        print(f"APLICADO: {updated} usuarios. Respaldo: {backup}")
        return updated


def apply_identity_changes(
    env_path: Path,
    mappings: list[dict],
    backup_dir: Path,
) -> int:
    """Actualiza identidad visible sin desplegar ni escribir vínculos SSO."""
    with connect(env_path, read_only=False) as connection:
        with connection.transaction():
            with connection.cursor() as cursor:
                ids = [int(row["local_id"]) for row in mappings]
                cursor.execute("SELECT id FROM users WHERE id = ANY(%s) FOR UPDATE", (ids,))
                errors, warnings, states, _schema = validate(
                    cursor,
                    mappings,
                    {},
                    require_schema=False,
                    require_links=False,
                )
                print_report(errors, warnings, states)
                if errors:
                    raise RuntimeError("Apply cancelado por errores de preflight.")

                backup_dir.mkdir(parents=True, exist_ok=True)
                stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
                backup = backup_dir / f"canales-user-backup-{stamp}.json"
                backup.write_text(
                    json.dumps(
                        backup_payload(states, mode="identity_only"),
                        ensure_ascii=False,
                        indent=2,
                    ),
                    encoding="utf-8",
                )

                updated = 0
                for mapping in mappings:
                    local_id = str(mapping["local_id"])
                    state = next(
                        item for item in states if item["local_id"] == local_id
                    )
                    if state["state"] == "already_applied":
                        continue
                    after = mapping["canales_after"]
                    cursor.execute(
                        """
                        UPDATE users
                        SET username = %s, name = %s, email = %s, updated_at = NOW()
                        WHERE id = %s
                        """,
                        (
                            after["username"],
                            after["name"],
                            after["email"],
                            int(local_id),
                        ),
                    )
                    updated += cursor.rowcount

        print(
            f"APLICADO SIN SSO: {updated} usuarios. "
            f"Contraseñas y roles intactos. Respaldo: {backup}"
        )
        return updated


def rollback(env_path: Path, backup_path: Path) -> int:
    payload = json.loads(backup_path.read_text(encoding="utf-8"))
    rows = payload.get("users", [])
    if payload.get("application") != "canales" or len(rows) != 12:
        raise ValueError("El respaldo no corresponde al lote de 12 usuarios de Canales.")

    identity_only = payload.get("mode") == "identity_only"
    with connect(env_path, read_only=False) as connection:
        with connection.transaction():
            with connection.cursor() as cursor:
                ids = [int(row["local_id"]) for row in rows]
                link_select = (
                    "NULL AS workcolbeef_user_id"
                    if identity_only
                    else "workcolbeef_user_id"
                )
                cursor.execute(
                    f"""
                    SELECT id, username, name, email, {link_select}
                    FROM users WHERE id = ANY(%s) FOR UPDATE
                    """,
                    (ids,),
                )
                current = {str(row[0]): row for row in cursor.fetchall()}
                for row in rows:
                    local_id = str(row["local_id"])
                    actual = current.get(local_id)
                    expected = row["expected_after"]
                    if actual is None or (
                        actual[1],
                        actual[2],
                        actual[3],
                        str(actual[4]) if actual[4] is not None else None,
                    ) != (
                        expected["username"],
                        expected["name"],
                        expected["email"],
                        expected["workcolbeef_user_id"],
                    ):
                        raise RuntimeError(
                            f"Rollback cancelado: Canales:{local_id} cambió después del apply."
                        )

                for row in rows:
                    if identity_only:
                        cursor.execute(
                            """
                            UPDATE users
                            SET username = %s, name = %s, email = %s,
                                updated_at = NOW()
                            WHERE id = %s
                            """,
                            (
                                row["username"],
                                row["name"],
                                row["email"],
                                int(row["local_id"]),
                            ),
                        )
                    else:
                        cursor.execute(
                            """
                            UPDATE users
                            SET username = %s, name = %s, email = %s,
                                workcolbeef_user_id = %s, updated_at = NOW()
                            WHERE id = %s
                            """,
                            (
                                row["username"],
                                row["name"],
                                row["email"],
                                row["workcolbeef_user_id"],
                                int(row["local_id"]),
                            ),
                        )

        print(f"REVERTIDO: {len(rows)} usuarios desde {backup_path}")
        return len(rows)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mapping", type=Path, default=DEFAULT_MAPPING)
    parser.add_argument("--links", type=Path)
    parser.add_argument("--env", type=Path, default=DEFAULT_ENV)
    parser.add_argument("--backup-dir", type=Path, default=DEFAULT_BACKUP_DIR)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--identity-only", action="store_true")
    parser.add_argument("--rollback", type=Path)
    parser.add_argument("--confirm", default="")
    args = parser.parse_args()

    if args.rollback:
        if not args.apply or args.confirm != ROLLBACK_CONFIRMATION:
            print(
                f"Rollback rechazado. Requiere --apply --confirm {ROLLBACK_CONFIRMATION}."
            )
            return 2
        rollback(args.env, args.rollback)
        return 0

    mappings = load_mapping(args.mapping)
    links = load_links(args.links)
    if args.apply:
        if args.identity_only:
            if args.confirm != IDENTITY_ONLY_CONFIRMATION:
                print(
                    "Apply de identidad rechazado. Requiere "
                    f"--confirm {IDENTITY_ONLY_CONFIRMATION}."
                )
                return 2
            apply_identity_changes(args.env, mappings, args.backup_dir)
            return 0
        if args.confirm != APPLY_CONFIRMATION:
            print(f"Apply rechazado. Requiere --confirm {APPLY_CONFIRMATION}.")
            return 2
        apply_changes(args.env, mappings, links, args.backup_dir)
        return 0

    with connect(args.env, read_only=True) as connection:
        with connection.cursor() as cursor:
            errors, warnings, states, _schema = validate(
                cursor,
                mappings,
                links,
                require_schema=False,
                require_links=False,
            )
    print_report(errors, warnings, states)
    print("SIMULACIÓN: no se modificó ninguna base de datos.")
    return 1 if errors else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, RuntimeError, psycopg.Error) as exception:
        print(f"ERROR FATAL: {type(exception).__name__}: {exception}")
        sys.exit(1)
