## Purpose

Finding any transaction from the 搜尋 page and correcting it on the spot.

## Requirements



### Requirement: Search every transaction

Search SHALL match any loaded transaction, whatever its period or type, by part of its merchant or category, ignoring case, or by its exact amount or card charge when the query is a number. `$` and commas MUST be ignored. Account, card and date are not searched.

#### Scenario: Exact amount

- **WHEN** the owner searches $350
- **THEN** a row of 350 matches and a row of 1,350 does not

#### Scenario: Another month's income

- **WHEN** the query matches a 收入 row from an earlier month
- **THEN** the row is listed

### Requirement: Results on their own page

搜尋 SHALL list matches newest first, each opening the editor. At most 40 are rendered, and the total and the number left out MUST be stated. An empty field lists the newest 40 transactions. Escape clears the query, and changing the page keeps it.

#### Scenario: More than 40 matches

- **WHEN** 55 rows match
- **THEN** 40 are shown with 55 筆 · 還有 15 筆

#### Scenario: Clear the query

- **WHEN** the owner presses Escape in the field
- **THEN** the query clears and the newest transactions show

### Requirement: Results show their date

Each result SHALL show its category, date, weekday, account and time when known, with the year when it is not the current one, and whether it is still 待記帳, because the list spans the whole history.

#### Scenario: Result with a time

- **WHEN** a match of this year was charged on 9/12 at 21:25
- **THEN** its row shows 9/12 週六 and 21:25

#### Scenario: Earlier year

- **WHEN** a match dates from last year
- **THEN** its date starts with that year

### Requirement: Works with Chinese input methods

Results SHALL follow the field's value during input-method composition, and the field MUST NOT be rebuilt while the owner types. Escape or Enter pressed for the input method MUST NOT clear the query.

#### Scenario: Typing Zhuyin on a phone

- **WHEN** the owner composes 午餐 with a Zhuyin keyboard
- **THEN** the composed text appears intact and the results follow it

### Requirement: Partial history is stated

Until the full history has loaded, search SHALL cover the loaded rows and MUST say from which month they start.

#### Scenario: Search during background loading

- **WHEN** the owner searches before older rows arrive
- **THEN** the results state the first month searched and update once history completes
