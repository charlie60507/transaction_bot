## Purpose

The month heatmap on 總覽 that colours days by daily spending and opens a day's transactions.

## Requirements



### Requirement: Colour against a normal day

A cell's colour SHALL come from its spending divided by a normal day, the current baseline month divided by 30, in steps at 0.5, 1 and 1.5. It MUST NOT depend on the shown month's peak. Without a baseline every cell stays neutral and 平常一天 is left out.

#### Scenario: Same amount, two months

- **WHEN** two months each hold a day of 1,000
- **THEN** both days have the same colour

#### Scenario: No baseline

- **WHEN** no month qualifies for the baseline
- **THEN** no cell is coloured

### Requirement: Calendar for a single month

In 月, 總覽 SHALL show the month as a seven-column grid with each day's daily spending before refunds, the highest day, the number of days with spending and the daily average. Projects and income MUST NOT count, so the cells add up to the month's daily spending before refunds.

#### Scenario: Running month

- **WHEN** the current month is shown on the 10th
- **THEN** later days are outlines and the average divides by ten days

#### Scenario: Project day

- **WHEN** a day holds only a project charge
- **THEN** its cell has no amount and no colour

### Requirement: Days without spending are still distinguishable

A past or current day that has transactions but no daily spending SHALL carry a dot and no spending colour. It MUST NOT count as a day with spending.

#### Scenario: Payday

- **WHEN** a day holds only a 收入 row
- **THEN** its cell has the dot and no colour

### Requirement: Every date opens its day

Every date in the month SHALL be a button that opens its day, including empty and future dates. The day's list MUST hold every transaction of any type, posted or not, each opening the editor, and offer `＋ 在這天新增`.

#### Scenario: Empty day

- **WHEN** the owner selects a date with no transactions
- **THEN** the list says 這天沒有交易 and offers the add button

#### Scenario: Add on a chosen day

- **WHEN** the owner presses ＋ 在這天新增 on 9/12
- **THEN** the add form opens with 9/12 filled in
