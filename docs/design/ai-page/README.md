# AI page: approved design

The owner approved this design on 2026-12-31. It is the visual and interaction spec for the AI page: the weekly summary and questions about the ledger. All data in it is synthetic.

## Files

| File | What it is |
|---|---|
| `phone.html` | Working mock at 390 × 844. Open it in a browser and press AI. |
| `desktop.html` | Working mock for wide screens. |
| `screens/` | The states as pictures. `01`–`05` phone, `20`–`21` desktop. |

The markup is in `<template id="tpl">` (inline styles hold the exact sizes, radii and colours) and the behaviour is in `class Component`. **Do not copy the runtime, the sample data, the question matching in `answer()` or the calculations into the product.** The mock guesses questions with regular expressions in place of Gemini, and its weekly card is fixed text.

The search icon and search screen in the mock belong to a separate issue. If the mock and this file disagree, this file wins.

## Navigation

- AI is the last page: phone bar 首頁, 總覽, ＋, 趨勢, AI; the same four as pills on a desktop.
- The button says **AI**, because 總覽 is already the name of another page. The page title is **AI 總覽**.

## Weekly card (每週消費回顧)

- The card is the report LINE received on Monday: same conclusion, figures and wording. It is never recalculated, and it says 和週一早上 LINE 收到的是同一份，算到 M/D.
- Header: name and week range. Then the conclusion, then 本週日常, 本月至今, 月底推估 and 平常一個月 in two columns. 資料不足 where LINE says so.
- Each observation is a row that opens the transactions behind it.
- Drawn in LINE but not in the mock, still required: a second observation, 定期訂閱變化 and 專案支出. 忽略 stays in LINE only.
- Before any report has been kept, the card says that it appears after Monday's LINE report. The questions still work.

## Questions (問問你的帳)

- Empty state: four example questions in a card. Tapping one asks it.
- The field stays above the bottom bar on a phone, and at the foot of the chat card on a desktop. Send is bright only when there is text. Enter sends, except while an input method is composing.
- A sent question shows at once as a bubble with 正在看你的帳… under it. A second question cannot be sent until it is answered. The view scrolls to the newest message.
- An answer has one or two sentences, then bars when it compares things (at most five), then **看這 N 筆**, which opens the transactions the numbers were added up from, then up to two follow-up suggestions.
- A follow-up such as 那這個月呢？ keeps the subject of the question before it.
- 清除對話 returns to the examples. The conversation lasts until the page is closed and is not saved.
- Desktop: the weekly card on the left, the chat on the right in a 640 px card that scrolls by itself.
- Not drawn, still required: a question that cannot be answered (say so and offer examples), a failed request (keep the question and offer 重試), and older data that is still loading.

## Tokens

The same as in `../new-home/README.md`. The question bubble and the answer's icon use `#343b4d`; the field and 看這 N 筆 use `#222630`.
