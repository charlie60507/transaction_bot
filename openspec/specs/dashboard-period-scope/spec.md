## Purpose

The one period selection shared by 總覽 and 趨勢. It replaces the scope controls of the first tool panel and the never-written dashboard-year-scope change.

## Requirements



### Requirement: One shared month or year selection

總覽 and 趨勢 SHALL share one selected period, a month or a year, chosen with a `月` / `年` switch and a `‹ label ›` stepper on both. The page MUST start on the current month, and 回到這個月 returns to it. There is no all-time scope.

#### Scenario: Selection follows the page

- **WHEN** the owner selects 2026-09 on 趨勢 and switches to 總覽
- **THEN** 總覽 shows 2026-09

#### Scenario: Year scope

- **WHEN** the owner presses 年
- **THEN** both pages show the selected month's calendar year

### Requirement: Stepper stays within the data

The stepper SHALL move one month or one year at a time and MUST be disabled past the current period and before the first period that has a transaction.

#### Scenario: No future period

- **WHEN** the current month is selected
- **THEN** the next button is disabled

### Requirement: Returning to month scope lands on a valid month

Switching from 年 to 月 SHALL keep the remembered month inside the selected year, and MUST clamp it to no later than the current month and no earlier than the first month with data.

#### Scenario: Clamp to the current month

- **WHEN** December was remembered, and the owner returns to 月 in the current year during October
- **THEN** October is selected

### Requirement: 首頁 and AI ignore the period

首頁 and AI SHALL NOT show the period controls, and a question on AI names its own period. The card on 首頁 MUST always be the current month, and 待記帳 MUST NOT be filtered by the selected period.

#### Scenario: Another month selected

- **WHEN** October is selected on 總覽 in November and the owner opens 首頁
- **THEN** the card shows November

#### Scenario: Backlog from another month

- **WHEN** the selected month is October and an unposted row dates from August
- **THEN** the August row is listed in 待記帳
