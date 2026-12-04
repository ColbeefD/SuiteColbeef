import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from sync_colbeef_ops_local_formats import translate_ids


class ColbeefOpsFormatTranslationTest(unittest.TestCase):
    def test_translates_production_ids_by_stable_format_code(self):
        translated, missing = translate_ids(
            ["prod-1", "local-2", "prod-missing"],
            {"prod-1": "FORM_A", "prod-missing": "FORM_C"},
            {"FORM_A": "local-1", "FORM_B": "local-2"},
            {"local-1", "local-2"},
        )

        self.assertEqual(["local-1", "local-2"], translated)
        self.assertEqual(["FORM_C"], missing)

    def test_deduplicates_translated_ids(self):
        translated, missing = translate_ids(
            ["prod-1", "local-1"],
            {"prod-1": "FORM_A"},
            {"FORM_A": "local-1"},
            {"local-1"},
        )

        self.assertEqual(["local-1"], translated)
        self.assertEqual([], missing)


if __name__ == "__main__":
    unittest.main()
