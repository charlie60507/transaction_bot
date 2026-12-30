## Purpose

The 總覽 tab: daily spending for the selected period against a normal month, with its categories, income figures and side cards.

## Requirements

### Requirement: Daily spending headline

總覽 SHALL lead with 日常支出: daily consumption in the period less refunds. When refunds or advances on split rows apply, the card MUST state the amounts deducted or left out.

#### Scenario: Refund in the month

- **WHEN** a month holds daily spending and a 收入 row categorised 退款
- **THEN** the headline is the spending minus the refund, and the refund is stated

### Requirement: Comparison with a normal month

For a month, the headline SHALL be compared with the daily baseline and labelled 接近常態 within ±5%, else 高於常態 or 低於常態 with the percentage. While the month is running the compared figure MUST be the month-end estimate. A year instead shows the average per complete month.

#### Scenario: Running month

- **WHEN** the current month is selected before its last day
- **THEN** the label compares the estimate and starts with 預估

#### Scenario: No baseline available

- **WHEN** no earlier month qualifies for the baseline
- **THEN** the card shows 尚無常態可比 and no label

### Requirement: Month-end estimate

For the running month the estimate SHALL extrapolate daily consumption per elapsed day, leaving out active daily subscriptions, then add each such subscription's newest amount once and subtract refunds. A subscription charged in a project category within six months MUST NOT count.

#### Scenario: Subscription already charged

- **WHEN** a monthly subscription was charged on the 2nd and today is the 10th
- **THEN** the estimate counts it once rather than extrapolating it

### Requirement: Income figures use total outflow

The headline card SHALL show income, balance, savings rate and row count. Balance and savings rate MUST use all consumption, daily and project, net of refunds. Without income, they show a dash.

#### Scenario: No income recorded

- **WHEN** the period has no 收入 row
- **THEN** income, balance and savings rate each show —

#### Scenario: Income by source

- **WHEN** the owner opens 收入來源
- **THEN** income is broken down by category with shares, excluding 退款

### Requirement: Daily category bars

日常類別 SHALL list each daily category largest first, with total, share, count and average, and a marker at its normal month. In a finished month it MUST show the change against normal. In the running month only categories already past normal are flagged, as 已超出, and the others show what remains.

#### Scenario: Running month under normal

- **WHEN** a category is below its normal month so far
- **THEN** it shows 常態還剩 with the amount and no percentage

#### Scenario: Category new to the window

- **WHEN** a finished month's category had no spending in any baseline month
- **THEN** it is marked 新

### Requirement: Drill into a category's transactions

Opening a category or project SHALL list its transactions in the period in date order. Selecting one MUST open the shared row editor in place.

#### Scenario: Correct a row from its category

- **WHEN** the owner opens 飲食, selects a row and changes its category
- **THEN** the row moves to the new category and the totals follow
