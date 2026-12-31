## Purpose

待記帳 on 首頁: the backlog of transactions the owner has not yet reviewed.

## Requirements



### Requirement: All unposted rows in one list

待記帳 SHALL list every unposted transaction of any date, grouped by day with the newest day first. 已記帳 is a review flag only and MUST NOT affect any spending figure.

#### Scenario: Old backlog

- **WHEN** an unposted row is three months old
- **THEN** it is listed under its date

#### Scenario: Nothing pending

- **WHEN** the history is complete and every row is posted
- **THEN** the section says 全部記完了

### Requirement: Backlog summary

The section SHALL show the number of pending rows and days, their consumption and the date of the oldest. While neither the whole history nor a kept home result is there, these figures MUST wait instead of showing partial numbers.

#### Scenario: History still loading

- **WHEN** only recent months are loaded and nothing was kept
- **THEN** the listed rows can be posted and the summary waits

### Requirement: Post and bring back

✓ on a row SHALL post it at once, whether or not it has a category. 最近記過的 lists the rows posted within the last 14 days, and each MUST offer 放回.

#### Scenario: Bring back an earlier post

- **WHEN** the owner opens 最近記過的 and presses 放回
- **THEN** the row is pending again

#### Scenario: No category yet

- **WHEN** a row shows 選類別 and the owner presses ✓
- **THEN** it is posted and stays 未分類

### Requirement: Post a whole day

A day with more than one pending row SHALL offer 整天記帳. Rows being deleted MUST be left out, and a row whose write fails MUST return to pending while the others stay posted.

#### Scenario: One of five fails

- **WHEN** the owner posts a day of five and the server rejects one
- **THEN** four stay posted, one returns, and the message says 4/5
