## Why

The existing search box is not a way to find a transaction: it lives only on 分析, matches merchant substring against this period's expenses, and results are read-only `txnRow`. Last month, 收入, an amount, or a category are all missed — and a hit cannot be edited.

## What Changes

- One search input in the sticky header controls row. Remove the 分析-only "搜尋商店…" box.
- Query all `TXNS` (ignore period and tab). OR: merchant substring, category substring, or exact `amount`/`charged` when the query is a plain number (strip `$` and commas). Searching `350` must not hit `1350`.
- Do not match TAG, bank, or date.
- Non-empty query is a mode: tab body becomes an `editRow` list, newest first, cap 40 + "還有 N 筆".
- Escape or clear restores the tab. Switching tabs does not clear `state.q`.
- Placeholder `搜尋…`. Narrow field so `＋ 新增` stays on the header.

## Capabilities

### New Capabilities
- `dashboard-global-search`: a header search mode over all in-memory TXNS by merchant, category, or exact amount/charged, rendering editable `editRow` results.

### Modified Capabilities
<!-- None. -->

## Impact

- **sidebar/ToolPanel.html** only. No server change. No second search box. No AND / date-range / TAG matching.

## Provenance

Added when the change was archived under #51. The text above and the delta specs describe the change as proposed at the time; the canonical specs describe what is true now.

- **Issue / PR:** PR #25 (CT-23)
- **Commits:** 6fb7d4c (2026-08-14)
- **State:** Shipped, extended
- **Evidence:** `test/dashboard_search.js`
- **Relations:** Input-method handling in #105, #108 and PR #111; result date in #112; TAG no longer exists (#53)
- **Canonical specs:** `dashboard-global-search`
