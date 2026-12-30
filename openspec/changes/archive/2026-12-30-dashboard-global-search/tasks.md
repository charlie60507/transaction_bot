## 1. Search mode

- [x] 1.1 Add `searchHits(txns, q)` (merchant/cat substring, exact amount/charged, no TAG/bank/date)
  - Disposition (2026-12-30): verified by #51: the behaviour is in `sidebar/ToolPanel.html`, and `node check_sidebar.js` passes with `test/dashboard_search.js`.
- [x] 1.2 Move one `搜尋…` input into the header controls row on every tab; remove the 分析-only box
  - Disposition (2026-12-30): verified by #51: the behaviour is in `sidebar/ToolPanel.html`, and `node check_sidebar.js` passes with `test/dashboard_search.js`.
- [x] 1.3 Non-empty `state.q` replaces the tab body with `editRow` results, newest first, cap 40 + 「還有 N 筆」
  - Disposition (2026-12-30): verified by #51: the behaviour is in `sidebar/ToolPanel.html`, and `node check_sidebar.js` passes with `test/dashboard_search.js`.
- [x] 1.4 Escape/clear restores the tab; tab switch does not clear `state.q`
  - Disposition (2026-12-30): verified by #51: the behaviour is in `sidebar/ToolPanel.html`, and `node check_sidebar.js` passes with `test/dashboard_search.js`.

## 2. Fixture + gate

- [x] 2.1 Add `test/dashboard_search.js` asserting merchant, category, exact amount, 350 vs 1350, other months, 收入, TAG-not-matched, cap/overflow
  - Disposition (2026-12-30): verified by #51: `test/dashboard_search.js` exists and passes.
- [x] 2.2 `node check_sidebar.js` exits 0
  - Disposition (2026-12-30): verified by #51: the behaviour is in `sidebar/ToolPanel.html`, and `node check_sidebar.js` passes with `test/dashboard_search.js`.
