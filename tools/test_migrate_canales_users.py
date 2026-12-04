import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import migrate_canales_users as migration


class CanalesMigrationTest(unittest.TestCase):
    def test_approved_mapping_has_unique_ids_and_targets(self):
        rows = migration.load_mapping(migration.DEFAULT_MAPPING)

        self.assertEqual(12, len(rows))
        self.assertEqual(12, len({row["local_id"] for row in rows}))
        self.assertEqual(
            12,
            len({row["canales_after"]["username"].casefold() for row in rows}),
        )
        self.assertTrue(all(
            row["canales_before"]["role"] == row["canales_after"]["role"]
            and row["canales_before"]["active"] == row["canales_after"]["active"]
            for row in rows
        ))

    def test_links_reject_one_identity_for_two_local_users(self):
        payload = {
            "links": [
                {
                    "application": "canales",
                    "local_id": "5",
                    "workcolbeef_user_id": "100",
                },
                {
                    "application": "canales",
                    "local_id": "6",
                    "workcolbeef_user_id": "100",
                },
            ]
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "links.json"
            path.write_text(json.dumps(payload), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "dos usuarios"):
                migration.load_links(path)

    def test_backup_never_contains_password(self):
        states = [{
            "local_id": "5",
            "current": {
                "username": "brayan.lopez",
                "name": "Brayan Lopez",
                "email": "brayan.lopez@sistema.local",
                "role": "CALIDAD",
                "active": True,
            },
            "after": {
                "username": "analista.calidad1",
                "name": "Brayan López",
                "email": "brayan.lopez@sistema.local",
                "role": "CALIDAD",
                "active": True,
            },
            "current_link": None,
            "central_id": "100",
        }]

        serialized = json.dumps(
            migration.backup_payload(states, mode="identity_only")
        )

        self.assertNotIn("password", serialized.casefold())


if __name__ == "__main__":
    unittest.main()
