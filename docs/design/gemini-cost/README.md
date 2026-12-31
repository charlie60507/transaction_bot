# Gemini cost on the AI page: design spec

Approved by the owner on 2026-12-31. `screens/` is the look; `phone.dc.html` and `desktop.dc.html` are the source of the
working mock (they need the design canvas to run, so read them as markup). All data is synthetic.

## What is new

| Where | Text | Notes |
|---|---|---|
| Under every reply | `這題約 NT$0.04` | 13 px, `--text-muted`, last line of the reply. Also on 「這個問題我還不會回答」, which cost money too. |
| Under 問問你的帳 | `本月約 NT$0.70 · 18 題 ›` | 13 px, `--text-muted`, a button at least 44 px high. Opens the sheet. |
| Sheet 提問花費 | month, total, `20 題，平均一題 NT$0.04`, 這次對話, 過去幾個月, a note | The existing sheet: from the bottom on a phone, centred on a wide screen. |

- Two decimals. A cost above zero and below one cent reads `不到 NT$0.01`.
- 這次對話 lists each question of the open conversation with its cost. 過去幾個月 lists earlier months, newest first.
- The note: 依 Gemini 回報的用量估算，不是 Google 帳單。只算這一頁的提問，不含 LINE 記帳和自動分類。
- 清除對話 empties 這次對話 and leaves the month total as it is.
- While a question is out, the total does not change.

## Rare states: `screens/04-phone-states.png`

Approved by the owner on 2026-12-31, after the rest.

| State | Text |
|---|---|
| Nothing asked this month | `本月還沒有提問` |
| Total above zero and below one cent | `本月不到 NT$0.01 · 1 題` |
| The total could not be read | `本月花費暫時讀不到`, never `NT$0`; questions still work |
| Asked, but no reply had usable usage | `本月花費無法估算` |
| One reply without usable usage | `這題的花費無法估算`; in the sheet `無法估算` |
| One earlier month could not be read | `暫時讀不到` in its row |
| A month of another year | `2026 年 12 月` |

No earlier month: leave 過去幾個月 out. Empty conversation: leave 這次對話 out.

## Simplified in the mock, unchanged in the product

The weekly card, the header icons, 看這 N 筆 and the suggestions stay exactly as they are on `main`.
