## Why

Auto-recorded rows cannot be deleted from the dashboard (`deleteTxn` refuses anything whose MessageId does not start with `manual-`). Deleting one by hand in the spreadsheet does not work either: the sheet is the bot's only memory of "I have already handled this mail", so a row deleted inside the 7-day scan window comes back on the next run. This is observed, not theoretical.

## What Changes

- **Any row in an editable list can be deleted** — heatmap day list, and the 待記帳 queue in both 未記帳 and 已記帳. The delete button is no longer gated on `manual-`.
- **Deleting asks first**, reusing the existing `.overlay` pattern. Cancelling changes nothing.
- **Deleting moves the row to a `Deleted` sheet**, then removes it from `Transactions`. `Transactions` keeps its current meaning: every row in it counts. Recovery is moving the row back.
- **The bot treats `Deleted` as memory.** All three dedup sets (strict key, loose key, MessageId) are built from `Transactions` plus `Deleted`, so a deleted auto-row does not resurrect.
- **After a successful delete the page's list is replaced** with a current snapshot returned on the same call. Duplicate rows share a base key and are distinguished by occurrence; deleting one renumbers the rest, so splicing locally leaves stale ids. A second `getAllTxns` from the page is forbidden: its failure would toast an error after the row had already left `Transactions`.
- **The manual-only delete button is removed from `txnRow`** (search, category drilldown, 項目/TAG). Delete lives where you edit.

Not **BREAKING** for stored values: `Transactions` rows that stay, stay. A missing `Deleted` sheet is treated as empty, never as an error.

## Capabilities

### New Capabilities

- `transaction-delete`: delete any transaction from an edit surface, persist it on a `Deleted` sheet so the bot will not re-record it, and refresh the page's ids afterwards.

### Modified Capabilities

None. `openspec/specs/` holds `category-config`, `custom-menu`, `drilldown-sidebar` and `tag-summary`, none of which describe delete.

## Impact

- `sidebar/程式碼.js`: `deleteTxn` drops the `manual-` guard; copies the full row to `Deleted` (creating the sheet with `Transactions` headers if needed); then deletes from `Transactions`.
- `sidebar/cards_transaction_bot.js`: when building `existing` for dedup, append `Deleted` rows aligned to `HEADER.length`. A missing `Deleted` sheet is empty, not a throw.
- `sidebar/ToolPanel.html`: unconditional delete on `editRow`; confirmation overlay; adopt `deleteTxn`'s returned snapshot on success; remove `manualDelBtn` from `txnRow`.
- `CLAUDE.md`: note that `Deleted` is load-bearing — deleting the sheet brings the ghosts back.
- No change to `getAllTxns` shape, no new `google.script.run` target, no new column on `Transactions`. Deploy path unchanged.

## Provenance

Added when the change was archived under #51. The text above and the delta specs describe the change as proposed at the time; the canonical specs describe what is true now.

- **Issue / PR:** #20, PR #21, PR #22
- **Commits:** 4a22aa5, 64da76b (2026-08-14)
- **State:** Shipped, partly superseded
- **Evidence:** `test/dashboard_delete_feedback.js`, `test/dashboard_ledger_core.js`
- **Relations:** The composite key gave way to `交易 ID`; the pending state came with #75; the list in the response was removed by #98; search and category rows became deletable (`dashboard-global-search`, #28)
- **Canonical specs:** `transaction-delete`, `dedup`
