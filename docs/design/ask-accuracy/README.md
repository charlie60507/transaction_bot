# Questions read as they were meant: design spec

Approved by the owner on 2027-01-01. `screens/` is the look; the `.dc.html` files are the source of the working mock (they
need the design canvas to run, so read them as markup). All questions and figures are synthetic.

## What is new in a reply

Order inside one reply: answer text, note, period switch, bars, 看這 N 筆, cost of the question. Parts that do not apply are left out.

| Case | What is shown | Screen |
|---|---|---|
| The question names no period | Answer for 這個月, the note `你沒說期間，可以在這裡切換。`, and a switch `這個月` / `全部期間` | `01`, `20` |
| The same, after tapping 全部期間 | The answer for the whole period in the same place; note and switch stay, so it can be switched back | `02` |
| 總共, 全部, 一共, 到目前為止 without another period | The answer for 全部期間, no note and no switch | `03` |
| 最近 without a number | The last 30 days, today included, with the note `「最近」算最近 30 天。` | `20` |
| Several categories | `全部期間的汽車、交通、重機花了 $146,550，共 163 筆，平均一筆 $899。`, one bar per category, largest first | `04` |
| One word of the question stood for them | Also the note `「車子」算成這三類。` (兩類, 三類, 四類 …) | `04` |
| One of them taken out in a follow-up | The same answer without it, no note | `05` |

- Note: 14 px, `--text-muted`, 6 px under the text.
- Switch: a segmented control, 10 px under the note. Track `--bg-raised`, 4 px padding, radius 24 px. Each segment is a real
  button at least 44 px high, 14 px, weight 600; the chosen one has `--selected` behind it and `aria-pressed="true"`.
- Switching is immediate: no question to Gemini, no cost, no toast, and the page does not jump. Focus stays on the segment.
- Bars: the ones the page already draws for a ranking.
- Follow-up chip for a total of several categories: `不含交通呢？` comes first. It names the category with the most
  transactions, and is left out when only one category would remain with spending. The other chips stay as they are.
- No other on-screen text is added.

## Simplified in the mock, unchanged in the product

The weekly card, the header icons, the idea list of an empty conversation, 看這 N 筆, the cost sheet and the other
follow-up chips stay as they are on `main`. The mock recognises only a few questions; the product lets Gemini read them.
The title bar is the subject of another change.
