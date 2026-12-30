# OpenSpec reconciliation (issue #51)

Written 2026-12-30 against `main` at `9f660b0`. It accounts for every OpenSpec change that was
unarchived, compares the specs with the shipped code, and records how each task was closed.
"Verified" always names evidence. A live check nobody recorded is "waived", never ticked.

## Before and after

| | Before | After |
|---|---|---|
| Active changes | 16 (one an empty scaffold) | 0 |
| Archived changes | 4 | 19 |
| Canonical specs | 4 (two invalid, two describing removed features) | 28 |
| `openspec validate --all --strict` | 11 passed, 9 failed of 20 | 28 passed, 0 failed |

## Inventory

"Closed as" counts the tasks that were still open: verified / superseded / waived (or partly done).
The reason for each is on the task itself, in the archived `tasks.md`.

| Change | Issue / PR | Commits | State | Open tasks | Closed as | Evidence | Relations | Canonical specs |
|---|---|---|---|---|---|---|---|---|
| `relax-loose-dedup-key` | none (predates GitHub Issues) | f856e65 (2026-04-05) | Shipped, current | 0 | 0 / 0 / 0 | Code review of `makeLooseDedupKey_` in `sidebar/cards_transaction_bot.js`; no dedicated fixture | Base of `delete-any-transaction`, which added `Deleted` to the same index | `dedup` |
| `unified-tool-panel-webapp` | none (predates GitHub Issues) | c71b015, a4f1d63, e323398, 20e2767 (2026-06-20) | Shipped, then superseded | 2 | 0 / 1 / 1 | The Web App entry (`doGet`, `showPanelLauncher`) is still in use; the page was rebuilt in c186094 | Superseded by c186094 (2026-08-01), #53 (TAG removed), #80 and #103 (new layout and period controls) | `custom-menu`, `tool-panel` |
| `add-dashboard-analysis-panels` | none (CT era) | bf6fc10 (2026-08-01) | Shipped, partly superseded | 1 | 0 / 0 / 1 | `test/dashboard_heatmap_hit.js`, `test/dashboard_running_month_norms.js` cover what remains | Heatmap extended by `heatmap-income-days-clickable` and #38. The per-card panel was removed in #80; the ranking merged into the daily category bars (2897012, #80). Counting categorised transfers came with #44 | `spend-calendar`, `dashboard-overview` |
| `edit-transactions-on-web` | none (CT era) | 393e0b4 (2026-08-01) | Shipped, extended | 1 | 0 / 0 / 1 | `test/dashboard_write_batch.js`, `test/dashboard_write_order.js`, `test/dashboard_category_edit.js` | Extended by PR #6 (unique row key), `交易 ID`, #28, #40, #92, #98; the TAG field was removed in #53 | `web-edit-transactions`, `pending-queue` |
| `merge-bot-into-bound-project` | none (CT era) | 890aabf (2026-08-01) | Shipped; root cleanup finished by `consolidate-server-source` | 6 | 1 / 4 / 1 | The import runs from `sidebar/`; `node check_sidebar.js sidebar` parses it | Completed by `consolidate-server-source` (#15). "One project" was superseded by the LINE bot (#66), which added a second project | `auto-record-bot`, `apps-script-projects` |
| `record-my-consumption` | #10, PR #11 (follow-ups PR #12, #13) | 789f522, eaffe49, 5c3124e (2026-08-08) | Shipped, current | 2 | 0 / 1 / 1 | `test/dashboard_txn_read.js`, `test/dashboard_transfer_expense.js`; PR #11 records a 22-assertion offline harness | Transfers were excluded from the split later (#40, #44) | `my-consumption-split` |
| `show-transaction-time` | #14, PR #17 | e46161e (2026-08-08) | Shipped, extended | 1 | 0 / 0 / 1 | `test/dashboard_txn_read.js`, `test/dashboard_fast_dates.js`; PR #17 records a 22-assertion harness and a render comparison | Search rows became editable (`dashboard-global-search`) and gained a date line (#112) | `transaction-time-of-day` |
| `consolidate-server-source` | #15, PR #16 | 64ff4d3 (2026-08-08) | Shipped, partly superseded | 7 | 2 / 0 / 5 | Deploy run for 64ff4d3 succeeded; `node check_sidebar.js` keeps the client targets resolvable | Its endpoint list was superseded by #49, #56–#58, #65, #80 and #98; "one project" by #66 | `server-data-api`, `apps-script-projects` |
| `derive-source-picker` | #18, PR #19 | 4703707 (2026-08-12) | Shipped, then superseded | 3 | 0 / 3 / 0 | `test/dashboard_source_picker.js`; PR #19 records a run over 1,034 real rows | Free text superseded by `source-picker-dropdown` (PR #27); configured accounts lead since #49 | `manual-entry` |
| `delete-any-transaction` | #20, PR #21, PR #22 | 4a22aa5, 64da76b (2026-08-14) | Shipped, partly superseded | 4 | 0 / 2 / 2 | `test/dashboard_delete_feedback.js`, `test/dashboard_ledger_core.js` | The composite key gave way to `交易 ID`; the pending state came with #75; the list in the response was removed by #98; search and category rows became deletable (`dashboard-global-search`, #28) | `transaction-delete`, `dedup` |
| `heatmap-income-days-clickable` | PR #24 (CT-22) | e4f1c07 (2026-08-14) | Shipped, extended | 0 | 0 / 0 / 0 | `test/dashboard_heatmap_hit.js`, `test/dashboard_heatmap_add.js` | Builds on `add-dashboard-analysis-panels`. "Empty and future days are inert" was superseded by #38: every date opens | `spend-calendar` |
| `gmail-link-in-edit-row` | PR #23 (CT-21) | ed80416 (2026-08-14) | Shipped, current | 0 | 0 / 0 / 0 | `test/dashboard_gmail_link.js` | Builds on `edit-transactions-on-web` | `edit-row-gmail-link` |
| `dashboard-global-search` | PR #25 (CT-23) | 6fb7d4c (2026-08-14) | Shipped, extended | 6 | 6 / 0 / 0 | `test/dashboard_search.js` | Input-method handling in #105, #108 and PR #111; result date in #112; TAG no longer exists (#53) | `dashboard-global-search` |
| `dashboard-sheet-link` | PR #26 (CT-20) | c1a75d7 (2026-08-14) | Shipped, current | 0 | 0 / 0 / 0 | `test/dashboard_sheet_link.js` | The URL is now built from `CFG.SPREADSHEET_ID` instead of `getUrl()` | `title-spreadsheet-link` |
| `source-picker-dropdown` | PR #27 (CT-24) | 41f5072 (2026-08-18) | Shipped, extended | 0 | 0 / 0 / 0 | `test/dashboard_source_picker.js`, `test/dashboard_account_sources.js` | Supersedes `derive-source-picker`; configured accounts lead since #49 | `manual-entry` |
| `dashboard-year-scope` | none | e8c2dbc (2026-08-04) | Scaffold only: a `.openspec.yaml` and nothing else | – | – | The behaviour exists in the page and in `test/dashboard_project_split.js`, `test/dashboard_trend_period.js` | Year scope shipped in c186094 and 2897012 (#9), and was rebuilt in #103. **Removed**, since there was no content to archive | `dashboard-period-scope` |

## Superseded chains reviewed

- **Account and source selection.** `manual-entry` free text → `derive-source-picker` (type or pick) →
  `source-picker-dropdown` (closed list) → #49 (configured accounts first, created in settings).
  Now `manual-entry` and `dashboard-settings`.
- **Dashboard scope and search.** `unified-tool-panel-webapp` (全部/當月/年+月, 類別/TAG tabs) →
  2897012 (分析 and 趨勢) → #53 (TAG removed) → #80 (daily versus projects) → #103 (one shared 月/年
  control). Search: `dashboard-global-search` → #105 and #108 (input methods) → #112 (dates).
- **Deletion.** Manual rows only → `delete-any-transaction` (`Deleted` sheet, composite key) →
  `交易 ID` → #56/#57 (incremental refresh) → #75 (刪除中…) → #98 (no list in the response).
- **Transaction editing.** `edit-transactions-on-web` (one row per call, MessageId) → PR #6 and
  `交易 ID` (row identity) → #40/#44 (transfers) → #92 (one write queue) → #98 (`updateTxns`).
- **Bot and server consolidation.** `merge-bot-into-bound-project` → `consolidate-server-source`
  (one project) → #66 (two projects sharing the `Ledger` library).

## Where the old specs disagreed with the product

In each case the code is the approved, shipped behaviour, so the spec was rewritten or deleted.

| Old spec | It said | The product does |
|---|---|---|
| `drilldown-sidebar`, `tag-summary` | A sidebar and a TAG report | Both were removed |
| `custom-menu` | Menu item 查看明細 | One item, 開啟面板 |
| `category-config` | TAG清單 and TAG dropdowns, a migration helper, accounts created in the add dialog | No TAG; accounts created in settings; H–K hold projects, the baseline and dismissed subscriptions |
| `tool-panel` (delta) | 類別/TAG tabs, 全部 scope, category falls back from K to G | 總覽/趨勢/待記帳, 月/年 only, K only |
| `dashboard-analysis-panels` (delta) | Per-card panel, ranking, transfers never count | Both panels are gone; a categorised transfer counts as spending |
| `web-edit-transactions` (delta) | Located by MessageId, one row per call | Located by `交易 ID`, batched in `updateTxns` |
| `transaction-delete` (delta) | Composite key, list in the response, not offered in search | `交易 ID`, `{ ok: true }` only, offered on every editable row |
| `server-data-api` (delta) | One read and three writes | Three reads and eight writes |
| `single-apps-script-project` (delta) | One project | Two: `sidebar/` and `linebot/` |
| `manual-entry-source` (delta) | Type or pick, history only | A closed list, configured accounts first |
| `title-spreadsheet-link` (delta) | URL from `getUrl()` | URL built from `CFG.SPREADSHEET_ID` |
| `dedup`, `auto-record-bot` (deltas) | No 富邦 transfers; message-id rule for all rows | 富邦 transfers imported; message-id rule for transfers only |
| `heatmap-any-txn-hit` (delta) | Empty and future days are inert | Every date opens and offers an add |
| `transaction-time-of-day` (delta) | Search rows show no time | Search rows show date and time |

These capabilities had shipped without any spec and now have one: the LINE bot, the weekly report,
subscription detection, settings, daily versus project spending, trends, category icons, staged
loading and the write queue.

## Behaviour to change next

**One stray charge re-activates a stopped subscription.** With three monthly charges and then a single
charge 189 days later, the subscription is active again at once, is reported as new, and counts in
the month-end estimate for another 196 days. The code follows the definition in #84 literally, but the
result works against that issue's goal that a stopped subscription no longer inflates the estimate.
The review of PR #102 raised it. The owner has since decided on a simpler rule (stopped after 60 days
without a charge, then counted again from zero), tracked in #115. `subscription-detection` describes what
ships today and changes with that issue.
