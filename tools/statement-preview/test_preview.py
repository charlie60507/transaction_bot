import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from reportlab.pdfgen import canvas
from reportlab.lib.pdfencrypt import StandardEncryption

CLI = Path(__file__).with_name("preview.py")
HEADER = "TAISHIN SYNTHETIC CREDIT CARD STATEMENT V1"
LINES = [
    HEADER, "PERIOD|2026-11", "CARD|0000",
    "ROW|2026-11-02|purchase|Fixture Cafe|120",
    "ROW|2026-11-02|purchase|Fixture Cafe|120",
    "ROW|2026-11-03|refund|Fixture Cafe|-20",
    "ROW|2026-11-04|fee|Fixture fee|5",
    "ROW|2026-11-05|payment|Fixture bank|-999",
    "ACTIVITY TOTAL TWD|225",
]


def pdf(path, pages, encrypt=None):
    writer = canvas.Canvas(str(path), encrypt=encrypt)
    for page in pages:
        y = 780
        for line in page:
            writer.drawString(40, y, line)
            y -= 21
        writer.showPage()
    writer.save()


class Pilot(unittest.TestCase):
    def run_pdf(self, *pages, encrypt=None):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "fixture.pdf")
            pdf(path, pages, encrypt)
            return subprocess.run([sys.executable, str(CLI), str(path)], capture_output=True, text=True)

    def assert_rejected(self, ret, error):
        self.assertEqual(ret.returncode, 2, ret.stderr)
        self.assertIn(error, ret.stderr)
        self.assertEqual(ret.stdout, "")

    def test_preview_and_stable_ids(self):
        first = self.run_pdf(LINES)
        self.assertEqual(first.returncode, 0, first.stderr)
        result = json.loads(first.stdout)
        self.assertEqual(result, json.loads(self.run_pdf(LINES).stdout))
        self.assertEqual(result["activity_total_twd"], 225)
        self.assertEqual(len(result["rows"]), 5)
        self.assertNotEqual(result["rows"][0]["row_id"], result["rows"][1]["row_id"])
        self.assertEqual(result["rows"][2]["amount_twd"], -20)
        self.assertEqual(result["rows"][-1]["disposition"], "excluded_payment")

    def test_subtotal_mismatch(self):
        self.assert_rejected(self.run_pdf([*LINES[:-1], "ACTIVITY TOTAL TWD|224"]), "does not reconcile")

    def test_unrecognized_bank_layout(self):
        self.assert_rejected(self.run_pdf(["Other statement", *LINES[1:]]), "Unsupported PDF layout")

    def test_unknown_row(self):
        self.assert_rejected(self.run_pdf([*LINES[:-1], "PAYABLE TOTAL|300", LINES[-1]]), "Unrecognized statement line")

    def test_missing_subtotal(self):
        self.assert_rejected(self.run_pdf(LINES[:-1]), "Missing signed activity subtotal")

    def test_bad_refund_sign(self):
        self.assert_rejected(self.run_pdf([s.replace("|-20", "|20") for s in LINES]), "sign does not match")

    def test_encrypted_pdf(self):
        self.assert_rejected(self.run_pdf(LINES, encrypt=StandardEncryption("synthetic-only")), "extraction failed")

    def test_multiple_pages(self):
        self.assert_rejected(self.run_pdf(LINES[:4], LINES[4:]), "one text page")


if __name__ == "__main__":
    unittest.main()
