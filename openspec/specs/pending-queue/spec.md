## Purpose

The 待記帳 tab: the backlog of transactions the owner has not yet reviewed.

## Requirements

### Requirement: All unposted rows in one list

待記帳 SHALL list every unposted transaction of any date, grouped by day with the newest day first. A `全部` / `本年` switch narrows it. 已記帳 is a review flag only and MUST NOT affect any spending figure.

#### Scenario: Old backlog

- **WHEN** an unposted row is three months old
- **THEN** it is listed with its age

#### Scenario: Nothing pending

- **WHEN** the history is complete and every row is posted
- **THEN** the tab says everything is recorded

### Requirement: Backlog summary

The tab SHALL show the number of pending rows and days, their consumption and the age of the oldest. While history is incomplete these figures MUST show a loading state, not partial numbers.

#### Scenario: History still loading

- **WHEN** only recent months are loaded
- **THEN** the listed rows can be edited and the summary waits

### Requirement: Post and bring back

Posting a row SHALL remove it from the queue at once. The owner can also show rows posted within the last 14 days, and MUST be able to take one back.

#### Scenario: Undo a mistaken tick

- **WHEN** the owner shows recent posted rows and presses ↩ 取消記帳
- **THEN** the row is pending again

### Requirement: Post a whole day

A day with more than one pending row SHALL offer posting them all together. Rows being deleted MUST be left out, and a row whose write fails MUST return to pending while the others stay posted.

#### Scenario: One of five fails

- **WHEN** the owner posts a day of five and the server rejects one
- **THEN** four stay posted, one returns, and the message says 4/5
