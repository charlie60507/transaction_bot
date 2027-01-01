#!/usr/bin/env python3
"""Offline PDF preview pilot. Only the explicitly synthetic format is supported."""
import argparse
import hashlib
import json
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

MAX_PDF_BYTES = 10 * 1024 * 1024
HEADER = "TAISHIN SYNTHETIC CREDIT CARD STATEMENT V1"
KINDS = {"purchase", "refund", "fee", "payment"}
AMOUNT = re.compile(r"-?(?:0|[1-9]\d{0,8})", re.ASCII)


class PreviewError(Exception):
    """Messages are safe to show without exposing statement contents."""


def amount(s):
    if not AMOUNT.fullmatch(s) or s == "-0":
        raise PreviewError("Invalid NT-dollar amount.")
    return int(s)


def parse_synthetic(text):
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines or lines[0] != HEADER:
        raise PreviewError("Unsupported PDF layout; a real bank layout is not enabled.")
    if len(lines) < 5 or not lines[1].startswith("PERIOD|") or not lines[2].startswith("CARD|"):
        raise PreviewError("Missing statement metadata.")
    period, card = lines[1][7:].strip(), lines[2][5:].strip()
    try:
        if not re.fullmatch(r"\d{4}-\d{2}", period, re.ASCII):
            raise ValueError
        date.fromisoformat(period + "-01")
    except ValueError:
        raise PreviewError("Invalid statement period.") from None
    if not re.fullmatch(r"\d{4}", card, re.ASCII):
        raise PreviewError("Missing card suffix.")
    if not lines[-1].startswith("ACTIVITY TOTAL TWD|"):
        raise PreviewError("Missing signed activity subtotal.")
    expected = amount(lines[-1].split("|", 1)[1].strip())
    entries = []
    occurrences = {}
    for line in lines[3:-1]:
        fields = [field.strip() for field in line.split("|")]
        if len(fields) != 5 or fields[0] != "ROW":
            raise PreviewError("Unrecognized statement line.")
        _, txn_date, kind, merchant, raw = fields
        try:
            if date.fromisoformat(txn_date).isoformat() != txn_date:
                raise ValueError
        except ValueError:
            raise PreviewError("Invalid transaction date.") from None
        if kind not in KINDS or not merchant:
            raise PreviewError("Unrecognized transaction type or missing merchant.")
        n = amount(raw)
        if (kind in {"purchase", "fee"} and n <= 0) or (kind in {"refund", "payment"} and n >= 0):
            raise PreviewError("Transaction sign does not match its type.")
        key = (txn_date, kind, merchant, n)
        occurrences[key] = occurrences.get(key, 0) + 1
        row_key = json.dumps([period, card, *key, occurrences[key]], ensure_ascii=False)
        entries.append({
            "date": txn_date, "kind": kind, "merchant": merchant, "amount_twd": n,
            "row_id": hashlib.sha256(row_key.encode("utf-8")).hexdigest(),
            "disposition": "excluded_payment" if kind == "payment" else "requires_ledger_match",
        })
    total = sum(e["amount_twd"] for e in entries if e["kind"] != "payment")
    if total != expected:
        raise PreviewError("Signed activity subtotal does not reconcile; no preview rows emitted.")
    return {"mode": "synthetic_read_only", "issuer": "Taishin", "period": period,
            "card_last4": card, "activity_total_twd": total, "rows": entries}


def preview(path):
    try:
        with path.open("rb") as f:
            data = f.read(MAX_PDF_BYTES + 1)
    except OSError:
        raise PreviewError("Unable to read input file.") from None
    if not data.startswith(b"%PDF-") or len(data) > MAX_PDF_BYTES:
        raise PreviewError("Input is not a PDF or exceeds the pilot size limit.")
    try:
        proc = subprocess.run(
            ["pdftotext", "-layout", "-enc", "UTF-8", "-", "-"],
            input=data, capture_output=True, timeout=15, check=False,
        )
    except FileNotFoundError:
        raise PreviewError("Install Poppler pdftotext to use this pilot.") from None
    except subprocess.TimeoutExpired:
        raise PreviewError("PDF extraction timed out.") from None
    if proc.returncode:
        # Never forward Poppler stderr: it may contain private source details.
        raise PreviewError("PDF extraction failed; the file may be encrypted or damaged.")
    try:
        doc = proc.stdout.decode("utf-8", errors="strict")
    except UnicodeError:
        raise PreviewError("PDF text could not be decoded.") from None
    if sum(bool(page.strip()) for page in doc.split("\f")) != 1:
        raise PreviewError("The pilot supports one text page only.")
    return parse_synthetic(doc)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pdf", type=Path)
    args = parser.parse_args()
    try:
        result = preview(args.pdf)
    except PreviewError as error:
        print(f"Preview stopped: {error}", file=sys.stderr)
        return 2
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
