## Purpose

The month calendar on 總覽 that colours days by spending and opens a day's transactions.

## Requirements

### Requirement: Calendar for a single month

消費日曆 SHALL show the selected month as a seven-column grid coloured by each day's consumption, projects included, with the peak day, the number of spending days and the daily average. In year scope it MUST say that it is shown for months only.

#### Scenario: Running month

- **WHEN** the current month is shown on the 10th
- **THEN** later days are uncoloured and the average divides by ten days

### Requirement: Days without spending are still distinguishable

A past or current day that has transactions but no consumption SHALL carry a dot and no spending colour. It MUST NOT count as a spending day.

#### Scenario: Payday

- **WHEN** a day holds only a 收入 row
- **THEN** its cell has the dot and no colour

### Requirement: Every date opens its day

Every date in the month SHALL be selectable by click, Enter or Space, including empty and future dates. The day view MUST list every transaction of any type, posted or not, in the shared editor, and offer `＋ 在這天新增`.

#### Scenario: Empty day

- **WHEN** the owner selects a date with no transactions
- **THEN** the day view says 這天沒有交易 and offers the add button

#### Scenario: Add on a chosen day

- **WHEN** the owner presses ＋ 在這天新增 on 9/12
- **THEN** the add dialog opens with 9/12 filled in
