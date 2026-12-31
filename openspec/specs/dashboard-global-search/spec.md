## Purpose

Finding any transaction from wherever the owner is in the dashboard and correcting it on the spot.

## Requirements



### Requirement: Search every transaction

Search SHALL match any loaded transaction, whatever its period or type, by part of its merchant or category, ignoring case, or by its exact amount or card charge when the query is a number. `$` and commas MUST be ignored. Account, card and date are not searched.

#### Scenario: Exact amount

- **WHEN** the owner searches $350
- **THEN** a row of 350 matches and a row of 1,350 does not

#### Scenario: Another month's income

- **WHEN** the query matches a 收入 row from an earlier month
- **THEN** the row is listed

### Requirement: Search opens over the current page

Search SHALL open as a full-screen page over the current one, with the field focused in the same tap. The page underneath MUST keep its tab, period and scroll position and be out of reach. The back arrow closes search and returns the focus to the control that opened it. The query is kept until the page is reloaded.

#### Scenario: Look something up from 總覽

- **WHEN** the owner opens search from 總覽 on a past month and closes it
- **THEN** 總覽 shows the same month at the same scroll position

#### Scenario: Open it again

- **WHEN** the owner closes search with a query typed and opens it again
- **THEN** the query and its results are there

### Requirement: Results newest first

Search SHALL list matches newest first and state their number. At most 40 are rendered, and the number left out MUST be stated. An empty field lists the newest 40 transactions as 最近的交易. A query without a match MUST say so. The field stays in view while the results scroll.

#### Scenario: More than 40 matches

- **WHEN** 55 rows match
- **THEN** 40 are shown with 55 筆 · 還有 15 筆

#### Scenario: Nothing typed

- **WHEN** the owner opens search with an empty field
- **THEN** the newest transactions show under 最近的交易

### Requirement: Clearing and Escape

While the field has text, one ✕ SHALL clear it and keep the focus in the field. Escape MUST clear the text first and close search when there is none, wherever the focus is on the search page. With the editor open, Escape acts on the editor only.

#### Scenario: Escape twice

- **WHEN** the owner presses Escape twice with a query typed
- **THEN** the first clears the query and the second closes search

#### Scenario: Escape in the editor

- **WHEN** the editor is open above search and the owner presses Escape
- **THEN** the editor closes and the query stays

### Requirement: Results show their full date

Each result SHALL show its category or 未分類, its date with the year, this year's included, the time when known, and its account. It MUST NOT show a weekday. The type follows when it is not 支出, and 代墊 when there is one. A pending row MUST show 待記帳 under its amount.

#### Scenario: Result with a time

- **WHEN** a match of this year was charged on 12/3 at 17:44
- **THEN** its row shows 2026/12/3 17:44

#### Scenario: Result without a time

- **WHEN** a match has no time
- **THEN** its row shows the date only

#### Scenario: Pending result

- **WHEN** a match is not posted yet
- **THEN** 待記帳 stands under its amount

### Requirement: Correcting from the results

A result SHALL open the editor above search. Closing the editor, 復原 and later server answers MUST keep the query and the scroll position the results have, and update the results. The focus MUST go to the row in the results, or to the results when the row is gone or cannot be used, never to the field.

#### Scenario: Post a result

- **WHEN** the owner posts a pending result with 完成並記帳
- **THEN** search shows the row without 待記帳, at the same scroll position

#### Scenario: Take back a delete

- **WHEN** the owner deletes a result, scrolls on and presses 復原
- **THEN** the row is back, the results stay where they are and the row has the focus

### Requirement: Works with Chinese input methods

Results SHALL follow the field's value during input-method composition, and the field MUST NOT be rebuilt while the owner types. Escape or Enter pressed for the input method MUST NOT clear the query or close search.

#### Scenario: Typing Zhuyin on a phone

- **WHEN** the owner composes 午餐 with a Zhuyin keyboard
- **THEN** the composed text appears intact and the results follow it

### Requirement: Loading and partial history are stated

Before the first data, search SHALL show that it is loading or the error, never that nothing was found. Until the full history has loaded it covers the loaded rows and MUST say from which month they start. After a failed load, 重試 MUST be on the search page itself.

#### Scenario: Search during background loading

- **WHEN** the owner searches before older rows arrive
- **THEN** the results state the first month searched and update once history completes

#### Scenario: The first load failed

- **WHEN** the owner opens search after the first load failed
- **THEN** it shows the error with 重試, which loads again
