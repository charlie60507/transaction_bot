# New home: approved design

The owner approved this design on 2026-12-30. It is the visual and interaction spec for the new home page and the redesigned 總覽 and 趨勢. All data in it is synthetic.

## Files

| File | What it is |
|---|---|
| `phone.html` | Working mock at 390 × 844. Open it in a browser and use it. |
| `desktop.html` | Working mock for wide screens. |
| `screens/` | Every state as a picture. `01`–`11` phone, `20`–`23` desktop. Long phone pages are captured in full. |

In each HTML file, the markup is in `<template id="tpl">` (inline styles hold the exact sizes, radii and colours) and the behaviour is in `class Component`. The small runtime at the top of the script only makes the mock run. **Do not copy the runtime, the sample data or the calculations into the product.** `sidebar/ToolPanel.html` already has the correct calculations; reuse them.

If the mock and this file disagree, this file wins.

## Structure

Phone: a bottom bar with 首頁, 總覽, ＋, 趨勢, 搜尋. Desktop: the same four pages as pills at the top right, and the add form is always visible on 首頁. The page opens on 首頁. 待記帳 is no longer a tab; it lives on 首頁.

| Page | Content, top to bottom |
|---|---|
| 首頁 | Month card (daily spending, month-end estimate against normal, small heatmap), then 待記帳 grouped by day |
| 總覽 | Period control, summary card, chart, categories, projects |
| 趨勢 | Period control, chart, selected-period card, 看更多 |
| 搜尋 | Search field and results |

總覽 and 趨勢 share one period, as today. 首頁 always shows the current month.

## Which chart, when

The period decides the chart. There is no manual switch between chart types.

| View | Chart | Tap |
|---|---|---|
| 首頁 | Small month heatmap, date numbers only | The whole card opens 總覽 on the current month |
| 總覽, 月 | Month heatmap with date and amount in each cell | Opens that day's transactions, with ＋ 在這天新增 |
| 總覽, 年 | Twelve stacked bars, one per month, coloured by category | Selects that month (see below) |
| 趨勢, 月 | Twelve monthly bars and the normal-month line | Selects that month |
| 趨勢, 年 | One bar per year | Selects that year |

A single month answers "which days cost a lot", so it is a calendar. A year or several periods compare totals, so they are bars.

### Heatmap

- Counts daily spending only, so that the cells add up to the daily total before refunds. Projects and income do not colour a cell. A day that has transactions but no daily spending shows a small green dot (`#8fc4a8`).
- Colour depends on the day's spending divided by a **normal day** (the current baseline month ÷ 30). It does not depend on the month's peak, so a colour means the same in every month.

| Spending ÷ normal day | Cell | Text |
|---|---|---|
| 0 | `#222630` | `#a3a8b4` |
| up to 0.5 | `#25323f` | `#ffffff` |
| up to 1 | `#37526d` | `#ffffff` |
| up to 1.5 | `#5385b0` | `#0d1017` |
| above 1.5 | `#8bc6ef` | `#0d1017` |

- Today has a 2px `#e6e8ec` inner ring. Future days have an outline only, and can still be opened to add a transaction.
- Under it: the legend 少…多, 平常一天 $X, then 最高, 有消費 N 天, 每天平均.

### Bars

- Every bar chart has an amount axis from 0 with round steps (1, 2 or 5 × a power of ten, at most five steps) written as `1 萬`, and faint grid lines. Bar height must match the axis exactly; the 2px gaps between segments come out of the segments.
- 總覽 in 年: the year's six largest daily categories have their own colour in one fixed order for all twelve months, and the rest is 其他 (`#7d8494`). Colours come from `catColor`. Tapping a month dims the others, shows its total with a 看每天 button (opens that month's heatmap), and switches the category list to that month. Tapping it again returns to the whole year.
- 趨勢: bars `#4d5b80`, selected `#c3d0f0`. The dashed line is the normal month, in 月 only.
- **含專案** switch, off by default, shared by 總覽 (年) and 趨勢. When on, projects are stacked on top, the axis rescales, the 總覽 category list includes the projects with recalculated shares, and the 趨勢 card shows the combined total with 日常 and 專案 below it. It never changes the 日常支出 headline, the heatmap or the normal-month line.
- 房屋 is `#9a80e0` here, because the present `#a98bc0` is hard to tell from 購物 (`#b98cc4`) in a stack.

## Details that are easy to miss

- **首頁 month card:** 預估月底 $X，比平常一個月少／多 N%, or 接近平常一個月 within ±5%.
- **待記帳:** count, then `3 天 · 支出 $1,569 · 最早 12/28`. ✓ posts a row, 整天記帳 posts a day that has more than one row. 最近記過的 lists the last 14 days with a 放回 button.
- **Undo:** posting, adding and deleting show a bar with 復原 for five seconds. Delete no longer asks first.
- **總覽 summary:** the refund and advance note appears only when it applies. The income, balance and savings row opens 收入來源.
- **Categories, 月:** the white mark is the category's normal month. Running month: 還剩 $X or 已超出 $X. Finished month: 接近平常, 比平常多 N% or 比平常少 N%. In 年 the label is the share, 占 N%.
- **趨勢, 看更多:** 總流出, 專案, 收入, 訂閱 and the five largest merchants of the selected period.
- **Sheets:** bottom sheets on phone, centred dialogs on desktop.
- **Wording:** 平常 replaces 常態 on screen.

## Tokens

| Use | Value |
|---|---|
| Page, card, control, line | `#121418`, `#191c22`, `#222630`, `#2b303a` (`--bg-void`, `--bg-surface`, `--bg-raised`, `--border`) |
| Text, muted text | `#e6e8ec`, `#a3a8b4` (lighter than today's `--text-muted`, for contrast) |
| Main action, its text | `#a9bae4`, `#12151c` |
| Selected control | `#343b4d` |
| Attention text (選類別, 已超出) | `#d9bd86` |
| Delete | `#33231f` with `#e79a88` |
| Radius | card 20–24, control 14–18, sheet 28 |
| Touch target | at least 44 × 44 |

## Not drawn, still required

The mock leaves these out. They exist today and must still work:

- **Editor:** merchant, type (支出, 收入, 轉帳), posted state, split (我的消費), link to the original email, and saving a posted row without implying 完成並記帳.
- **Add:** date, optional time, and 轉帳 as a type. The mock can only choose a date from the calendar.
- **Header:** settings and the spreadsheet link.
- **States:** first load, failed load, history still loading, failed write.
- Everything the mock shows only for December 2026 must work for any date, category, account and project.
