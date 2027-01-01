# Credit-card statement preview pilot

First slice of [issue #86](https://github.com/charlie60507/transaction_bot/issues/86).
This offline CLI reads a synthetic Taishin-style PDF with an explicit fixture header.
It never opens Gmail, Sheets, LINE, or Apps Script. It is not a bank-layout parser
and cannot create pending or confirmed ledger rows.

Run from the repository root (Python 3.10+ and Poppler `pdftotext`; ReportLab only
for generating test PDFs):

```sh
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s tools/statement-preview -v
python tools/statement-preview/preview.py path/to/synthetic-fixture.pdf
```

The fixture contract is defined in `test_preview.py`. The CLI refuses encrypted,
unrecognized, multi-page, or unbalanced documents and returns no partial JSON on
validation failure. It excludes payments from the activity subtotal, retains
negative refunds and preserves distinct same-value rows. Output still requires
a ledger match. Do not log actual PDF content or commit a statement or password.

Next slice: validate a de-identified unlocked Taishin sample and implement a
bank-specific adapter including page coverage and subtotal validation. Only then
connect a read-only Dashboard preview and compare Transactions and Deleted.
CTBC needs a separate credit-card statement sample; its deposit statement is not
a substitute. Keep filing and auto-decryption out of this pilot.
