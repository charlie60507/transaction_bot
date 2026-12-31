## Purpose

The 總覽 page: daily spending for the selected month or year against a normal month, with its categories, income figures and projects.

## Requirements



### Requirement: Daily spending headline

總覽 SHALL lead with 日常支出: daily consumption in the period less refunds. When refunds or advances on split rows apply, the card MUST state the amounts deducted or left out. 含專案 never changes this figure.

#### Scenario: Refund in the month

- **WHEN** a month holds daily spending and a 收入 row categorised 退款
- **THEN** the headline is the spending minus the refund, and the refund is stated

### Requirement: Comparison with a normal month

For a month, the headline SHALL be compared with the baseline: 接近平常一個月 within ±5%, else 比平常一個月多 or 少 with the percentage, or 每月預算 when a budget is set. While the month runs the compared figure MUST be the month-end estimate. A year shows the average per complete month.

#### Scenario: Running month

- **WHEN** the current month is selected before its last day
- **THEN** the line reads 預估月底 with the amount and its comparison

#### Scenario: No baseline available

- **WHEN** no earlier month qualifies for the baseline
- **THEN** the line says 還沒有平常月份可比

### Requirement: Month-end estimate

For the running month the estimate SHALL extrapolate daily consumption per elapsed day, leaving out active daily subscriptions, then add each such subscription's newest amount once and subtract refunds. A subscription charged in a project category within six months MUST NOT count.

#### Scenario: Subscription already charged

- **WHEN** a monthly subscription was charged on the 2nd and today is the 10th
- **THEN** the estimate counts it once rather than extrapolating it

### Requirement: Income figures use total outflow

The headline card SHALL show income, balance and savings rate. Balance and savings rate MUST use all consumption, daily and project, net of refunds. Without income, they show a dash.

#### Scenario: No income recorded

- **WHEN** the period has no 收入 row
- **THEN** income, balance and savings rate each show —

#### Scenario: Income by source

- **WHEN** the owner opens 收入來源
- **THEN** income is broken down by category with shares, excluding 退款

### Requirement: Daily categories

日常類別 SHALL list each daily category of a month largest first with its total, and a mark at its normal month. In the running month it MUST say 還剩 or 已超出 with the amount; in a finished one 接近平常 within ±10%, else 比平常多 or 少 with the percentage.

#### Scenario: Running month under normal

- **WHEN** a category is below its normal month so far
- **THEN** it shows 還剩 with the amount and no percentage

#### Scenario: No normal month

- **WHEN** a category had no spending in half of the baseline months
- **THEN** it shows its total alone

### Requirement: Drill into a category's transactions

Opening a category or project SHALL list its transactions in the period, newest first. Selecting one MUST open the shared editor over the list.

#### Scenario: Correct a row from its category

- **WHEN** the owner opens 飲食, selects a row and changes its category
- **THEN** the row moves to the new category and the totals follow

### Requirement: A year as stacked months

In 年, 總覽 SHALL show twelve bars stacked by the year's six largest daily categories, always in the same order, and 其他 for the rest, before refunds. 含專案, off by default and shared with 趨勢, MUST add each project on top. The categories below then show shares that add up to 100%.

#### Scenario: Projects included

- **WHEN** the owner turns 含專案 on
- **THEN** each project joins the bars and the list, and 日常支出 stays the same

### Requirement: Pick a month of the year

Tapping a month's bar SHALL select it: the others step back, the categories are that month's, and a line shows its net total and any refund deducted. Tapping it again MUST return to the year. 看每天 opens that month's calendar.

#### Scenario: Pick and return

- **WHEN** the owner taps May twice
- **THEN** the list shows May and then the whole year again

#### Scenario: See the days

- **WHEN** the owner picks May and presses 看每天
- **THEN** 總覽 shows May as a month
